import type { ReactNode } from "react";

export type Tone = "good" | "cold" | "warn" | "bad" | "accent" | "violet" | "idle";

const TONES: Record<Tone, string> = {
  good: "bg-good-soft text-good-text",
  cold: "bg-cold-soft text-cold-text",
  warn: "bg-warn-soft text-warn-text",
  bad: "bg-bad-soft text-bad-text",
  accent: "bg-accent-soft text-accent-text",
  violet: "bg-violet-soft text-violet-text",
  idle: "bg-idle-soft text-fg-muted",
};

export function Pill({
  tone = "idle",
  children,
  icon,
  title,
}: {
  tone?: Tone;
  children: ReactNode;
  icon?: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}
    >
      {icon}
      {children}
    </span>
  );
}
