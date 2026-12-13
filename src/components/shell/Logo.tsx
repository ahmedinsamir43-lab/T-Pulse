/** Bildmarke von ColdChain Control: Temperaturpunkt und Pulslinie. */
export function Logo({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 40" className={className} aria-hidden>
      <rect width="40" height="40" rx="11" fill="var(--accent)" />
      <path
        className="logo-pulse"
        d="M5 23h7l3-9 5 15 4-10 2 4h9"
        fill="none"
        stroke="var(--on-accent)"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="30.5" cy="10.5" r="3" fill="none" stroke="var(--on-accent)" strokeWidth="2.2" />
    </svg>
  );
}
