/**
 * Alert engine — checks an organisation for actionable conditions
 * and creates Alert records if not already open.
 */
import { db } from "@/lib/db";

const RUNWAY_WARNING_DAYS = 30;
const RUNWAY_CRITICAL_DAYS = 14;

export async function runAlertChecks(organisationId: string): Promise<void> {
  await checkRunwayAlert(organisationId);
  await checkOverdueInvoices(organisationId);
  await checkLargeBillsDue(organisationId);
}

async function checkRunwayAlert(organisationId: string): Promise<void> {
  const snapshots = await db.cashFlowSnapshot.findMany({
    where: { organisationId },
    orderBy: { date: "desc" },
    take: 30,
  });

  if (snapshots.length === 0) return;

  const latest = snapshots[0];
  const avgDailyBurn =
    snapshots.reduce((sum, s) => sum + Number(s.cashOut), 0) / snapshots.length;

  if (avgDailyBurn <= 0) return;

  const runwayDays = Number(latest.runningBalance) / avgDailyBurn;

  let severity: "warning" | "critical" | null = null;
  if (runwayDays <= RUNWAY_CRITICAL_DAYS) severity = "critical";
  else if (runwayDays <= RUNWAY_WARNING_DAYS) severity = "warning";

  if (!severity) return;

  await upsertAlert(organisationId, "low_runway", severity, {
    title: `Low cash runway: ~${Math.round(runwayDays)} days`,
    body: `At your current spend rate, cash will run out in approximately ${Math.round(runwayDays)} days. Consider reviewing upcoming expenses or accelerating collections.`,
  });
}

async function checkOverdueInvoices(organisationId: string): Promise<void> {
  const now = new Date();
  const overdue = await db.invoice.findMany({
    where: {
      organisationId,
      status: { in: ["sent", "partial"] },
      dueDate: { lt: now },
    },
    orderBy: { amount: "desc" },
    take: 10,
  });

  if (overdue.length === 0) return;

  const totalOverdue = overdue.reduce(
    (sum, inv) => sum + Number(inv.amount) - Number(inv.amountPaid),
    0
  );

  await upsertAlert(organisationId, "overdue_invoice", "warning", {
    title: `${overdue.length} overdue invoice${overdue.length > 1 ? "s" : ""} ($${totalOverdue.toLocaleString()})`,
    body: `You have ${overdue.length} overdue invoices totaling $${totalOverdue.toLocaleString()} outstanding. The oldest overdue customer is ${overdue[0].customer}.`,
  });
}

async function checkLargeBillsDue(organisationId: string): Promise<void> {
  const in7Days = new Date();
  in7Days.setDate(in7Days.getDate() + 7);

  const upcoming = await db.bill.findMany({
    where: {
      organisationId,
      status: { in: ["open", "partial"] },
      dueDate: { lte: in7Days, gte: new Date() },
    },
    orderBy: { amount: "desc" },
    take: 5,
  });

  if (upcoming.length === 0) return;

  const totalDue = upcoming.reduce(
    (sum, bill) => sum + Number(bill.amount) - Number(bill.amountPaid),
    0
  );

  await upsertAlert(organisationId, "large_bill_due", "warning", {
    title: `${upcoming.length} bill${upcoming.length > 1 ? "s" : ""} due in 7 days ($${totalDue.toLocaleString()})`,
    body: `${upcoming.length} bills totaling $${totalDue.toLocaleString()} are due within 7 days. Largest: ${upcoming[0].vendor} ($${Number(upcoming[0].amount).toLocaleString()}).`,
  });
}

async function upsertAlert(
  organisationId: string,
  type: string,
  severity: "warning" | "critical",
  content: { title: string; body: string }
): Promise<void> {
  // Resolve any existing open alerts of this type, then create a fresh one
  await db.alert.updateMany({
    where: { organisationId, type, resolvedAt: null },
    data: { resolvedAt: new Date() },
  });

  await db.alert.create({
    data: {
      organisationId,
      type,
      severity,
      title: content.title,
      body: content.body,
    },
  });
}
