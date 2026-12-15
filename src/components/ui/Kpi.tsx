import type { ReactNode } from "react";

/** Kennzahl-Kachel: ein Wert mit Bezeichnung und optionalem Hinweis. */
export function Kpi({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: ReactNode;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between text-fg-subtle">
        <span className="text-xs font-medium text-fg-muted">{label}</span>
        {icon}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-fg">{value}</p>
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}
