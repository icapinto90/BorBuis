/**
 * GET /api/dashboard?days=30|60|90
 * Returns cash flow snapshots as JSON for client-side consumption.
 */
import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export async function GET(req: NextRequest) {
  const days = Math.min(
    90,
    Math.max(1, Number(req.nextUrl.searchParams.get("days") ?? "30"))
  );

  const since = new Date();
  since.setDate(since.getDate() - days);

  const snapshots = await db.cashFlowSnapshot.findMany({
    where: { organisationId: DEMO_ORG_ID, date: { gte: since } },
    orderBy: { date: "asc" },
    select: { date: true, cashIn: true, cashOut: true, netCash: true, runningBalance: true },
  });

  return NextResponse.json(
    snapshots.map((s) => ({
      date: s.date.toISOString().split("T")[0],
      cashIn: Number(s.cashIn),
      cashOut: Number(s.cashOut),
      netCash: Number(s.netCash),
      balance: Number(s.runningBalance),
    }))
  );
}
