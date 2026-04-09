import { NextResponse } from "next/server";
import { buildOAuthClient } from "@/lib/sync/quickbooks";

export async function GET() {
  const oauthClient = buildOAuthClient();
  const authUri = oauthClient.authorizeUri({
    scope: ["com.intuit.quickbooks.accounting"],
    state: crypto.randomUUID(),
  });
  return NextResponse.redirect(authUri);
}
