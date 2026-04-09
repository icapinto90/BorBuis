/**
 * Cash Flow Dashboard page.
 * Data is fetched server-side from the DB.
 * The CashFlowChart client component handles Recharts rendering.
 */
import { db } from "@/lib/db";
import { CashFlowChart } from "@/components/charts/CashFlowChart";
import { AlertBanner } from "@/components/AlertBanner";
import { StatCard } from "@/components/StatCard";

// TODO: replace with auth session lookup
const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

async function getDashboardData(days: 30 | 60 | 90) {
  const since = new Date();
  since.setDate(since.getDate() - days);

  const [snapshots, alerts, overdueInvoices, upcomingBills] = await Promise.all([
    db.cashFlowSnapshot.findMany({
      where: { organisationId: DEMO_ORG_ID, date: { gte: since } },
      orderBy: { date: "asc" },
    }),
    db.alert.findMany({
      where: { organisationId: DEMO_ORG_ID, resolvedAt: null },
      orderBy: { triggeredAt: "desc" },
    }),
    db.invoice.count({
      where: {
        organisationId: DEMO_ORG_ID,
        status: { in: ["sent", "partial"] },
        dueDate: { lt: new Date() },
      },
    }),
    db.bill.count({
      where: {
        organisationId: DEMO_ORG_ID,
        status: { in: ["open", "partial"] },
        dueDate: { lte: (() => { const d = new Date(); d.setDate(d.getDate() + 7); return d; })() },
      },
    }),
  ]);

  const latestBalance =
    snapshots.length > 0
      ? Number(snapshots[snapshots.length - 1].runningBalance)
      : 0;

  const totalIn = snapshots.reduce((s, r) => s + Number(r.cashIn), 0);
  const totalOut = snapshots.reduce((s, r) => s + Number(r.cashOut), 0);

  return { snapshots, alerts, overdueInvoices, upcomingBills, latestBalance, totalIn, totalOut };
}

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: { days?: string };
}) {
  const days = ([30, 60, 90].includes(Number(searchParams.days))
    ? Number(searchParams.days)
    : 30) as 30 | 60 | 90;

  const { snapshots, alerts, overdueInvoices, upcomingBills, latestBalance, totalIn, totalOut } =
    await getDashboardData(days);

  const chartData = snapshots.map((s) => ({
    date: s.date.toISOString().split("T")[0],
    cashIn: Number(s.cashIn),
    cashOut: Number(s.cashOut),
    balance: Number(s.runningBalance),
  }));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Cash Flow</h1>
        <div className="flex gap-2">
          {([30, 60, 90] as const).map((d) => (
            <a
              key={d}
              href={`?days=${d}`}
              className={`px-3 py-1.5 text-sm rounded-md font-medium ${
                days === d
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              {d}-day
            </a>
          ))}
        </div>
      </div>

      {alerts.length > 0 && (
        <div className="space-y-2">
          {alerts.map((alert) => (
            <AlertBanner key={alert.id} alert={alert} />
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          label="Current Balance"
          value={`$${latestBalance.toLocaleString()}`}
          description="Running cash balance"
        />
        <StatCard
          label={`Cash In (${days}d)`}
          value={`$${totalIn.toLocaleString()}`}
          positive
        />
        <StatCard
          label={`Cash Out (${days}d)`}
          value={`$${totalOut.toLocaleString()}`}
          negative
        />
      </div>

      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h2 className="text-sm font-medium text-gray-500 mb-4">
          Daily Cash Flow ({days} days)
        </h2>
        <CashFlowChart data={chartData} />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-sm text-gray-500">Overdue Invoices</p>
          <p className="text-2xl font-semibold text-red-600 mt-1">
            {overdueInvoices}
          </p>
          <a href="/receivables" className="text-sm text-indigo-600 hover:underline mt-1 block">
            View receivables →
          </a>
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-4">
          <p className="text-sm text-gray-500">Bills Due in 7 Days</p>
          <p className="text-2xl font-semibold text-amber-600 mt-1">
            {upcomingBills}
          </p>
          <a href="/payables" className="text-sm text-indigo-600 hover:underline mt-1 block">
            View payables →
          </a>
        </div>
      </div>
    </div>
  );
}
