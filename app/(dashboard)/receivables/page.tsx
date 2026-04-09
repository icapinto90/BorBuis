import Link from "next/link";
import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

const AGING_BUCKETS = [
  { label: "Current", minDays: -Infinity, maxDays: 0 },
  { label: "1–30 days", minDays: 0, maxDays: 30 },
  { label: "31–60 days", minDays: 30, maxDays: 60 },
  { label: "61–90 days", minDays: 60, maxDays: 90 },
  { label: "90+ days", minDays: 90, maxDays: Infinity },
];

type SortCol = "customer" | "amount" | "outstanding" | "dueDate" | "daysOutstanding";
type SortDir = "asc" | "desc";

function SortHeader({
  col,
  label,
  currentSort,
  currentDir,
}: {
  col: SortCol;
  label: string;
  currentSort: SortCol;
  currentDir: SortDir;
}) {
  const isActive = currentSort === col;
  const nextDir: SortDir = isActive && currentDir === "asc" ? "desc" : "asc";
  const arrow = isActive ? (currentDir === "asc" ? " ↑" : " ↓") : "";
  return (
    <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
      <Link
        href={`?sort=${col}&dir=${nextDir}`}
        className={`hover:text-gray-800 ${isActive ? "text-gray-800" : ""}`}
      >
        {label}{arrow}
      </Link>
    </th>
  );
}

export default async function ReceivablesPage({
  searchParams,
}: {
  searchParams: { sort?: string; dir?: string };
}) {
  const params = searchParams;
  const sortCol = (params.sort as SortCol | undefined) ?? "dueDate";
  const sortDir: SortDir = params.dir === "desc" ? "desc" : "asc";

  const invoices = await db.invoice.findMany({
    where: {
      organisationId: DEMO_ORG_ID,
      status: { in: ["sent", "partial", "overdue"] },
    },
  });

  const now = new Date();

  const enriched = invoices.map((inv) => {
    const outstanding = Number(inv.amount) - Number(inv.amountPaid);
    const daysOutstanding = inv.dueDate
      ? Math.floor((now.getTime() - inv.dueDate.getTime()) / 86400000)
      : 0;
    return { ...inv, outstanding, daysOutstanding };
  });

  enriched.sort((a, b) => {
    let cmp = 0;
    if (sortCol === "customer") cmp = a.customer.localeCompare(b.customer);
    else if (sortCol === "amount") cmp = Number(a.amount) - Number(b.amount);
    else if (sortCol === "outstanding") cmp = a.outstanding - b.outstanding;
    else if (sortCol === "daysOutstanding") cmp = a.daysOutstanding - b.daysOutstanding;
    else {
      // dueDate
      const aTime = a.dueDate?.getTime() ?? 0;
      const bTime = b.dueDate?.getTime() ?? 0;
      cmp = aTime - bTime;
    }
    return sortDir === "desc" ? -cmp : cmp;
  });

  const bucketed = AGING_BUCKETS.map((bucket) => ({
    ...bucket,
    invoices: enriched.filter((inv) => {
      if (!inv.dueDate) return bucket.label === "Current";
      return inv.daysOutstanding > bucket.minDays && inv.daysOutstanding <= bucket.maxDays;
    }),
  }));

  const totalOutstanding = enriched.reduce((s, inv) => s + inv.outstanding, 0);
  const overdueCount = enriched.filter((inv) => inv.daysOutstanding > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Receivables (AR)</h1>
        <div className="text-sm text-gray-500">
          {overdueCount > 0 && (
            <span className="text-red-600 font-medium">{overdueCount} overdue · </span>
          )}
          Total outstanding: <span className="font-semibold text-gray-900">${totalOutstanding.toLocaleString()}</span>
        </div>
      </div>

      {/* Aging buckets */}
      <div className="grid grid-cols-5 gap-3">
        {bucketed.map((bucket) => {
          const total = bucket.invoices.reduce((s, inv) => s + inv.outstanding, 0);
          const isOverdue = bucket.label !== "Current";
          return (
            <div
              key={bucket.label}
              className={`border rounded-lg p-4 text-center ${
                isOverdue && bucket.invoices.length > 0
                  ? "bg-red-50 border-red-200"
                  : "bg-white border-gray-200"
              }`}
            >
              <p className="text-xs text-gray-500">{bucket.label}</p>
              <p className={`text-xl font-semibold mt-1 ${isOverdue && bucket.invoices.length > 0 ? "text-red-700" : "text-gray-900"}`}>
                ${total.toLocaleString()}
              </p>
              <p className="text-xs text-gray-400">{bucket.invoices.length} invoice{bucket.invoices.length !== 1 ? "s" : ""}</p>
            </div>
          );
        })}
      </div>

      {/* Invoice table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <SortHeader col="customer" label="Customer" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="amount" label="Amount" currentSort={sortCol} currentDir={sortDir} />
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Paid</th>
              <SortHeader col="outstanding" label="Outstanding" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="dueDate" label="Due Date" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="daysOutstanding" label="Days Out" currentSort={sortCol} currentDir={sortDir} />
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-100">
            {enriched.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">
                  No open invoices. Connect QuickBooks or Xero to sync.
                </td>
              </tr>
            ) : (
              enriched.map((inv) => {
                const isOverdue = inv.daysOutstanding > 0;
                return (
                  <tr key={inv.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-900">{inv.customer}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(inv.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(inv.amountPaid).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">${inv.outstanding.toLocaleString()}</td>
                    <td className={`px-4 py-3 text-sm ${isOverdue ? "text-red-600 font-medium" : "text-gray-700"}`}>
                      {inv.dueDate ? inv.dueDate.toLocaleDateString() : "—"}
                    </td>
                    <td className={`px-4 py-3 text-sm font-medium ${isOverdue ? "text-red-600" : "text-gray-500"}`}>
                      {isOverdue ? `+${inv.daysOutstanding}d` : inv.daysOutstanding < 0 ? `${Math.abs(inv.daysOutstanding)}d left` : "Today"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 text-xs rounded-full font-medium ${
                        isOverdue
                          ? "bg-red-100 text-red-700"
                          : "bg-amber-100 text-amber-700"
                      }`}>
                        {isOverdue ? "Overdue" : inv.status}
                      </span>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
