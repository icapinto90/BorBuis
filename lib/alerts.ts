/**
 * Alert engine — checks an organisation for actionable conditions
 * and creates Alert records if not already open.
 *
 * Thresholds are configurable via AlertSettings. Falls back to defaults
 * if no settings record exists for the organisation.
 */
import { db } from "@/lib/db";
import { sendAlertEmail } from "@/lib/email";

const DEFAULT_RUNWAY_WARNING_DAYS = 60;
const DEFAULT_RUNWAY_CRITICAL_DAYS = 30;

export async function runAlertChecks(organisationId: string): Promise<void> {
  const settings = await db.alertSettings.findUnique({
    where: { organisationId },
  });

  await checkRunwayAlert(organisationId, settings);
  await checkOverdueInvoices(organisationId, settings);
  await checkLargeBillsDue(organisationId, settings);
}

async function checkRunwayAlert(
  organisationId: string,
  settings: { runwayWarningDays: number; runwayCriticalDays: number; emailNotifications: boolean; notificationEmail: string | null } | null
): Promise<void> {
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

  const warningDays = settings?.runwayWarningDays ?? DEFAULT_RUNWAY_WARNING_DAYS;
  const criticalDays = settings?.runwayCriticalDays ?? DEFAULT_RUNWAY_CRITICAL_DAYS;

  let severity: "warning" | "critical" | null = null;
  if (runwayDays <= criticalDays) severity = "critical";
  else if (runwayDays <= warningDays) severity = "warning";

  if (!severity) return;

  const alert = await upsertAlert(organisationId, "low_runway", severity, {
    title: `Low cash runway: ~${Math.round(runwayDays)} days`,
    body: `At your current spend rate, cash will run out in approximately ${Math.round(runwayDays)} days. Consider reviewing upcoming expenses or accelerating collections.`,
  });

  if (alert && settings?.emailNotifications && settings.notificationEmail) {
    await sendAlertEmail({
      to: settings.notificationEmail,
      subject: alert.title,
      body: alert.body,
      severity,
    });
  }
}

async function checkOverdueInvoices(
  organisationId: string,
  settings: { emailNotifications: boolean; notificationEmail: string | null } | null
): Promise<void> {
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

  const alert = await upsertAlert(organisationId, "overdue_invoice", "warning", {
    title: `${overdue.length} overdue invoice${overdue.length > 1 ? "s" : ""} ($${totalOverdue.toLocaleString()})`,
    body: `You have ${overdue.length} overdue invoices totaling $${totalOverdue.toLocaleString()} outstanding. The oldest overdue customer is ${overdue[0].customer}.`,
  });

  if (alert && settings?.emailNotifications && settings.notificationEmail) {
    await sendAlertEmail({
      to: settings.notificationEmail,
      subject: alert.title,
      body: alert.body,
      severity: "warning",
    });
  }
}

async function checkLargeBillsDue(
  organisationId: string,
  settings: { emailNotifications: boolean; notificationEmail: string | null } | null
): Promise<void> {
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

  const alert = await upsertAlert(organisationId, "large_bill_due", "warning", {
    title: `${upcoming.length} bill${upcoming.length > 1 ? "s" : ""} due in 7 days ($${totalDue.toLocaleString()})`,
    body: `${upcoming.length} bills totaling $${totalDue.toLocaleString()} are due within 7 days. Largest: ${upcoming[0].vendor} ($${Number(upcoming[0].amount).toLocaleString()}).`,
  });

  if (alert && settings?.emailNotifications && settings.notificationEmail) {
    await sendAlertEmail({
      to: settings.notificationEmail,
      subject: alert.title,
      body: alert.body,
      severity: "warning",
    });
  }
}

async function upsertAlert(
  organisationId: string,
  type: string,
  severity: "warning" | "critical",
  content: { title: string; body: string }
) {
  // Resolve any existing open alerts of this type, then create a fresh one
  await db.alert.updateMany({
    where: { organisationId, type, resolvedAt: null },
    data: { resolvedAt: new Date() },
  });

  return db.alert.create({
    data: {
      organisationId,
      type,
      severity,
      title: content.title,
      body: content.body,
    },
  });
}

/**
 * Compute projected runway days for a given organisation.
 * Returns null if there's not enough data.
 */
export async function getRunwayProjection(organisationId: string): Promise<{
  runwayDays: number;
  avgDailyBurn: number;
  currentBalance: number;
  projectedZeroDate: Date | null;
} | null> {
  const snapshots = await db.cashFlowSnapshot.findMany({
    where: { organisationId },
    orderBy: { date: "desc" },
    take: 30,
  });

  if (snapshots.length < 7) return null;

  const latest = snapshots[0];
  const currentBalance = Number(latest.runningBalance);
  const avgDailyBurn =
    snapshots.reduce((sum, s) => sum + Number(s.cashOut), 0) / snapshots.length;

  if (avgDailyBurn <= 0) return null;

  const runwayDays = currentBalance / avgDailyBurn;
  const projectedZeroDate =
    runwayDays > 0
      ? new Date(Date.now() + runwayDays * 86400000)
      : null;

  return { runwayDays: Math.round(runwayDays), avgDailyBurn: Math.round(avgDailyBurn), currentBalance, projectedZeroDate };
}
