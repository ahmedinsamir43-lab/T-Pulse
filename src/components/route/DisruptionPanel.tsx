"use client";

import { CarFront, FileSearch, PlaneTakeoff, Sun, TimerOff, type LucideIcon } from "lucide-react";

import { Pill } from "@/components/ui/Pill";
import {
  exposureEnd,
  PRESET_ORDER,
  PRESETS,
  presetTarget,
  type DisruptionPreset,
} from "@/engine/disruptions";
import { activeDisruptions } from "@/engine/routing";
import { clearable } from "@/engine/simulation";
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
  tarmac_heat: Sun,
};

/** Die drei Auslöser der Live-Demo; die übrigen Voreinstellungen stehen darunter. */
const DEMO: DisruptionPreset[] = ["traffic", "tarmac_heat", "customs_import"];

/**
 * Gemeldete Störungen einer Sendung. Die Leitstelle löst typische Fälle aus und hebt sie auf;
 * angeboten wird nur, was zur aktuellen Position der Sendung passt.
 */
export function DisruptionPanel({
  shipment,
  plan,
  now,
  canReport,
}: {
  shipment: Shipment;
  plan: RoutePlan;
  now: number;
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
    const target = presetTarget(plan, preset, now);
    if (target === undefined) return false;
    if (preset === "tarmac_heat") {
      return !active.some((item) => item.kind === "tarmac_heat" && exposureEnd(item) > now);
    }
    return !active.some((item) => item.kind === PRESETS[preset].kind && item.stepId === target);
  };

  const trigger = (preset: DisruptionPreset, prominent: boolean) => {
    const Icon = ICON[PRESETS[preset].kind];
    return (
      <button
        key={preset}
        type="button"
        disabled={!available(preset)}
        onClick={() => report(shipment.id, preset)}
        className={`flex items-center gap-2 rounded-xl border px-3 text-left text-xs font-medium text-fg transition disabled:cursor-not-allowed disabled:opacity-45 ${
          prominent
            ? "border-warn/50 bg-warn-soft py-2.5 font-semibold hover:brightness-110"
            : "border-line-strong bg-surface-2 py-2 hover:bg-surface-3"
        }`}
      >
        <Icon className="h-4 w-4 shrink-0 text-warn-text" aria-hidden />
        {t(`disruption.preset.${preset}`)}
      </button>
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
            const heat = item.kind === "tarmac_heat";
            const over = item.clearedAt !== undefined || (heat && exposureEnd(item) <= now);
            return (
              <li
                key={item.id}
                className={`flex items-start gap-3 rounded-xl border px-3 py-2.5 ${
                  over ? "border-line bg-surface-2/50" : "border-warn/40 bg-warn-soft"
                }`}
              >
                <Icon
                  className={`mt-0.5 h-4 w-4 shrink-0 ${over ? "text-fg-subtle" : "text-warn-text"}`}
                  aria-hidden
                />
                <div className="min-w-0 flex-1">
                  <p className={`text-sm font-medium ${over ? "text-fg-muted" : "text-fg"}`}>
                    {t(DISRUPTION_KEY[item.kind])}
                    {item.delayMin > 0 && ` +${formatDuration(item.delayMin, lang)}`}
                    {heat &&
                      ` · ${formatDuration(item.durationMin ?? 0, lang)} · ${item.ambientC ?? 0} °C`}
                  </p>
                  <p className="mt-0.5 text-xs text-fg-muted">{stepIdLabel(item.stepId, t)}</p>
                  <p className="mt-0.5 text-xs text-fg-subtle">
                    {formatDateTime(item.reportedAt, lang)}
                    {!over &&
                      !heat &&
                      !onRoute.has(item.stepId) &&
                      ` · ${t("disruption.offRoute")}`}
                  </p>
                </div>
                {item.clearedAt !== undefined ? (
                  <Pill tone="idle">{t("disruption.cleared")}</Pill>
                ) : over ? (
                  <Pill tone="idle">{t("disruption.over")}</Pill>
                ) : (
                  canReport &&
                  clearable(shipment, item, now) && (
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
              {t("disruption.demo")}
            </p>
            <p className="mt-1 text-xs text-fg-subtle">{t("disruption.reportHint")}</p>
            <div className="mt-3 grid gap-2 sm:grid-cols-3 xl:grid-cols-1 2xl:grid-cols-3">
              {DEMO.map((preset) => trigger(preset, true))}
            </div>
            <p className="mt-4 text-xs font-semibold uppercase tracking-wide text-fg-muted">
              {t("disruption.report")}
            </p>
            <div className="mt-2 grid gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              {PRESET_ORDER.filter((preset) => !DEMO.includes(preset)).map((preset) =>
                trigger(preset, false),
              )}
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
