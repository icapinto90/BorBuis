/**
 * Revenue Trends page.
 * Shows weekly/monthly revenue with trend line, customer breakdown,
 * job-type breakdown, and period-over-period comparison.
 */
import { db } from "@/lib/db";
import { StatCard } from "@/components/StatCard";
import { RevenueTrendChart, RevenueBreakdownChart } from "@/components/charts/RevenueChart";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

type Period = "weekly" | "monthly";

function startOfMonth(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), 1);
}

function startOfWeek(d: Date): Date {
  const day = d.getDay(); // 0 = Sunday
  const diff = d.getDate() - day;
  return new Date(d.getFullYear(), d.getMonth(), diff);
}

function weekLabel(d: Date): string {
  const m = d.getMonth() + 1;
  const day = d.getDate();
  return `${m}/${day}`;
}

function monthLabel(d: Date): string {
  return d.toLocaleString("default", { month: "short", year: "2-digit" });
}

async function getRevenueData(period: Period) {
  const now = new Date();

  // Fetch 12 weeks or 6 months of income transactions
  const since = new Date();
  if (period === "weekly") {
    since.setDate(since.getDate() - 84); // 12 weeks
  } else {
    since.setMonth(since.getMonth() - 6);
    since.setDate(1);
  }
  since.setHours(0, 0, 0, 0);

  const transactions = await db.transaction.findMany({
    where: {
      organisationId: DEMO_ORG_ID,
      type: "income",
      date: { gte: since },
    },
    select: { date: true, amount: true, customerVendor: true, category: true },
  });

  // ── Period trend data ────────────────────────────────────────────────────
  const bucketMap = new Map<string, number>();

  for (const tx of transactions) {
    let key: string;
    if (period === "weekly") {
      const weekStart = startOfWeek(tx.date);
      key = weekLabel(weekStart);
    } else {
      key = monthLabel(tx.date);
    }
    bucketMap.set(key, (bucketMap.get(key) ?? 0) + Number(tx.amount));
  }

  // Generate all bucket labels in order so gaps show as 0
  const trendData: { label: string; revenue: number }[] = [];
  if (period === "weekly") {
    for (let i = 11; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i * 7);
      const weekStart = startOfWeek(d);
      const key = weekLabel(weekStart);
      if (!trendData.find((x) => x.label === key)) {
        trendData.push({ label: key, revenue: Math.round(bucketMap.get(key) ?? 0) });
      }
    }
  } else {
    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = monthLabel(d);
      trendData.push({ label: key, revenue: Math.round(bucketMap.get(key) ?? 0) });
    }
  }

  // ── Customer breakdown (top 8 by revenue) ────────────────────────────────
  const customerMap = new Map<string, number>();
  for (const tx of transactions) {
    const key = tx.customerVendor ?? "Unknown";
    customerMap.set(key, (customerMap.get(key) ?? 0) + Number(tx.amount));
  }
  const customerData = Array.from(customerMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, revenue]) => ({ name, revenue: Math.round(revenue) }));

  // ── Job/category breakdown (top 8) ───────────────────────────────────────
  const categoryMap = new Map<string, number>();
  for (const tx of transactions) {
    const key = tx.category ?? "uncategorized";
    categoryMap.set(key, (categoryMap.get(key) ?? 0) + Number(tx.amount));
  }
  const categoryData = Array.from(categoryMap.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 8)
    .map(([name, revenue]) => ({ name, revenue: Math.round(revenue) }));

  // ── Period-over-period: this month vs last month ──────────────────────────
  const thisMonthStart = startOfMonth(now);
  const lastMonthStart = startOfMonth(new Date(now.getFullYear(), now.getMonth() - 1, 1));
  const lastMonthEnd = new Date(thisMonthStart.getTime() - 1);

  const [thisMonthTxs, lastMonthTxs] = await Promise.all([
    db.transaction.aggregate({
      where: {
        organisationId: DEMO_ORG_ID,
        type: "income",
        date: { gte: thisMonthStart },
      },
      _sum: { amount: true },
    }),
    db.transaction.aggregate({
      where: {
        organisationId: DEMO_ORG_ID,
        type: "income",
        date: { gte: lastMonthStart, lte: lastMonthEnd },
      },
      _sum: { amount: true },
    }),
  ]);

  const thisMonth = Math.round(Number(thisMonthTxs._sum.amount ?? 0));
  const lastMonth = Math.round(Number(lastMonthTxs._sum.amount ?? 0));
  const momChange = lastMonth > 0 ? ((thisMonth - lastMonth) / lastMonth) * 100 : 0;
  const totalPeriod = Math.round(transactions.reduce((s, tx) => s + Number(tx.amount), 0));

  return { trendData, customerData, categoryData, thisMonth, lastMonth, momChange, totalPeriod };
}

export default async function RevenuePage({
  searchParams,
}: {
  searchParams: { period?: string };
}) {
  const period: Period =
    searchParams.period === "monthly" ? "monthly" : "weekly";

  const {
    trendData,
    customerData,
    categoryData,
    thisMonth,
    lastMonth,
    momChange,
    totalPeriod,
  } = await getRevenueData(period);

  const momLabel =
    momChange === 0
      ? "vs last month"
      : momChange > 0
      ? `+${momChange.toFixed(1)}% vs last month`
      : `${momChange.toFixed(1)}% vs last month`;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Revenue Trends</h1>
        <div className="flex gap-2">
          {(["weekly", "monthly"] as const).map((p) => (
            <a
              key={p}
              href={`?period=${p}`}
              className={`px-3 py-1.5 text-sm rounded-md font-medium capitalize ${
                period === p
                  ? "bg-indigo-600 text-white"
                  : "bg-white text-gray-700 border border-gray-300 hover:bg-gray-50"
              }`}
            >
              {p}
            </a>
          ))}
        </div>
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <StatCard
          label="This Month"
          value={`$${thisMonth.toLocaleString()}`}
          description={momLabel}
          positive={momChange >= 0}
        />
        <StatCard
          label="Last Month"
          value={`$${lastMonth.toLocaleString()}`}
          description="Previous calendar month"
        />
        <StatCard
          label={period === "weekly" ? "12-Week Revenue" : "6-Month Revenue"}
          value={`$${totalPeriod.toLocaleString()}`}
          description="Total income for period"
          positive
        />
      </div>

      {/* Trend chart */}
      <div className="bg-white rounded-lg border border-gray-200 p-6">
        <h2 className="text-sm font-medium text-gray-500 mb-4">
          {period === "weekly" ? "Weekly Revenue (12 weeks)" : "Monthly Revenue (6 months)"}
        </h2>
        <RevenueTrendChart data={trendData} />
      </div>

      {/* Breakdowns */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h2 className="text-sm font-medium text-gray-500 mb-4">Revenue by Customer</h2>
          <RevenueBreakdownChart data={customerData} label="Revenue" />
        </div>
        <div className="bg-white rounded-lg border border-gray-200 p-6">
          <h2 className="text-sm font-medium text-gray-500 mb-4">Revenue by Job Type</h2>
          <RevenueBreakdownChart data={categoryData} label="Revenue" />
        </div>
      </div>
    </div>
  );
}
