interface StatCardProps {
  label: string;
  value: string;
  description?: string;
  positive?: boolean;
  negative?: boolean;
}

export function StatCard({ label, value, description, positive, negative }: StatCardProps) {
  const valueColor = positive
    ? "text-green-600"
    : negative
    ? "text-red-600"
    : "text-gray-900";

  return (
    <div className="bg-white rounded-lg border border-gray-200 p-5">
      <p className="text-sm text-gray-500">{label}</p>
      <p className={`text-2xl font-semibold mt-1 ${valueColor}`}>{value}</p>
      {description && <p className="text-xs text-gray-400 mt-1">{description}</p>}
    </div>
  );
}
