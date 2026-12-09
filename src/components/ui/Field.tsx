import type { ReactNode } from "react";

export const INPUT_CLASS =
  "h-10 w-full rounded-xl border border-line-strong bg-surface-2 px-3 text-sm text-fg placeholder:text-fg-subtle disabled:opacity-60";

export function Field({
  label,
  hint,
  error,
  children,
  htmlFor,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  children: ReactNode;
  htmlFor?: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={htmlFor} className="text-xs font-medium text-fg-muted">
        {label}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-bad-text" role="alert">
          {error}
        </p>
      ) : (
        hint && <p className="text-xs text-fg-subtle">{hint}</p>
      )}
    </div>
  );
}

/** Aus den Stammdaten vorbelegter Wert (nicht editierbar). */
export function ReadOnly({
  label,
  value,
  mono,
}: {
  label: string;
  value: ReactNode;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd className={`mt-0.5 text-sm text-fg ${mono ? "font-mono text-[13px]" : ""}`}>{value}</dd>
    </div>
  );
}
