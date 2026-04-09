import { NextResponse } from "next/server";
import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export async function GET() {
  await db.accountingConnection.deleteMany({
    where: { organisationId: DEMO_ORG_ID, provider: "quickbooks" },
  });

  return NextResponse.redirect(new URL("/settings", process.env.NEXTAUTH_URL!));
}
