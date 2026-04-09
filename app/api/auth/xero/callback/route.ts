import { NextRequest, NextResponse } from "next/server";
import { XeroClient } from "xero-node";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/encryption";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

function buildXeroClient(): XeroClient {
  return new XeroClient({
    clientId: process.env.XERO_CLIENT_ID!,
    clientSecret: process.env.XERO_CLIENT_SECRET!,
    redirectUris: [`${process.env.NEXTAUTH_URL}/api/auth/xero/callback`],
    scopes: "accounting.transactions.read accounting.reports.read openid profile email".split(" "),
  });
}

export async function GET(req: NextRequest) {
  const callbackUrl = req.url;

  try {
    const xero = buildXeroClient();
    const tokenSet = await xero.apiCallback(callbackUrl);

    // Fetch available tenants (organisations in Xero)
    await xero.updateTenants();
    const tenants = xero.tenants;
    if (!tenants || tenants.length === 0) {
      return NextResponse.redirect(new URL("/settings?error=xero_no_tenants", req.url));
    }

    // Use the first tenant for the MVP
    const tenant = tenants[0];

    await db.accountingConnection.upsert({
      where: {
        organisationId_provider: {
          organisationId: DEMO_ORG_ID,
          provider: "xero",
        },
      },
      update: {
        accessToken: encrypt(tokenSet.access_token!),
        refreshToken: encrypt(tokenSet.refresh_token!),
        tenantId: tenant.tenantId,
      },
      create: {
        organisationId: DEMO_ORG_ID,
        provider: "xero",
        accessToken: encrypt(tokenSet.access_token!),
        refreshToken: encrypt(tokenSet.refresh_token!),
        tenantId: tenant.tenantId,
      },
    });

    return NextResponse.redirect(new URL("/settings", req.url));
  } catch (err) {
    console.error("Xero OAuth callback error:", err);
    return NextResponse.redirect(new URL("/settings?error=xero_auth_failed", req.url));
  }
}
