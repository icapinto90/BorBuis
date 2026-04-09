import type { Alert } from "@prisma/client";

const severityStyles = {
  warning: "bg-amber-50 border-amber-200 text-amber-800",
  critical: "bg-red-50 border-red-200 text-red-800",
};

export function AlertBanner({ alert }: { alert: Alert }) {
  const styles = severityStyles[alert.severity as "warning" | "critical"];
  return (
    <div className={`border rounded-lg px-4 py-3 text-sm ${styles}`}>
      <span className="font-medium">{alert.title}</span>
      <span className="ml-2 opacity-75">{alert.body}</span>
    </div>
  );
}
