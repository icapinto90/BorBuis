/**
 * Xero sync logic.
 * Fetches invoices and bills, upserts them.
 */
import { XeroClient } from "xero-node";
import { db } from "@/lib/db";
import { decrypt, encrypt } from "@/lib/encryption";

function buildXeroClient(): XeroClient {
  return new XeroClient({
    clientId: process.env.XERO_CLIENT_ID!,
    clientSecret: process.env.XERO_CLIENT_SECRET!,
    redirectUris: [`${process.env.NEXTAUTH_URL}/api/auth/xero/callback`],
    scopes: "accounting.transactions.read accounting.reports.read openid profile email".split(" "),
  });
}

async function getValidXeroClient(organisationId: string): Promise<{ client: XeroClient; tenantId: string }> {
  const conn = await db.accountingConnection.findUniqueOrThrow({
    where: { organisationId_provider: { organisationId, provider: "xero" } },
  });

  const xero = buildXeroClient();
  await xero.setTokenSet({
    access_token: decrypt(conn.accessToken),
    refresh_token: decrypt(conn.refreshToken),
  });

  if (!xero.readTokenSet().expired()) {
    return { client: xero, tenantId: conn.tenantId! };
  }

  const refreshed = await xero.refreshToken();
  await db.accountingConnection.update({
    where: { organisationId_provider: { organisationId, provider: "xero" } },
    data: {
      accessToken: encrypt(refreshed.access_token!),
      refreshToken: encrypt(refreshed.refresh_token!),
    },
  });

  return { client: xero, tenantId: conn.tenantId! };
}

export async function syncXero(organisationId: string): Promise<void> {
  const conn = await db.accountingConnection.findUniqueOrThrow({
    where: { organisationId_provider: { organisationId, provider: "xero" } },
  });

  await db.accountingConnection.update({
    where: { id: conn.id },
    data: { syncStatus: "syncing" },
  });

  try {
    const { client: xero, tenantId } = await getValidXeroClient(organisationId);

    // Sync Invoices (AR: type ACCREC)
    const invoicesResp = await xero.accountingApi.getInvoices(
      tenantId,
      undefined, // ifModifiedSince
      undefined, // where
      undefined, // order
      undefined, // ids
      undefined, // invoiceNumbers
      undefined, // contactIDs
      ["ACCREC"], // types
    );

    for (const inv of invoicesResp.body.invoices ?? []) {
      if (!inv.invoiceID || !inv.contact?.name) continue;
      const amount = inv.total ?? 0;
      const amountPaid = inv.amountPaid ?? 0;
      const status =
        inv.status === "PAID"
          ? "paid"
          : inv.status === "VOIDED"
          ? "voided"
          : "sent";

      await db.invoice.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "xero",
            externalId: inv.invoiceID,
          },
        },
        update: {
          customer: inv.contact.name,
          amount,
          amountPaid,
          status,
          dueDate: inv.dueDate ? new Date(inv.dueDate) : null,
        },
        create: {
          organisationId,
          provider: "xero",
          externalId: inv.invoiceID,
          customer: inv.contact.name,
          amount,
          amountPaid,
          status,
          issueDate: inv.date ? new Date(inv.date) : new Date(),
          dueDate: inv.dueDate ? new Date(inv.dueDate) : null,
        },
      });
    }

    // Sync Bills (AP: type ACCPAY)
    const billsResp = await xero.accountingApi.getInvoices(
      tenantId,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      ["ACCPAY"],
    );

    for (const bill of billsResp.body.invoices ?? []) {
      if (!bill.invoiceID || !bill.contact?.name) continue;
      const amount = bill.total ?? 0;
      const amountPaid = bill.amountPaid ?? 0;
      const status = bill.status === "PAID" ? "paid" : "open";

      await db.bill.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "xero",
            externalId: bill.invoiceID,
          },
        },
        update: {
          vendor: bill.contact.name,
          amount,
          amountPaid,
          status,
          dueDate: bill.dueDate ? new Date(bill.dueDate) : null,
        },
        create: {
          organisationId,
          provider: "xero",
          externalId: bill.invoiceID,
          vendor: bill.contact.name,
          amount,
          amountPaid,
          status,
          issueDate: bill.date ? new Date(bill.date) : new Date(),
          dueDate: bill.dueDate ? new Date(bill.dueDate) : null,
        },
      });
    }

    // Sync bank transactions (SPEND = expense, RECEIVE = income)
    const bankTxnResp = await xero.accountingApi.getBankTransactions(tenantId);
    for (const txn of bankTxnResp.body.bankTransactions ?? []) {
      if (!txn.bankTransactionID) continue;
      const type = txn.type === "SPEND" ? "expense" : "income";
      const amount = txn.total ?? 0;
      const contact = txn.contact?.name ?? null;
      const account = txn.bankAccount?.name ?? null;

      await db.transaction.upsert({
        where: {
          organisationId_provider_externalId: {
            organisationId,
            provider: "xero",
            externalId: txn.bankTransactionID,
          },
        },
        update: {
          type,
          amount,
          date: txn.date ? new Date(txn.date) : new Date(),
          category: account,
          customerVendor: contact,
        },
        create: {
          organisationId,
          provider: "xero",
          externalId: txn.bankTransactionID,
          type,
          amount,
          date: txn.date ? new Date(txn.date) : new Date(),
          category: account,
          customerVendor: contact,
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
