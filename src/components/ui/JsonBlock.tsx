export function JsonBlock({ label, value }: { label: string; value: unknown }) {
  return (
    <figure className="min-w-0">
      <figcaption className="mb-1 text-xs font-medium text-fg-muted">{label}</figcaption>
      <pre className="max-h-72 overflow-auto rounded-xl border border-line bg-surface-2 p-3 font-mono text-xs leading-relaxed text-fg-muted">
        {typeof value === "string" ? value : JSON.stringify(value, null, 2)}
      </pre>
    </figure>
  );
}
