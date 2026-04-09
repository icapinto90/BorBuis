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

type SortCol = "vendor" | "amount" | "outstanding" | "dueDate" | "daysOverdue";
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

export default async function PayablesPage({
  searchParams,
}: {
  searchParams: { sort?: string; dir?: string };
}) {
  const params = searchParams;
  const sortCol = (params.sort as SortCol | undefined) ?? "dueDate";
  const sortDir: SortDir = params.dir === "desc" ? "desc" : "asc";

  const bills = await db.bill.findMany({
    where: {
      organisationId: DEMO_ORG_ID,
      status: { in: ["open", "partial", "overdue"] },
    },
  });

  const now = new Date();
  const in7Days = new Date();
  in7Days.setDate(in7Days.getDate() + 7);

  const enriched = bills.map((bill) => {
    const outstanding = Number(bill.amount) - Number(bill.amountPaid);
    const daysOverdue = bill.dueDate
      ? Math.floor((now.getTime() - bill.dueDate.getTime()) / 86400000)
      : 0;
    return { ...bill, outstanding, daysOverdue };
  });

  enriched.sort((a, b) => {
    let cmp = 0;
    if (sortCol === "vendor") cmp = a.vendor.localeCompare(b.vendor);
    else if (sortCol === "amount") cmp = Number(a.amount) - Number(b.amount);
    else if (sortCol === "outstanding") cmp = a.outstanding - b.outstanding;
    else if (sortCol === "daysOverdue") cmp = a.daysOverdue - b.daysOverdue;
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
    bills: enriched.filter((bill) => {
      if (!bill.dueDate) return bucket.label === "Current";
      return bill.daysOverdue > bucket.minDays && bill.daysOverdue <= bucket.maxDays;
    }),
  }));

  const totalOutstanding = enriched.reduce((s, b) => s + b.outstanding, 0);
  const dueSoon = enriched
    .filter((b) => b.dueDate && b.dueDate <= in7Days && b.daysOverdue <= 0)
    .reduce((s, b) => s + b.outstanding, 0);
  const overdueCount = enriched.filter((b) => b.daysOverdue > 0).length;

  return (
    <div className="space-y-6">
      <div className="flex items-baseline justify-between">
        <h1 className="text-2xl font-semibold text-gray-900">Payables (AP)</h1>
        {overdueCount > 0 && (
          <span className="text-sm text-red-600 font-medium">{overdueCount} overdue</span>
        )}
      </div>

      {/* Summary stats */}
      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <p className="text-sm text-gray-500">Total Outstanding</p>
          <p className="text-2xl font-semibold text-gray-900 mt-1">
            ${totalOutstanding.toLocaleString()}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <p className="text-sm text-gray-500">Due in 7 Days</p>
          <p className={`text-2xl font-semibold mt-1 ${dueSoon > 0 ? "text-amber-600" : "text-gray-900"}`}>
            ${dueSoon.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Aging buckets */}
      <div className="grid grid-cols-5 gap-3">
        {bucketed.map((bucket) => {
          const total = bucket.bills.reduce((s, b) => s + b.outstanding, 0);
          const isOverdue = bucket.label !== "Current";
          return (
            <div
              key={bucket.label}
              className={`border rounded-lg p-4 text-center ${
                isOverdue && bucket.bills.length > 0
                  ? "bg-red-50 border-red-200"
                  : "bg-white border-gray-200"
              }`}
            >
              <p className="text-xs text-gray-500">{bucket.label}</p>
              <p className={`text-xl font-semibold mt-1 ${isOverdue && bucket.bills.length > 0 ? "text-red-700" : "text-gray-900"}`}>
                ${total.toLocaleString()}
              </p>
              <p className="text-xs text-gray-400">{bucket.bills.length} bill{bucket.bills.length !== 1 ? "s" : ""}</p>
            </div>
          );
        })}
      </div>

      {/* Bills table */}
      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              <SortHeader col="vendor" label="Vendor" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="amount" label="Amount" currentSort={sortCol} currentDir={sortDir} />
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Paid</th>
              <SortHeader col="outstanding" label="Outstanding" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="dueDate" label="Due Date" currentSort={sortCol} currentDir={sortDir} />
              <SortHeader col="daysOverdue" label="Days Overdue" currentSort={sortCol} currentDir={sortDir} />
              <th className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">Status</th>
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-100">
            {enriched.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-sm text-gray-400">
                  No open bills. Connect QuickBooks or Xero to sync.
                </td>
              </tr>
            ) : (
              enriched.map((bill) => {
                const isOverdue = bill.daysOverdue > 0;
                const isDueSoon = bill.dueDate && bill.dueDate <= in7Days && !isOverdue;
                return (
                  <tr key={bill.id} className="hover:bg-gray-50">
                    <td className="px-4 py-3 text-sm text-gray-900">{bill.vendor}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(bill.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(bill.amountPaid).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">${bill.outstanding.toLocaleString()}</td>
                    <td className={`px-4 py-3 text-sm ${isOverdue ? "text-red-600 font-medium" : isDueSoon ? "text-amber-600 font-medium" : "text-gray-700"}`}>
                      {bill.dueDate ? bill.dueDate.toLocaleDateString() : "—"}
                    </td>
                    <td className={`px-4 py-3 text-sm font-medium ${isOverdue ? "text-red-600" : isDueSoon ? "text-amber-600" : "text-gray-500"}`}>
                      {isOverdue
                        ? `+${bill.daysOverdue}d`
                        : bill.daysOverdue < 0
                        ? `${Math.abs(bill.daysOverdue)}d left`
                        : "Today"}
                    </td>
                    <td className="px-4 py-3">
                      <span className={`inline-flex px-2 py-0.5 text-xs rounded-full font-medium ${
                        isOverdue
                          ? "bg-red-100 text-red-700"
                          : isDueSoon
                          ? "bg-amber-100 text-amber-700"
                          : "bg-gray-100 text-gray-600"
                      }`}>
                        {isOverdue ? "Overdue" : isDueSoon ? "Due soon" : bill.status}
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
