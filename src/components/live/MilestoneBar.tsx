"use client";

import {
  Check,
  ClipboardCheck,
  ClipboardList,
  FlaskConical,
  PackageCheck,
  PlaneLanding,
  PlaneTakeoff,
  Repeat,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

import { code } from "@/components/route/describe";
import { getNode } from "@/data/network";
import type { Milestone, MilestoneKind } from "@/engine/progress";
import { useT } from "@/i18n/useT";
import type { TKey } from "@/i18n";
import { formatDuration, formatLocal } from "@/lib/format";

export const MILESTONE_ICON: Record<MilestoneKind, LucideIcon> = {
  booked: ClipboardList,
  pickup: PackageCheck,
  airport: Warehouse,
  departure: PlaneTakeoff,
  hub: Repeat,
  landed: PlaneLanding,
  cleared: ClipboardCheck,
  delivered: FlaskConical,
};

export const MILESTONE_LABEL: Record<MilestoneKind, TKey> = {
  booked: "milestone.booked",
  pickup: "milestone.pickup",
  airport: "milestone.airport",
  departure: "milestone.departure",
  hub: "milestone.hub",
  landed: "milestone.landed",
  cleared: "milestone.cleared",
  delivered: "milestone.delivered",
};

/** Meilensteine der Kette als Leiste: erledigt, als Nächstes, ausstehend, ohne Termin. */
export function MilestoneBar({ milestones }: { milestones: Milestone[] }) {
  const { t, lang } = useT();
  return (
    <ol className="flex overflow-x-auto px-5 py-4">
      {milestones.map((item, index) => {
        const Icon = item.state === "done" ? Check : MILESTONE_ICON[item.kind];
        const node = item.nodeId ? getNode(item.nodeId) : undefined;
        const previous = milestones[index - 1];
        const reached = previous?.state === "done";
        const circle =
          item.state === "done"
            ? "border-good bg-good text-on-accent"
            : item.state === "next"
              ? "border-accent bg-accent-soft text-accent-text"
              : item.state === "open"
                ? "border-dashed border-bad text-bad-text"
                : "border-line-strong text-fg-subtle";
        return (
          <li
            key={item.id}
            aria-current={item.state === "next" ? "step" : undefined}
            className="relative flex min-w-[7.5rem] flex-1 flex-col items-center px-1 text-center"
          >
            {index > 0 && (
              <span
                aria-hidden
                className={`absolute right-1/2 top-4 h-0.5 w-full -translate-y-1/2 ${
                  reached && item.state === "done"
                    ? "bg-good"
                    : reached
                      ? "bg-gradient-to-r from-good to-line-strong"
                      : "bg-line-strong"
                }`}
              />
            )}
            <span
              className={`relative z-[1] flex h-8 w-8 items-center justify-center rounded-full border-2 bg-surface ${circle}`}
            >
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span
              className={`mt-2 text-xs font-semibold ${
                item.state === "pending" || item.state === "open" ? "text-fg-muted" : "text-fg"
              }`}
            >
              {t(MILESTONE_LABEL[item.kind])}
              {node && item.kind !== "booked" && item.kind !== "pickup" && item.kind !== "delivered"
                ? ` ${code(node)}`
                : ""}
            </span>
            <span className="mt-0.5 whitespace-nowrap font-mono text-[11px] text-fg-muted">
              {item.at ? formatLocal(item.at, lang, node?.tz) : t("milestone.open")}
            </span>
            <span className="mt-0.5 text-[11px]">
              {item.state === "open" ? (
                <span className="text-bad-text">{t("milestone.noConnection")}</span>
              ) : item.delayMin > 0 ? (
                <span className="text-warn-text">+{formatDuration(item.delayMin, lang)}</span>
              ) : item.state === "done" ? (
                <span className="text-good-text">{t("milestone.done")}</span>
              ) : item.state === "next" ? (
                <span className="text-accent-text">{t("milestone.next")}</span>
              ) : (
                <span className="text-fg-subtle">{t("milestone.planned")}</span>
              )}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
