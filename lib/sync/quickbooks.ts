/**
 * QuickBooks Online sync logic.
 * Fetches invoices, bills, and transactions then upserts them.
 */
import OAuthClient from "intuit-oauth";
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/encryption";

const QB_BASE_URL =
  process.env.QB_ENVIRONMENT === "production"
    ? "https://quickbooks.api.intuit.com"
    : "https://sandbox-quickbooks.api.intuit.com";

export function buildOAuthClient(): OAuthClient {
  return new OAuthClient({
    clientId: process.env.QB_CLIENT_ID!,
    clientSecret: process.env.QB_CLIENT_SECRET!,
    environment: (process.env.QB_ENVIRONMENT as "sandbox" | "production") ?? "sandbox",
    redirectUri: `${process.env.NEXTAUTH_URL}/api/auth/quickbooks/callback`,
  });
}

/** Refresh and persist the access token if needed. Returns a valid access token. */
async function getValidToken(organisationId: string): Promise<string> {
  const conn = await db.accountingConnection.findUniqueOrThrow({
    where: { organisationId_provider: { organisationId, provider: "quickbooks" } },
  });

  const oauthClient = buildOAuthClient();
  oauthClient.setToken({
    access_token: decrypt(conn.accessToken),
    refresh_token: decrypt(conn.refreshToken),
    realmId: conn.realmId ?? "",
  });

  if (oauthClient.isAccessTokenValid()) {
    return decrypt(conn.accessToken);
  }

  // Refresh
  const refreshed = await oauthClient.refresh();
  const tokens = refreshed.getJson();

  await db.accountingConnection.update({
    where: { organisationId_provider: { organisationId, provider: "quickbooks" } },
    data: {
      accessToken: encrypt(tokens.access_token),
      refreshToken: encrypt(tokens.refresh_token),
    },
  });

  return tokens.access_token;
}

async function qbQuery(
  token: string,
  realmId: string,
  query: string
): Promise<unknown[]> {
  const url = `${QB_BASE_URL}/v3/company/${realmId}/query?query=${encodeURIComponent(query)}&minorversion=70`;
  const res = await fetch(url, {
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/json",
    },
  });
  if (!res.ok) throw new Error(`QB query failed: ${res.status} ${await res.text()}`);
  const json = await res.json() as { QueryResponse: Record<string, unknown> };
  // QB returns the entity name as the key
  const values = Object.values(json.QueryResponse).find(Array.isArray);
  return (values as unknown[]) ?? [];
}

export async function syncQuickBooks(organisationId: string): Promise<void> {
  const conn = await db.accountingConnection.findUniqueOrThrow({
    where: { organisationId_provider: { organisationId, provider: "quickbooks" } },
  });

  await db.accountingConnection.update({
    where: { id: conn.id },
    data: { syncStatus: "syncing" },
  });

  try {
    const token = await getValidToken(organisationId);
    const realmId = conn.realmId!;

    // Sync Invoices
    const invoices = await qbQuery(
      token,
      realmId,
      "SELECT * FROM Invoice MAXRESULTS 1000"
    ) as Array<{
      Id: string; CustomerRef: { name: string };
      TotalAmt: number; Balance: number;
      TxnDate: string; DueDate?: string; EmailStatus: string;
    }>;

    for (const inv of invoices) {
      const amountPaid = inv.TotalAmt - inv.Balance;
      let status = "sent";
      if (inv.Balance === 0) status = "paid";
      else if (inv.EmailStatus === "EmailSent" && inv.Balance > 0) status = "sent";

      await db.invoice.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "quickbooks",
            externalId: inv.Id,
          },
        },
        update: {
          customer: inv.CustomerRef.name,
          amount: inv.TotalAmt,
          amountPaid,
          status,
          dueDate: inv.DueDate ? new Date(inv.DueDate) : null,
        },
        create: {
          organisationId,
          provider: "quickbooks",
          externalId: inv.Id,
          customer: inv.CustomerRef.name,
          amount: inv.TotalAmt,
          amountPaid,
          status,
          issueDate: new Date(inv.TxnDate),
          dueDate: inv.DueDate ? new Date(inv.DueDate) : null,
        },
      });
    }

    // Sync Bills
    const bills = await qbQuery(
      token,
      realmId,
      "SELECT * FROM Bill MAXRESULTS 1000"
    ) as Array<{
      Id: string; VendorRef: { name: string };
      TotalAmt: number; Balance: number;
      TxnDate: string; DueDate?: string;
    }>;

    for (const bill of bills) {
      const amountPaid = bill.TotalAmt - bill.Balance;
      const status = bill.Balance === 0 ? "paid" : "open";

      await db.bill.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "quickbooks",
            externalId: bill.Id,
          },
        },
        update: {
          vendor: bill.VendorRef.name,
          amount: bill.TotalAmt,
          amountPaid,
          status,
          dueDate: bill.DueDate ? new Date(bill.DueDate) : null,
        },
        create: {
          organisationId,
          provider: "quickbooks",
          externalId: bill.Id,
          vendor: bill.VendorRef.name,
          amount: bill.TotalAmt,
          amountPaid,
          status,
          issueDate: new Date(bill.TxnDate),
          dueDate: bill.DueDate ? new Date(bill.DueDate) : null,
        },
      });
    }

    // Sync expense transactions from Purchase records
    const purchases = await qbQuery(
      token,
      realmId,
      "SELECT * FROM Purchase MAXRESULTS 1000"
    ) as Array<{
      Id: string; TxnDate: string; TotalAmt: number;
      AccountRef?: { name: string };
      EntityRef?: { name: string };
      PrivateNote?: string;
    }>;

    for (const p of purchases) {
      await db.transaction.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "quickbooks",
            externalId: `purchase-${p.Id}`,
          },
        },
        update: {
          amount: p.TotalAmt,
          date: new Date(p.TxnDate),
          category: p.AccountRef?.name ?? null,
          customerVendor: p.EntityRef?.name ?? null,
          description: p.PrivateNote ?? null,
        },
        create: {
          organisationId,
          provider: "quickbooks",
          externalId: `purchase-${p.Id}`,
          type: "expense",
          amount: p.TotalAmt,
          date: new Date(p.TxnDate),
          category: p.AccountRef?.name ?? null,
          customerVendor: p.EntityRef?.name ?? null,
          description: p.PrivateNote ?? null,
        },
      });
    }

    // Sync income transactions from Deposit records
    const deposits = await qbQuery(
      token,
      realmId,
      "SELECT * FROM Deposit MAXRESULTS 1000"
    ) as Array<{
      Id: string; TxnDate: string; TotalAmt: number;
      DepositToAccountRef?: { name: string };
      PrivateNote?: string;
    }>;

    for (const d of deposits) {
      await db.transaction.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "quickbooks",
            externalId: `deposit-${d.Id}`,
          },
        },
        update: {
          amount: d.TotalAmt,
          date: new Date(d.TxnDate),
          category: d.DepositToAccountRef?.name ?? null,
          description: d.PrivateNote ?? null,
        },
        create: {
          organisationId,
          provider: "quickbooks",
          externalId: `deposit-${d.Id}`,
          type: "income",
          amount: d.TotalAmt,
          date: new Date(d.TxnDate),
          category: d.DepositToAccountRef?.name ?? null,
          description: d.PrivateNote ?? null,
        },
      });
    }

    await db.accountingConnection.update({
      where: { id: conn.id },
      data: { syncStatus: "idle", lastSyncedAt: new Date() },
    });
  } catch (err) {
    await db.accountingConnection.update({
      where: { id: conn.id },
      data: { syncStatus: "error" },
    });
    throw err;
  }
}
