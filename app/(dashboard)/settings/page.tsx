import { db } from "@/lib/db";

const DEMO_ORG_ID = process.env.DEMO_ORG_ID ?? "";

export default async function SettingsPage() {
  const connections = await db.accountingConnection.findMany({
    where: { organisationId: DEMO_ORG_ID },
  });

  const qb = connections.find((c) => c.provider === "quickbooks");
  const xero = connections.find((c) => c.provider === "xero");

  return (
    <div className="space-y-6 max-w-2xl">
      <h1 className="text-2xl font-semibold text-gray-900">Settings</h1>

      <div className="space-y-4">
        <h2 className="text-base font-medium text-gray-900">Accounting Integrations</h2>

        {/* QuickBooks */}
        <div className="bg-white border border-gray-200 rounded-lg p-5 flex items-center justify-between">
          <div>
            <p className="font-medium text-gray-900">QuickBooks Online</p>
            {qb ? (
              <p className="text-sm text-gray-500 mt-0.5">
                Connected · Last synced:{" "}
                {qb.lastSyncedAt
                  ? qb.lastSyncedAt.toLocaleString()
                  : "Never"}
                {qb.syncStatus === "error" && (
                  <span className="ml-2 text-red-600">(Sync error)</span>
                )}
              </p>
            ) : (
              <p className="text-sm text-gray-400 mt-0.5">Not connected</p>
            )}
          </div>
          <a
            href={qb ? "/api/auth/quickbooks/disconnect" : "/api/auth/quickbooks/connect"}
            className={`px-4 py-2 text-sm rounded-md font-medium ${
              qb
                ? "border border-gray-300 text-gray-700 hover:bg-gray-50"
                : "bg-indigo-600 text-white hover:bg-indigo-700"
            }`}
          >
            {qb ? "Disconnect" : "Connect"}
          </a>
        </div>

        {/* Xero */}
        <div className="bg-white border border-gray-200 rounded-lg p-5 flex items-center justify-between">
          <div>
            <p className="font-medium text-gray-900">Xero</p>
            {xero ? (
              <p className="text-sm text-gray-500 mt-0.5">
                Connected · Last synced:{" "}
                {xero.lastSyncedAt
                  ? xero.lastSyncedAt.toLocaleString()
                  : "Never"}
              </p>
            ) : (
              <p className="text-sm text-gray-400 mt-0.5">Not connected</p>
            )}
          </div>
          <a
            href={xero ? "/api/auth/xero/disconnect" : "/api/auth/xero/connect"}
            className={`px-4 py-2 text-sm rounded-md font-medium ${
              xero
                ? "border border-gray-300 text-gray-700 hover:bg-gray-50"
                : "bg-indigo-600 text-white hover:bg-indigo-700"
            }`}
          >
            {xero ? "Disconnect" : "Connect"}
          </a>
        </div>
      </div>
    </div>
  );
}
