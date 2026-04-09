/**
 * POST /api/sync
 * Triggers a manual sync for the authenticated organisation.
 * In production this is also called by the pg-boss scheduled job.
 */
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { syncQuickBooks } from "@/lib/sync/quickbooks";
import { syncXero } from "@/lib/sync/xero";
import { rebuildCashFlowSnapshots } from "@/lib/sync/cashflow";
import { runAlertChecks } from "@/lib/alerts";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export async function POST() {
  if (!DEMO_ORG_ID) {
    return NextResponse.json({ error: "No org configured" }, { status: 400 });
  }

  const connections = await db.accountingConnection.findMany({
    where: { organisationId: DEMO_ORG_ID },
  });

  const errors: string[] = [];

  for (const conn of connections) {
    try {
      if (conn.provider === "quickbooks") {
        await syncQuickBooks(DEMO_ORG_ID);
      } else if (conn.provider === "xero") {
        await syncXero(DEMO_ORG_ID);
      }
    } catch (err) {
      errors.push(`${conn.provider}: ${String(err)}`);
    }
  }

  await rebuildCashFlowSnapshots(DEMO_ORG_ID, 90);
  await runAlertChecks(DEMO_ORG_ID);

  return NextResponse.json({
    ok: true,
    synced: connections.map((c) => c.provider),
    errors,
  });
}
