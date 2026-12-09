"use client";

import {
  ClipboardCheck,
  FlaskConical,
  PackageCheck,
  Plane,
  Repeat,
  Snowflake,
  Truck,
  type LucideIcon,
} from "lucide-react";
import { Fragment, type ReactNode } from "react";

import { Pill, type Tone } from "@/components/ui/Pill";
import { getNode, orgNode } from "@/data/network";
import { stepState } from "@/engine/progress";
import type { PlanStep, RoutePlan, Shipment, Stage, StepKind } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDuration, formatLocal, formatNumber } from "@/lib/format";
import { STAGE_KEY } from "@/lib/labels";

import { stepTitle } from "./describe";

const ICON: Record<StepKind, LucideIcon> = {
  road: Truck,
  export: ClipboardCheck,
  flight: Plane,
  transfer: Repeat,
  reicing: Snowflake,
  import: ClipboardCheck,
};

const STAGES: Stage[] = ["first_mile", "main_leg", "last_mile"];

/**
 * Zeitplan der Transportkette: Soll und Prognose je Schritt, gegliedert nach Abschnitten.
 * Mit `now` sind abgeschlossene Schritte und der laufende Schritt gekennzeichnet.
 */
export function RouteTimeline({
  shipment,
  plan,
  now,
}: {
  shipment: Shipment;
  plan: RoutePlan;
  now?: number;
}) {
  const { t, lang } = useT();
  const origin = orgNode(shipment.originOrgId);
  const destination = orgNode(shipment.destOrgId);
  const cancelled = new Set(
    plan.issues.flatMap((issue) => (issue.type === "flight_cancelled" ? [issue.stepId] : [])),
  );

  const head = "px-4 py-2 text-left text-xs font-medium text-fg-subtle";
  const cell = "px-4 py-2.5 align-top text-sm";
  const time = "block whitespace-nowrap font-mono text-[12.5px] leading-5";

  const times = (start: string | null, end: string | null, step: PlanStep, tone: string) => (
    <>
      <span className={`${time} ${tone}`}>
        {start ? formatLocal(start, lang, getNode(step.fromNodeId).tz) : "–"}
      </span>
      <span className={`${time} ${tone}`}>
        {end ? formatLocal(end, lang, getNode(step.toNodeId).tz) : "–"}
      </span>
    </>
  );

  const status = (step: PlanStep): ReactNode => {
    if (step.status === "missed") {
      return (
        <Pill tone="bad">
          {t(cancelled.has(step.id) ? "route.status.cancelled" : "route.status.missed")}
        </Pill>
      );
    }
    if (step.status === "unreachable")
      return <Pill tone="idle">{t("route.status.unreachable")}</Pill>;
    if (step.status === "delayed") {
      return <Pill tone="warn">+{formatDuration(step.delayMin, lang)}</Pill>;
    }
    return <Pill tone="good">{t("route.status.on_time")}</Pill>;
  };

  const detail = (step: PlanStep): string => {
    const parts: string[] = [];
    if (step.kind === "road" || step.kind === "flight") {
      if (step.distanceKm !== undefined) {
        parts.push(`${formatNumber(step.distanceKm, lang, step.kind === "road" ? 1 : 0)} km`);
      }
      if (step.via) parts.push(t("route.via", { via: step.via }));
      parts.push(formatDuration(step.requiredMin, lang));
    } else {
      const hint =
        step.kind === "export"
          ? t("route.step.exportHint")
          : step.kind === "import"
            ? t("route.step.importHint")
            : step.kind === "reicing"
              ? t("route.step.reicingHint")
              : undefined;
      if (hint) parts.push(hint);
      parts.push(t("route.minTime", { duration: formatDuration(step.requiredMin, lang) }));
      if (step.slackMin > 0) {
        parts.push(t("route.slack", { duration: formatDuration(step.slackMin, lang) }));
      }
    }
    return parts.join(" · ");
  };

  const milestone = (
    icon: LucideIcon,
    title: string,
    planned: string,
    forecast: string | null,
    tz: string | undefined,
    pill: { tone: Tone; text: string },
  ) => {
    const Icon = icon;
    return (
      <tr className="border-b border-line bg-surface-2/50 last:border-0">
        <td className={cell}>
          <span className="flex items-center gap-2.5 font-semibold text-fg">
            <Icon className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
            {title}
          </span>
        </td>
        <td className={cell}>
          <span className={`${time} text-fg-muted`}>{formatLocal(planned, lang, tz)}</span>
        </td>
        <td className={cell}>
          <span className={`${time} text-fg`}>
            {forecast ? formatLocal(forecast, lang, tz) : "–"}
          </span>
        </td>
        <td className={cell}>
          <Pill tone={pill.tone}>{pill.text}</Pill>
        </td>
      </tr>
    );
  };

  const etaDelay = plan.eta
    ? Math.round((new Date(plan.eta).getTime() - new Date(plan.plannedEta).getTime()) / 60000)
    : 0;
  const receiving = destination?.receiving;

  return (
    <div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse">
          <thead>
            <tr className="border-b border-line">
              <th className={head}>{t("route.col.step")}</th>
              <th className={head}>{t("route.col.planned")}</th>
              <th className={head}>{t("route.col.forecast")}</th>
              <th className={head}>{t("shipments.col.status")}</th>
            </tr>
          </thead>
          <tbody>
            {milestone(
              PackageCheck,
              `${t("route.pickup")} · ${origin?.name ?? ""}`,
              plan.pickupAt,
              plan.pickupAt,
              origin?.tz,
              { tone: "good", text: t("route.status.on_time") },
            )}
            {STAGES.map((stage) => {
              const steps = plan.steps.filter((step) => step.stage === stage);
              if (steps.length === 0) return null;
              return (
                <Fragment key={stage}>
                  <tr className="border-b border-line">
                    <th
                      colSpan={4}
                      scope="rowgroup"
                      className="px-4 pb-1 pt-3 text-left text-[11px] font-semibold uppercase tracking-wide text-fg-subtle"
                    >
                      {t(STAGE_KEY[stage])}
                    </th>
                  </tr>
                  {steps.map((step) => {
                    const Icon = ICON[step.kind];
                    const lost = step.status === "missed" || step.status === "unreachable";
                    const state = now === undefined ? "pending" : stepState(step, now);
                    return (
                      <tr
                        key={step.id}
                        aria-current={state === "active" ? "step" : undefined}
                        className={`border-b border-line ${state === "active" ? "bg-accent-soft" : ""}`}
                      >
                        <td className={cell}>
                          <span className="flex items-start gap-2.5">
                            <Icon
                              className={`mt-0.5 h-4 w-4 shrink-0 ${
                                step.kind === "reicing" ? "text-cold-text" : "text-fg-subtle"
                              }`}
                              aria-hidden
                            />
                            <span className="min-w-0">
                              <span
                                className={`block font-medium ${lost ? "text-fg-muted" : "text-fg"}`}
                              >
                                {stepTitle(step, t)}
                              </span>
                              <span className="mt-0.5 block text-xs text-fg-subtle">
                                {detail(step)}
                              </span>
                            </span>
                          </span>
                        </td>
                        <td className={cell}>
                          {times(step.plannedStart, step.plannedEnd, step, "text-fg-muted")}
                        </td>
                        <td className={cell}>
                          {times(
                            step.start,
                            step.end,
                            step,
                            step.status === "delayed" ? "text-warn-text" : "text-fg",
                          )}
                        </td>
                        <td className={cell}>
                          {status(step)}
                          {state === "active" && (
                            <span className="mt-1 block text-[11px] font-semibold text-accent-text">
                              {t("route.state.active")}
                            </span>
                          )}
                          {state === "done" && (
                            <span className="mt-1 block text-[11px] text-fg-subtle">
                              {t("route.state.done")}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </Fragment>
              );
            })}
            {milestone(
              FlaskConical,
              `${t("route.delivery")} · ${destination?.name ?? ""}`,
              plan.plannedEta,
              plan.eta,
              destination?.tz,
              plan.eta === null
                ? { tone: "bad", text: t("route.status.unreachable") }
                : etaDelay > 0
                  ? { tone: "warn", text: `+${formatDuration(etaDelay, lang)}` }
                  : { tone: "good", text: t("route.status.on_time") },
            )}
          </tbody>
        </table>
      </div>
      {plan.deliveryWaitMin > 0 && receiving && (
        <p className="border-t border-line px-4 py-3 text-xs text-fg-subtle">
          {t("route.deliveryWait", { open: receiving.open, close: receiving.close })}
        </p>
      )}
    </div>
  );
}
