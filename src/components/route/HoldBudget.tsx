"use client";

import { getNode, orgNode } from "@/data/network";
import type { RoutePlan, Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDuration, formatLocal } from "@/lib/format";

import { code } from "./describe";

/**
 * Haltezeit-Budget je Abschnitt zwischen zwei Konditionierungen. Der schraffierte Bereich am
 * Ende des Balkens ist der Sicherheitspuffer; endet der Verbrauch darin, ist die Kette gefährdet.
 */
export function HoldBudget({ shipment, plan }: { shipment: Shipment; plan: RoutePlan }) {
  const { t, lang } = useT();
  const totalMin = shipment.holdTimeH * 60;
  const bufferPct = (plan.safetyBufferMin / totalMin) * 100;
  const tz = orgNode(shipment.destOrgId)?.tz;

  if (plan.holdSegments.length === 0) {
    return <p className="text-sm text-fg-muted">{t("hold.open")}</p>;
  }

  return (
    <div className="flex flex-col gap-5">
      {plan.holdSegments.map((segment, index) => {
        const previous = plan.holdSegments[index - 1];
        const from =
          previous?.nodeId !== undefined
            ? t("hold.reicingAt", { node: code(getNode(previous.nodeId)) })
            : t("hold.packout");
        const to =
          segment.endsWith === "reicing" && segment.nodeId
            ? t("hold.reicingAt", { node: code(getNode(segment.nodeId)) })
            : t("hold.delivery");
        const usedPct = Math.min(100, Math.max(0, (segment.usedMin / totalMin) * 100));
        const state =
          segment.marginMin < 0
            ? "bad"
            : segment.marginMin < plan.safetyBufferMin
              ? "warn"
              : "good";
        const fill = { bad: "bg-bad", warn: "bg-warn", good: "bg-good" }[state];
        const text = { bad: "text-bad-text", warn: "text-warn-text", good: "text-good-text" }[
          state
        ];
        return (
          <div key={segment.from}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="text-sm font-medium text-fg">
                {from} → {to}
              </span>
              <span className={`text-sm font-semibold ${text}`}>
                {segment.marginMin < 0
                  ? t("hold.over", { duration: formatDuration(-segment.marginMin, lang) })
                  : t("hold.margin", { duration: formatDuration(segment.marginMin, lang) })}
              </span>
            </div>
            <div
              className="relative mt-2 h-3 overflow-hidden rounded-full bg-surface-3"
              role="img"
              aria-label={t("hold.used", {
                used: formatDuration(segment.usedMin, lang),
                total: `${shipment.holdTimeH} h`,
              })}
            >
              <div className={`h-full rounded-full ${fill}`} style={{ width: `${usedPct}%` }} />
              <div
                className="tp-hatch absolute inset-y-0 right-0 border-l border-warn"
                style={{ width: `${bufferPct}%` }}
              />
            </div>
            <div className="mt-1.5 flex flex-wrap justify-between gap-x-3 text-xs text-fg-subtle">
              <span>
                {t("hold.used", {
                  used: formatDuration(segment.usedMin, lang),
                  total: `${shipment.holdTimeH} h`,
                })}
              </span>
              <span>{t("hold.expires", { time: formatLocal(segment.expiresAt, lang, tz) })}</span>
            </div>
          </div>
        );
      })}
      <p className="text-xs text-fg-subtle">
        {t("hold.buffer", { duration: formatDuration(plan.safetyBufferMin, lang) })}
      </p>
    </div>
  );
}
