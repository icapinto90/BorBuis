/**
 * Rebuilds daily CashFlowSnapshot rows for an organisation
 * from the Transaction table. Called after each sync.
 */
import { Decimal } from "@prisma/client/runtime/library";
import { db } from "@/lib/db";

export async function rebuildCashFlowSnapshots(
  organisationId: string,
  daysBack = 90
): Promise<void> {
  const since = new Date();
  since.setDate(since.getDate() - daysBack);
  since.setHours(0, 0, 0, 0);

  // Aggregate daily cash in/out from transactions
  const dailyAgg = await db.$queryRaw<
    { date: Date; cash_in: string; cash_out: string }[]
  >`
    SELECT
      date_trunc('day', date)::date AS date,
      SUM(CASE WHEN type = 'income'  THEN amount ELSE 0 END) AS cash_in,
      SUM(CASE WHEN type = 'expense' THEN amount ELSE 0 END) AS cash_out
    FROM "Transaction"
    WHERE "organisationId" = ${organisationId}
      AND date >= ${since}
    GROUP BY date_trunc('day', date)
    ORDER BY date ASC
  `;

  if (dailyAgg.length === 0) return;

  // Calculate running balance: start from balance 90 days ago
  // For MVP we treat the first day's opening balance as 0
  let runningBalance = new Decimal(0);

  for (const row of dailyAgg) {
    const cashIn = new Decimal(row.cash_in ?? 0);
    const cashOut = new Decimal(row.cash_out ?? 0);
    const netCash = cashIn.minus(cashOut);
    runningBalance = runningBalance.plus(netCash);

    await db.cashFlowSnapshot.upsert({
      where: {
        organisationId_date: {
          organisationId,
          date: row.date,
        },
      },
      update: {
        cashIn,
        cashOut,
        netCash,
        runningBalance,
      },
      create: {
        organisationId,
        date: row.date,
        cashIn,
        cashOut,
        netCash,
        runningBalance,
      },
    });
  }
}
