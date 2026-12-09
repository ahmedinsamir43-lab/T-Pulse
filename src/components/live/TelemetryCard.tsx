"use client";

import { PlaneTakeoff, RadioTower, WifiOff } from "lucide-react";
import { useMemo, type ReactNode } from "react";

import { code, stepTitle } from "@/components/route/describe";
import { Card } from "@/components/ui/Card";
import { JsonBlock } from "@/components/ui/JsonBlock";
import { Pill, type Tone } from "@/components/ui/Pill";
import { getLoggerType } from "@/data/equipment";
import { getNode } from "@/data/network";
import { trendOf } from "@/engine/alerts";
import type { Telemetry } from "@/engine/telemetry";
import type { PlanStep, RoutePlan, Shipment } from "@/engine/types";
import { hasArrived } from "@/engine/report";
import { useT } from "@/i18n/useT";
import { lastMessage } from "@/integrations/simulatedLogger";
import { formatDuration, formatLocal, formatNumber } from "@/lib/format";

import { TelemetryChart, type ChartForecast, type ChartSegment } from "./TelemetryChart";

const ms = (value: string) => new Date(value).getTime();

function Stat({ label, value, hint }: { label: string; value: ReactNode; hint?: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-muted">{label}</dt>
      <dd className="mt-1 text-lg font-semibold tracking-tight text-fg">{value}</dd>
      {hint && <dd className="mt-0.5 text-xs text-fg-subtle">{hint}</dd>}
    </div>
  );
}

/** Abschnitte der Kette entlang der Zeitachse; bei Überlappung gilt der zuerst geführte Schritt. */
function useSegments(plan: RoutePlan, roadLabel: string, title: (step: PlanStep) => string) {
  return useMemo(() => {
    const timed = plan.steps.flatMap((step) =>
      step.start !== null && step.end !== null
        ? [{ step, from: ms(step.start), to: ms(step.end) }]
        : [],
    );
    const bounds = [...new Set(timed.flatMap((item) => [item.from, item.to]))].sort(
      (a, b) => a - b,
    );
    const segments: ChartSegment[] = [];
    for (let index = 0; index < bounds.length - 1; index += 1) {
      const from = bounds[index]!;
      const to = bounds[index + 1]!;
      const step = timed.find((item) => item.from <= from && from < item.to)?.step;
      if (!step) continue;
      const previous = segments[segments.length - 1];
      if (previous && previous.id === step.id && previous.to === from) {
        previous.to = to;
        continue;
      }
      const node = code(getNode(step.fromNodeId));
      segments.push({
        id: step.id,
        from,
        to,
        short:
          step.kind === "road"
            ? roadLabel
            : step.kind === "flight"
              ? (step.flightNo ?? "")
              : step.kind === "reicing"
                ? `❄ ${node}`
                : node,
        title: title(step),
      });
    }
    return segments;
  }, [plan, roadLabel, title]);
}

/** Live-Telemetrie des Datenloggers: Kennwerte, Verlauf, Tabelle und letzte Übertragung. */
export function TelemetryCard({
  shipment,
  plan,
  telemetry,
  now,
  predicting,
}: {
  shipment: Shipment;
  plan: RoutePlan;
  telemetry: Telemetry;
  now: number;
  /** Eine prädiktive Warnung ist offen; der Trend wird eingezeichnet */
  predicting: boolean;
}) {
  const { t, lang } = useT();
  const type = getLoggerType(shipment.loggerTypeId);
  const { readings } = telemetry;
  const last = readings[readings.length - 1];
  const pickup = ms(plan.pickupAt);
  const started = now >= pickup;
  const delivered = hasArrived(shipment.status);
  const eta = plan.eta === null ? null : ms(plan.eta);
  const domain = useMemo<[number, number]>(
    () => [pickup, eta ?? Math.max(now, pickup) + 2 * 3_600_000],
    [pickup, eta, now],
  );
  const title = useMemo(() => (step: PlanStep) => stepTitle(step, t), [t]);
  const segments = useSegments(plan, t("telemetry.segRoad"), title);

  const forecast = useMemo<ChartForecast | undefined>(() => {
    if (!predicting) return undefined;
    const trend = trendOf(readings, shipment.minC, shipment.maxC);
    if (!trend || trend.breachAt === null || trend.side === null) return undefined;
    return {
      from: trend.at,
      fromC: trend.fitC,
      to: trend.breachAt,
      toC: trend.side === "high" ? shipment.maxC : shipment.minC,
    };
  }, [predicting, readings, shipment.minC, shipment.maxC]);

  const temp = (value: number) => `${formatNumber(value, lang, 1).replace("-", "−")} °C`;
  const values = readings.map((reading) => reading.temperatureC);
  const out =
    last !== undefined && (last.temperatureC > shipment.maxC || last.temperatureC < shipment.minC);
  const message = useMemo(() => lastMessage(shipment, telemetry), [shipment, telemetry]);

  let link: { tone: Tone; icon: ReactNode; text: string };
  if (telemetry.offline) {
    link = {
      tone: "idle",
      icon: <WifiOff className="h-3 w-3" aria-hidden />,
      text: t("telemetry.linkOffline"),
    };
  } else if (delivered) {
    link = {
      tone: "good",
      icon: <RadioTower className="h-3 w-3" aria-hidden />,
      text: t("telemetry.linkComplete"),
    };
  } else if (telemetry.flightMode) {
    link = {
      tone: "cold",
      icon: <PlaneTakeoff className="h-3 w-3" aria-hidden />,
      text: t("telemetry.linkFlight"),
    };
  } else {
    link = {
      tone: "good",
      icon: <RadioTower className="h-3 w-3" aria-hidden />,
      text: t("telemetry.linkLive"),
    };
  }

  return (
    <Card
      title={t("telemetry.title")}
      subtitle={t("telemetry.subtitle", {
        logger: shipment.loggerDeviceId,
        model: type.model,
        measure: type.measureIntervalMin,
        transmit: type.transmitIntervalMin ?? "–",
      })}
      actions={
        started ? (
          <Pill tone={link.tone} icon={link.icon}>
            {link.text}
          </Pill>
        ) : undefined
      }
    >
      {!started ? (
        <p className="text-sm text-fg-muted">{t("telemetry.notStarted")}</p>
      ) : readings.length === 0 ? (
        <p className="text-sm text-fg-muted">
          {telemetry.offline ? t("telemetry.offlineHint") : t("telemetry.empty")}
        </p>
      ) : (
        <>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-4 sm:grid-cols-3 lg:grid-cols-6">
            <Stat
              label={t("telemetry.current")}
              value={
                <span className={out ? "text-bad-text" : undefined}>
                  {temp(last!.temperatureC)}
                </span>
              }
              hint={t("telemetry.range", { min: temp(shipment.minC), max: temp(shipment.maxC) })}
            />
            <Stat label={t("telemetry.min")} value={temp(Math.min(...values))} />
            <Stat label={t("telemetry.max")} value={temp(Math.max(...values))} />
            <Stat
              label={t("telemetry.ambient")}
              value={last!.ambientC === undefined ? "–" : temp(last!.ambientC)}
            />
            <Stat
              label={t("telemetry.battery")}
              value={last!.batteryPct === undefined ? "–" : `${last!.batteryPct} %`}
            />
            <Stat
              label={t("telemetry.lastSync")}
              value={
                telemetry.lastSyncAt
                  ? formatDuration(Math.max(0, (now - ms(telemetry.lastSyncAt)) / 60000), lang)
                  : "–"
              }
              hint={
                telemetry.buffered > 0
                  ? t("telemetry.bufferedCount", { count: telemetry.buffered })
                  : t("telemetry.readingsCount", { count: readings.length })
              }
            />
          </dl>

          <div className="mt-5">
            <TelemetryChart
              readings={readings}
              segments={segments}
              domain={domain}
              now={now}
              minC={shipment.minC}
              maxC={shipment.maxC}
              forecast={forecast}
              waiting={telemetry.flightMode && telemetry.buffered > 0}
            />
          </div>
          <p className="mt-2 text-xs text-fg-subtle">{t("telemetry.note")}</p>

          <details className="mt-4 rounded-xl border border-line">
            <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold text-fg-muted hover:text-fg">
              {t("telemetry.table", { count: Math.min(readings.length, 24) })}
            </summary>
            <div className="overflow-x-auto border-t border-line">
              <table className="w-full min-w-[560px] border-collapse text-xs">
                <thead>
                  <tr className="border-b border-line text-left text-fg-subtle">
                    <th className="px-4 py-2 font-medium">{t("telemetry.col.time")}</th>
                    <th className="px-4 py-2 font-medium">{t("telemetry.temperature")}</th>
                    <th className="px-4 py-2 font-medium">{t("telemetry.ambient")}</th>
                    <th className="px-4 py-2 font-medium">{t("telemetry.light")}</th>
                    <th className="px-4 py-2 font-medium">{t("telemetry.shock")}</th>
                    <th className="px-4 py-2 font-medium">{t("telemetry.battery")}</th>
                  </tr>
                </thead>
                <tbody className="font-mono text-fg-muted">
                  {readings
                    .slice(-24)
                    .reverse()
                    .map((reading) => (
                      <tr key={reading.seq} className="border-b border-line last:border-0">
                        <td className="whitespace-nowrap px-4 py-1.5">
                          {formatLocal(reading.recordedAt, lang)}
                        </td>
                        <td
                          className={`px-4 py-1.5 ${
                            reading.temperatureC > shipment.maxC ||
                            reading.temperatureC < shipment.minC
                              ? "font-semibold text-bad-text"
                              : "text-fg"
                          }`}
                        >
                          {temp(reading.temperatureC)}
                        </td>
                        <td className="px-4 py-1.5">
                          {reading.ambientC === undefined ? "–" : temp(reading.ambientC)}
                        </td>
                        <td className="px-4 py-1.5">{reading.lightLux ?? "–"} lx</td>
                        <td className="px-4 py-1.5">
                          {reading.shockG === undefined
                            ? "–"
                            : formatNumber(reading.shockG, lang, 2)}{" "}
                          g
                        </td>
                        <td className="px-4 py-1.5">{reading.batteryPct ?? "–"} %</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          </details>

          {message && (
            <details className="mt-2 rounded-xl border border-line">
              <summary className="cursor-pointer px-4 py-2.5 text-xs font-semibold text-fg-muted hover:text-fg">
                {t("telemetry.payload", { count: message.readings.length })}
              </summary>
              <div className="border-t border-line p-3">
                <JsonBlock
                  label="POST /api/v1/telemetry"
                  value={{
                    ...message,
                    readings:
                      message.readings.length > 3
                        ? [...message.readings.slice(0, 3), `… +${message.readings.length - 3}`]
                        : message.readings,
                  }}
                />
              </div>
            </details>
          )}
        </>
      )}
    </Card>
  );
}
