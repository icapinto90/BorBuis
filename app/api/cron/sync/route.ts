/**
 * GET /api/cron/sync
 * Scheduled sync endpoint — called by Vercel Cron or pg-boss scheduler.
 * Requires CRON_SECRET header to prevent unauthorised triggers.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { syncQuickBooks } from "@/lib/sync/quickbooks";
import { syncXero } from "@/lib/sync/xero";
import { rebuildCashFlowSnapshots } from "@/lib/sync/cashflow";
import { runAlertChecks } from "@/lib/alerts";

export async function GET(req: NextRequest) {
  const secret = req.headers.get("x-cron-secret") ?? req.nextUrl.searchParams.get("secret");
  if (!process.env.CRON_SECRET || secret !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Sync all orgs that have active accounting connections
  const connections = await db.accountingConnection.findMany({
    where: { syncStatus: { not: "syncing" } },
    distinct: ["organisationId"],
    select: { organisationId: true },
  });

  const results: { organisationId: string; status: string; error?: string }[] = [];

  for (const { organisationId } of connections) {
    const orgConnections = await db.accountingConnection.findMany({
      where: { organisationId },
    });

    let orgError: string | undefined;

    for (const conn of orgConnections) {
      try {
        if (conn.provider === "quickbooks") {
          await syncQuickBooks(organisationId);
        } else if (conn.provider === "xero") {
          await syncXero(organisationId);
        }
      } catch (err) {
        orgError = `${conn.provider}: ${String(err)}`;
      }
    }

    await rebuildCashFlowSnapshots(organisationId, 90);
    await runAlertChecks(organisationId);

    results.push({
      organisationId,
      status: orgError ? "error" : "ok",
      ...(orgError ? { error: orgError } : {}),
    });
  }

  return NextResponse.json({ ok: true, synced: results.length, results });
}
