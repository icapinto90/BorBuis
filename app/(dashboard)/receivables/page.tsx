import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

const AGING_BUCKETS = [
  { label: "Current", minDays: -Infinity, maxDays: 0 },
  { label: "1–30 days", minDays: 0, maxDays: 30 },
  { label: "31–60 days", minDays: 30, maxDays: 60 },
  { label: "61–90 days", minDays: 60, maxDays: 90 },
  { label: "90+ days", minDays: 90, maxDays: Infinity },
];

export default async function ReceivablesPage() {
  const invoices = await db.invoice.findMany({
    where: {
      organisationId: DEMO_ORG_ID,
      status: { in: ["sent", "partial", "overdue"] },
    },
    orderBy: { dueDate: "asc" },
  });

  const now = new Date();

  const bucketed = AGING_BUCKETS.map((bucket) => ({
    ...bucket,
    invoices: invoices.filter((inv) => {
      if (!inv.dueDate) return bucket.label === "Current";
      const daysOverdue = Math.floor(
        (now.getTime() - inv.dueDate.getTime()) / 86400000
      );
      return daysOverdue > bucket.minDays && daysOverdue <= bucket.maxDays;
    }),
  }));

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">Receivables (AR)</h1>

      <div className="grid grid-cols-5 gap-3">
        {bucketed.map((bucket) => {
          const total = bucket.invoices.reduce(
            (s, inv) => s + Number(inv.amount) - Number(inv.amountPaid),
            0
          );
          return (
            <div
              key={bucket.label}
              className="bg-white border border-gray-200 rounded-lg p-4 text-center"
            >
              <p className="text-xs text-gray-500">{bucket.label}</p>
              <p className="text-xl font-semibold text-gray-900 mt-1">
                ${total.toLocaleString()}
              </p>
              <p className="text-xs text-gray-400">{bucket.invoices.length} invoices</p>
            </div>
          );
        })}
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {["Customer", "Amount", "Paid", "Outstanding", "Due Date", "Status"].map((h) => (
                <th
                  key={h}
                  className="px-4 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider"
                >
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="bg-white divide-y divide-gray-100">
            {invoices.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">
                  No open invoices. Connect QuickBooks or Xero to sync.
                </td>
              </tr>
            ) : (
              invoices.map((inv) => {
                const outstanding = Number(inv.amount) - Number(inv.amountPaid);
                const isOverdue = inv.dueDate && inv.dueDate < now;
                return (
                  <tr key={inv.id}>
                    <td className="px-4 py-3 text-sm text-gray-900">{inv.customer}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(inv.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(inv.amountPaid).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">${outstanding.toLocaleString()}</td>
                    <td className={`px-4 py-3 text-sm ${isOverdue ? "text-red-600 font-medium" : "text-gray-700"}`}>
                      {inv.dueDate ? inv.dueDate.toLocaleDateString() : "—"}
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
