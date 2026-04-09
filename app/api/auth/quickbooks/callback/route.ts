import { NextRequest, NextResponse } from "next/server";
import { buildOAuthClient } from "@/lib/sync/quickbooks";
import { db } from "@/lib/db";
import { encrypt } from "@/lib/encryption";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export async function GET(req: NextRequest) {
  const url = req.url;
  const oauthClient = buildOAuthClient();

  try {
    const authResponse = await oauthClient.createToken(url);
    const tokens = authResponse.getJson();

    await db.accountingConnection.upsert({
      where: {
        organisationId_provider: {
          organisationId: DEMO_ORG_ID,
          provider: "quickbooks",
        },
      },
      update: {
        accessToken: encrypt(tokens.access_token),
        refreshToken: encrypt(tokens.refresh_token),
        realmId: oauthClient.getToken().realmId,
      },
      create: {
        organisationId: DEMO_ORG_ID,
        provider: "quickbooks",
        accessToken: encrypt(tokens.access_token),
        refreshToken: encrypt(tokens.refresh_token),
        realmId: oauthClient.getToken().realmId,
      },
    });

    return NextResponse.redirect(new URL("/settings", req.url));
  } catch (err) {
    console.error("QB OAuth callback error:", err);
    return NextResponse.redirect(new URL("/settings?error=qb_auth_failed", req.url));
  }
}
