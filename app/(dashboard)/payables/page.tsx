import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export default async function PayablesPage() {
  const bills = await db.bill.findMany({
    where: {
      organisationId: DEMO_ORG_ID,
      status: { in: ["open", "partial", "overdue"] },
    },
    orderBy: { dueDate: "asc" },
  });

  const now = new Date();
  const in7Days = new Date();
  in7Days.setDate(in7Days.getDate() + 7);

  const totalOutstanding = bills.reduce(
    (s, b) => s + Number(b.amount) - Number(b.amountPaid),
    0
  );
  const dueSoon = bills
    .filter((b) => b.dueDate && b.dueDate <= in7Days)
    .reduce((s, b) => s + Number(b.amount) - Number(b.amountPaid), 0);

  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold text-gray-900">Payables (AP)</h1>

      <div className="grid grid-cols-2 gap-4">
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <p className="text-sm text-gray-500">Total Outstanding</p>
          <p className="text-2xl font-semibold text-gray-900 mt-1">
            ${totalOutstanding.toLocaleString()}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-lg p-5">
          <p className="text-sm text-gray-500">Due in 7 Days</p>
          <p className="text-2xl font-semibold text-amber-600 mt-1">
            ${dueSoon.toLocaleString()}
          </p>
        </div>
      </div>

      <div className="bg-white border border-gray-200 rounded-lg overflow-hidden">
        <table className="min-w-full divide-y divide-gray-200">
          <thead className="bg-gray-50">
            <tr>
              {["Vendor", "Amount", "Paid", "Outstanding", "Due Date", "Status"].map((h) => (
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
            {bills.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-sm text-gray-400">
                  No open bills. Connect QuickBooks or Xero to sync.
                </td>
              </tr>
            ) : (
              bills.map((bill) => {
                const outstanding = Number(bill.amount) - Number(bill.amountPaid);
                const isOverdue = bill.dueDate && bill.dueDate < now;
                const isDueSoon = bill.dueDate && bill.dueDate <= in7Days && !isOverdue;
                return (
                  <tr key={bill.id}>
                    <td className="px-4 py-3 text-sm text-gray-900">{bill.vendor}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(bill.amount).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm text-gray-700">${Number(bill.amountPaid).toLocaleString()}</td>
                    <td className="px-4 py-3 text-sm font-medium text-gray-900">${outstanding.toLocaleString()}</td>
                    <td className={`px-4 py-3 text-sm ${isOverdue ? "text-red-600 font-medium" : isDueSoon ? "text-amber-600 font-medium" : "text-gray-700"}`}>
                      {bill.dueDate ? bill.dueDate.toLocaleDateString() : "—"}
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
