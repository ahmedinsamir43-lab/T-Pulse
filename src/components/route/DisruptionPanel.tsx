"use client";

import { CarFront, FileSearch, PlaneTakeoff, TimerOff, type LucideIcon } from "lucide-react";

import { Pill } from "@/components/ui/Pill";
import { PRESET_ORDER, PRESETS, presetTarget, type DisruptionPreset } from "@/engine/disruptions";
import { activeDisruptions } from "@/engine/routing";
import type { DisruptionKind, RoutePlan, Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatDuration } from "@/lib/format";
import { DISRUPTION_KEY } from "@/lib/labels";
import { useApp } from "@/store";

import { stepIdLabel } from "./describe";

const ICON: Record<DisruptionKind, LucideIcon> = {
  traffic: CarFront,
  customs_hold: FileSearch,
  flight_delay: PlaneTakeoff,
  flight_cancelled: TimerOff,
};

/** Gemeldete Störungen einer Sendung; die Leitstelle kann typische Fälle melden und aufheben. */
export function DisruptionPanel({
  shipment,
  plan,
  canReport,
}: {
  shipment: Shipment;
  plan: RoutePlan;
  canReport: boolean;
}) {
  const { t, lang } = useT();
  const report = useApp((state) => state.reportDisruption);
  const clear = useApp((state) => state.clearDisruption);
  const all = shipment.disruptions ?? [];
  const active = activeDisruptions(shipment);
  const onRoute = new Set(plan.steps.map((step) => step.id));
  const open = shipment.status === "booked" || shipment.status === "in_transit";

  const available = (preset: DisruptionPreset) => {
    const target = presetTarget(plan, preset);
    return (
      target !== undefined &&
      !active.some((item) => item.kind === PRESETS[preset].kind && item.stepId === target)
    );
  };

  return (
    <div className="flex flex-col gap-4">
      {all.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("disruption.none")}</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {all.map((item) => {
            const Icon = ICON[item.kind];
            const cleared = item.clearedAt !== undefined;
            return (
              <li
                key={item.id}
                className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
                  cleared ? "border-line bg-surface-2/50" : "border-warn/40 bg-warn-soft"
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${cleared ? "text-fg-subtle" : "text-warn-text"}`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${cleared ? "text-fg-muted" : "text-fg"}`}>
                    {t(DISRUPTION_KEY[item.kind])}
                    {item.delayMin > 0 && ` +${formatDuration(item.delayMin, lang)}`}
                  </p>
                  <p className="mt-0.5 text-xs text-fg-muted">{stepIdLabel(item.stepId, t)}</p>
                  <p className="mt-0.5 text-xs text-fg-subtle">
                    {formatDateTime(item.reportedAt, lang)}
                    {!cleared && !onRoute.has(item.stepId) && ` · ${t("disruption.offRoute")}`}
                  </p>
                </div>
                {cleared ? (
                  <Pill tone="idle">{t("disruption.cleared")}</Pill>
                ) : (
                  canReport && (
                    <button
                      type="button"
                      onClick={() => clear(shipment.id, item.id)}
                      className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-fg-muted hover:bg-surface-3 hover:text-fg"
                    >
                      {t("disruption.clear")}
                    </button>
                  )
                )}
              </li>
            );
          })}
        </ul>
      )}

      {open &&
        (canReport ? (
          <div className="border-t border-line pt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-fg-muted">
              {t("disruption.report")}
            </p>
            <p className="mt-1 text-xs text-fg-subtle">{t("disruption.reportHint")}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {PRESET_ORDER.map((preset) => {
                const Icon = ICON[PRESETS[preset].kind];
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={!available(preset)}
                    onClick={() => report(shipment.id, preset)}
                    className="flex items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-3 py-2 text-left text-xs font-medium text-fg transition hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    <Icon className="h-4 w-4 shrink-0 text-warn-text" aria-hidden />
                    {t(`disruption.preset.${preset}`)}
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <p className="border-t border-line pt-3 text-xs text-fg-subtle">
            {t("disruption.restricted")}
          </p>
        ))}
    </div>
  );
}
