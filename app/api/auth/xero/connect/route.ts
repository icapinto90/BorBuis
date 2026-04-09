import { NextResponse } from "next/server";
import { XeroClient } from "xero-node";
import { cookies } from "next/headers";

function buildXeroClient(): XeroClient {
  return new XeroClient({
    clientId: process.env.XERO_CLIENT_ID!,
    clientSecret: process.env.XERO_CLIENT_SECRET!,
    redirectUris: [`${process.env.NEXTAUTH_URL}/api/auth/xero/callback`],
    scopes: "accounting.transactions.read accounting.reports.read openid profile email".split(" "),
  });
}

export async function GET() {
  const xero = buildXeroClient();
  const consentUrl = await xero.buildConsentUrl();

  // Store code verifier for PKCE validation in callback
  const tokenSet = xero.readTokenSet();
  const cookieStore = await cookies();
  if ((tokenSet as Record<string, unknown>).code_verifier) {
    cookieStore.set("xero_code_verifier", (tokenSet as Record<string, unknown>).code_verifier as string, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      maxAge: 600,
      path: "/",
    });
  }

  return NextResponse.redirect(consentUrl);
}
