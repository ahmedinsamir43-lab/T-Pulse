"use client";

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";

import { LIGHT_ALARM_LUX, SHOCK_ALARM_G, type LoggedReading } from "@/engine/telemetry";
import { useT } from "@/i18n/useT";
import { formatNumber } from "@/lib/format";

export interface ChartSegment {
  id: string;
  from: number;
  to: number;
  /** Kurzbezeichnung im Band, z. B. „TPX401“ */
  short: string;
  title: string;
}

export interface ChartForecast {
  from: number;
  fromC: number;
  to: number;
  toC: number;
}

interface Props {
  readings: LoggedReading[];
  segments: ChartSegment[];
  /** Zeitachse von der Abholung bis zur Zustellung bzw. zur aktuellen Zeit */
  domain: [number, number];
  now: number;
  minC: number;
  maxC: number;
  forecast?: ChartForecast;
  /** Der Logger zeichnet auf, überträgt aber noch nicht (Flugmodus) */
  waiting: boolean;
  timeZone?: string;
}

const LEFT = 48;
const RIGHT = 16;
const BAND_H = 18;
const TEMP_TOP = 40;
const TEMP_H = 200;
const STRIP_GAP = 26;
const STRIP_H = 30;
const AXIS_H = 26;
const HOUR = 3_600_000;

function useWidth(): [React.RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}

function niceStep(span: number, target: number): number {
  const raw = span / target;
  const power = 10 ** Math.floor(Math.log10(raw));
  const unit = raw / power;
  return (unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10) * power;
}

/**
 * Telemetrie einer Sendung: Temperatur mit zulässigem Bereich als Hauptdiagramm, darunter
 * Umgebung, Licht, Erschütterung und Batterie als eigene schmale Diagramme auf derselben
 * Zeitachse (je Messgröße eine eigene Skala, keine Doppelachse).
 */
export function TelemetryChart({
  readings,
  segments,
  domain,
  now,
  minC,
  maxC,
  forecast,
  waiting,
  timeZone = "Europe/Berlin",
}: Props) {
  const { t, lang } = useT();
  const [ref, width] = useWidth();
  const [hover, setHover] = useState<number | null>(null);

  const times = useMemo(
    () => readings.map((reading) => new Date(reading.recordedAt).getTime()),
    [readings],
  );
  const strips = useMemo(() => {
    const pick = (read: (reading: LoggedReading) => number | undefined) =>
      readings.some((reading) => read(reading) !== undefined);
    return [
      pick((r) => r.ambientC) && ("ambient" as const),
      pick((r) => r.lightLux) && ("light" as const),
      pick((r) => r.shockG) && ("shock" as const),
      pick((r) => r.batteryPct) && ("battery" as const),
    ].filter((item) => item !== false);
  }, [readings]);

  const plotW = Math.max(0, width - LEFT - RIGHT);
  const stripsTop = TEMP_TOP + TEMP_H;
  const height = stripsTop + strips.length * (STRIP_GAP + STRIP_H) + AXIS_H;
  const [d0, d1] = domain;
  const x = (time: number) => LEFT + ((time - d0) / Math.max(1, d1 - d0)) * plotW;
  const clampX = (time: number) => Math.min(LEFT + plotW, Math.max(LEFT, x(time)));

  // Temperaturskala: zulässiger Bereich immer sichtbar, Ausreißer erweitern die Skala
  const values = readings.map((reading) => reading.temperatureC);
  const pad = Math.max(1, (maxC - minC) * 0.35);
  const lo = Math.min(minC, ...values) - pad;
  const hi = Math.max(maxC, ...values) + pad;
  const y = (value: number) => TEMP_TOP + TEMP_H - ((value - lo) / (hi - lo)) * TEMP_H;
  const step = niceStep(hi - lo, 5);
  const ticks: number[] = [];
  for (let value = Math.ceil(lo / step) * step; value <= hi; value += step) ticks.push(value);

  const line = readings
    .map(
      (reading, index) =>
        `${index === 0 ? "M" : "L"}${x(times[index]!).toFixed(1)},${y(reading.temperatureC).toFixed(1)}`,
    )
    .join("");
  // Abschnitte außerhalb des Bereichs, jeweils mit den angrenzenden Punkten
  const outPaths: string[] = [];
  let run: number[] = [];
  const flush = () => {
    if (run.length === 0) return;
    const from = Math.max(0, run[0]! - 1);
    const to = Math.min(readings.length - 1, run[run.length - 1]! + 1);
    let path = "";
    for (let index = from; index <= to; index += 1) {
      path += `${index === from ? "M" : "L"}${x(times[index]!).toFixed(1)},${y(readings[index]!.temperatureC).toFixed(1)}`;
    }
    outPaths.push(path);
    run = [];
  };
  readings.forEach((reading, index) => {
    if (reading.temperatureC > maxC || reading.temperatureC < minC) run.push(index);
    else flush();
  });
  flush();

  // Zeitachse
  const spanH = (d1 - d0) / HOUR;
  const hourStep =
    [1, 2, 3, 4, 6, 12, 24].find((option) => spanH / option <= (plotW < 520 ? 4 : 8)) ?? 24;
  const timeTicks: number[] = [];
  for (
    let time = Math.ceil(d0 / (hourStep * HOUR)) * hourStep * HOUR;
    time <= d1;
    time += hourStep * HOUR
  ) {
    timeTicks.push(time);
  }
  const clock = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
  });
  const day = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone,
  });
  const stamp = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  });

  const last = readings[readings.length - 1];
  const lastX = last ? x(times[times.length - 1]!) : LEFT;
  const temp = (value: number) => `${formatNumber(value, lang, 1).replace("-", "−")} °C`;

  const nearest = (time: number): number | null => {
    if (times.length === 0) return null;
    let low = 0;
    let high = times.length - 1;
    while (low < high) {
      const mid = (low + high) >> 1;
      if (times[mid]! < time) low = mid + 1;
      else high = mid;
    }
    if (low > 0 && time - times[low - 1]! < times[low]! - time) return low - 1;
    return low;
  };
  const onMove = (event: PointerEvent<SVGRectElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const time = d0 + ((event.clientX - box.left) / Math.max(1, box.width)) * (d1 - d0);
    setHover(nearest(time));
  };
  const onKey = (event: KeyboardEvent<HTMLDivElement>) => {
    if (readings.length === 0) return;
    if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
      event.preventDefault();
      const delta = event.key === "ArrowLeft" ? -1 : 1;
      setHover((current) =>
        Math.min(readings.length - 1, Math.max(0, (current ?? readings.length - 1) + delta)),
      );
    } else if (event.key === "Escape") setHover(null);
  };

  const hovered = hover !== null ? readings[hover] : undefined;
  const hoverX = hover !== null && hovered ? x(times[hover]!) : 0;
  const hoverSegment = hovered
    ? segments.find((segment) => segment.from <= times[hover!]! && times[hover!]! < segment.to)
    : undefined;

  const stripSpec = {
    ambient: {
      label: t("telemetry.ambient"),
      read: (reading: LoggedReading) => reading.ambientC,
      unit: "°C",
      digits: 1,
      kind: "line" as const,
      alarm: undefined as number | undefined,
      floor: undefined as number | undefined,
      ceiling: undefined as number | undefined,
    },
    light: {
      label: t("telemetry.light"),
      read: (reading: LoggedReading) => reading.lightLux,
      unit: "lx",
      digits: 0,
      kind: "stem" as const,
      alarm: LIGHT_ALARM_LUX,
      floor: 0,
      ceiling: 200,
    },
    shock: {
      label: t("telemetry.shock"),
      read: (reading: LoggedReading) => reading.shockG,
      unit: "g",
      digits: 1,
      kind: "stem" as const,
      alarm: SHOCK_ALARM_G,
      floor: 0,
      ceiling: 8,
    },
    battery: {
      label: t("telemetry.battery"),
      read: (reading: LoggedReading) => reading.batteryPct,
      unit: "%",
      digits: 0,
      kind: "line" as const,
      alarm: undefined,
      floor: 0,
      ceiling: 100,
    },
  };

  const summary = last
    ? t("telemetry.chartSummary", {
        count: readings.length,
        current: temp(last.temperatureC),
        min: temp(Math.min(...values)),
        max: temp(Math.max(...values)),
      })
    : t("telemetry.empty");

  return (
    <div
      ref={ref}
      className="relative w-full select-none outline-none focus-visible:ring-2 focus-visible:ring-accent"
      tabIndex={0}
      role="group"
      aria-label={summary}
      onKeyDown={onKey}
      onBlur={() => setHover(null)}
    >
      {width > 0 && (
        <svg width={width} height={height} role="img" aria-label={summary} className="block">
          {/* Abschnitte der Kette */}
          {segments.map((segment) => {
            const from = clampX(segment.from);
            const to = clampX(segment.to);
            const w = to - from - 2;
            if (w <= 1) return null;
            const active = segment.from <= now && now < segment.to;
            const fits = segment.short.length * 6.2 + 10 <= w;
            return (
              <g key={segment.id}>
                <rect
                  x={from + 1}
                  y={4}
                  width={w}
                  height={BAND_H}
                  rx={4}
                  className={active ? "fill-accent-soft" : "fill-surface-3"}
                />
                {fits && (
                  <text
                    x={from + 1 + w / 2}
                    y={4 + BAND_H / 2 + 3.5}
                    textAnchor="middle"
                    className={`text-[10px] font-medium ${active ? "fill-fg" : "fill-fg-muted"}`}
                  >
                    {segment.short}
                  </text>
                )}
              </g>
            );
          })}

          {/* Zulässiger Bereich */}
          <rect
            x={LEFT}
            y={y(maxC)}
            width={plotW}
            height={y(minC) - y(maxC)}
            className="fill-good-soft"
          />
          {ticks.map((value) => (
            <g key={value}>
              <line
                x1={LEFT}
                x2={LEFT + plotW}
                y1={y(value)}
                y2={y(value)}
                className="stroke-line"
              />
              <text
                x={LEFT - 8}
                y={y(value) + 3.5}
                textAnchor="end"
                className="fill-fg-subtle font-mono text-[10px]"
              >
                {formatNumber(value, lang).replace("-", "−")}
              </text>
            </g>
          ))}
          <text
            x={LEFT - 8}
            y={TEMP_TOP - 8}
            textAnchor="end"
            className="fill-fg-subtle text-[10px]"
          >
            °C
          </text>
          {[
            { value: maxC, label: t("telemetry.upper", { value: temp(maxC) }), dy: -5 },
            { value: minC, label: t("telemetry.lower", { value: temp(minC) }), dy: 12 },
          ].map((limit) => (
            <g key={limit.value}>
              <line
                x1={LEFT}
                x2={LEFT + plotW}
                y1={y(limit.value)}
                y2={y(limit.value)}
                className="stroke-bad"
                strokeOpacity={0.6}
              />
              <text
                x={LEFT + 6}
                y={y(limit.value) + limit.dy}
                className="fill-fg-muted text-[10px]"
              >
                {limit.label}
              </text>
            </g>
          ))}

          {/* Aufgezeichnet, aber noch nicht übertragen */}
          {waiting && last && x(now) - lastX > 4 && (
            <g>
              <rect
                x={lastX}
                y={TEMP_TOP}
                width={clampX(now) - lastX}
                height={TEMP_H}
                className="fill-idle-soft"
              />
              {clampX(now) - lastX > 150 && (
                <text
                  x={(lastX + clampX(now)) / 2}
                  y={TEMP_TOP + 18}
                  textAnchor="middle"
                  className="fill-fg-muted text-[10px]"
                >
                  {t("telemetry.flightGap")}
                </text>
              )}
            </g>
          )}

          {/* Temperatur */}
          <path
            d={line}
            fill="none"
            strokeWidth={2}
            strokeLinejoin="round"
            strokeLinecap="round"
            className="stroke-series"
          />
          {outPaths.map((path, index) => (
            <path
              key={index}
              d={path}
              fill="none"
              strokeWidth={2.5}
              strokeLinejoin="round"
              strokeLinecap="round"
              className="stroke-bad"
            />
          ))}
          {forecast && (
            <g>
              <line
                x1={x(forecast.from)}
                y1={y(forecast.fromC)}
                x2={clampX(forecast.to)}
                y2={y(
                  forecast.fromC +
                    ((forecast.toC - forecast.fromC) *
                      (Math.min(forecast.to, d1) - forecast.from)) /
                      Math.max(1, forecast.to - forecast.from),
                )}
                strokeWidth={2}
                strokeDasharray="5 5"
                strokeLinecap="round"
                className="stroke-warn"
              />
              {forecast.to <= d1 && (
                <circle
                  cx={x(forecast.to)}
                  cy={y(forecast.toC)}
                  r={4}
                  strokeWidth={2}
                  className="fill-warn stroke-surface"
                />
              )}
              <text
                x={Math.min(clampX(forecast.to) + 8, LEFT + plotW - 4)}
                y={y(forecast.toC) + (forecast.toC >= forecast.fromC ? -9 : 16)}
                textAnchor={clampX(forecast.to) > LEFT + plotW - 150 ? "end" : "start"}
                className="fill-fg text-[10px] font-medium"
              >
                {t("telemetry.forecast", { time: clock.format(new Date(forecast.to)) })}
              </text>
            </g>
          )}
          {last && (
            <g>
              <circle
                cx={lastX}
                cy={y(last.temperatureC)}
                r={4.5}
                strokeWidth={2}
                className={`stroke-surface ${
                  last.temperatureC > maxC || last.temperatureC < minC ? "fill-bad" : "fill-series"
                }`}
              />
              {hover === null && (
                <text
                  x={lastX > LEFT + plotW - 70 ? lastX - 10 : lastX + 10}
                  // Neben einer Trendlinie steht der Wert auf der ihr abgewandten Seite
                  y={y(last.temperatureC) + (forecast && forecast.toC >= forecast.fromC ? 18 : -9)}
                  textAnchor={lastX > LEFT + plotW - 70 ? "end" : "start"}
                  className="fill-fg text-[11px] font-semibold"
                >
                  {temp(last.temperatureC)}
                </text>
              )}
            </g>
          )}

          {/* Weitere Messgrößen, je eigene Skala */}
          {strips.map((name, index) => {
            const spec = stripSpec[name];
            const top = stripsTop + index * (STRIP_GAP + STRIP_H) + STRIP_GAP;
            const series = readings.map((reading) => spec.read(reading) ?? 0);
            const min = spec.floor ?? Math.min(...series) - 2;
            const max =
              Math.max(spec.ceiling ?? Number.NEGATIVE_INFINITY, ...series) +
              (spec.ceiling === undefined ? 2 : 0);
            const sy = (value: number) =>
              top + STRIP_H - ((value - min) / Math.max(1e-9, max - min)) * STRIP_H;
            const current = hovered ?? last;
            const value = current ? spec.read(current) : undefined;
            return (
              <g key={name}>
                <text x={LEFT} y={top - 8} className="fill-fg-muted text-[10px] font-medium">
                  {spec.label}
                </text>
                {value !== undefined && (
                  <text
                    x={LEFT + plotW}
                    y={top - 8}
                    textAnchor="end"
                    className="fill-fg font-mono text-[10px]"
                  >
                    {formatNumber(value, lang, spec.digits).replace("-", "−")} {spec.unit}
                  </text>
                )}
                <line
                  x1={LEFT}
                  x2={LEFT + plotW}
                  y1={top + STRIP_H}
                  y2={top + STRIP_H}
                  className="stroke-line"
                />
                <text
                  x={LEFT - 8}
                  y={top + STRIP_H + 3}
                  textAnchor="end"
                  className="fill-fg-subtle font-mono text-[9px]"
                >
                  {formatNumber(min, lang).replace("-", "−")}
                </text>
                <text
                  x={LEFT - 8}
                  y={top + 6}
                  textAnchor="end"
                  className="fill-fg-subtle font-mono text-[9px]"
                >
                  {formatNumber(max, lang).replace("-", "−")}
                </text>
                {spec.alarm !== undefined && (
                  <line
                    x1={LEFT}
                    x2={LEFT + plotW}
                    y1={sy(spec.alarm)}
                    y2={sy(spec.alarm)}
                    className="stroke-warn"
                    strokeOpacity={0.6}
                  />
                )}
                {spec.kind === "line" ? (
                  <path
                    d={series
                      .map(
                        (item, i) =>
                          `${i === 0 ? "M" : "L"}${x(times[i]!).toFixed(1)},${sy(item).toFixed(1)}`,
                      )
                      .join("")}
                    fill="none"
                    strokeWidth={1.5}
                    strokeLinejoin="round"
                    className="stroke-fg-muted"
                  />
                ) : (
                  series.map((item, i) =>
                    item <= 0 ? null : (
                      <line
                        key={i}
                        x1={x(times[i]!)}
                        x2={x(times[i]!)}
                        y1={top + STRIP_H}
                        y2={sy(Math.min(item, max))}
                        strokeWidth={spec.alarm !== undefined && item >= spec.alarm ? 2.5 : 1.5}
                        strokeLinecap="round"
                        className={
                          spec.alarm !== undefined && item >= spec.alarm
                            ? "stroke-warn"
                            : "stroke-fg-subtle"
                        }
                      />
                    ),
                  )
                )}
              </g>
            );
          })}

          {/* Zeitachse */}
          {timeTicks.map((time, index) => {
            const previous = timeTicks[index - 1];
            const newDay =
              previous === undefined ||
              day.format(new Date(previous)) !== day.format(new Date(time));
            return (
              <g key={time}>
                <line
                  x1={x(time)}
                  x2={x(time)}
                  y1={height - AXIS_H}
                  y2={height - AXIS_H + 4}
                  className="stroke-line-strong"
                />
                <text
                  x={x(time)}
                  y={height - AXIS_H + 15}
                  textAnchor="middle"
                  className="fill-fg-subtle font-mono text-[10px]"
                >
                  {clock.format(new Date(time))}
                </text>
                {newDay && (
                  <text
                    x={x(time)}
                    y={height - 1}
                    textAnchor="middle"
                    className="fill-fg-subtle text-[9px]"
                  >
                    {day.format(new Date(time))}
                  </text>
                )}
              </g>
            );
          })}

          {/* Aktuelle Zeit */}
          {now >= d0 && now <= d1 && (
            <g>
              <line
                x1={x(now)}
                x2={x(now)}
                y1={TEMP_TOP - 6}
                y2={height - AXIS_H}
                className="stroke-fg-subtle"
              />
              <text
                x={x(now) > LEFT + plotW - 40 ? x(now) - 5 : x(now) + 5}
                y={TEMP_TOP - 8}
                textAnchor={x(now) > LEFT + plotW - 40 ? "end" : "start"}
                className="fill-fg-muted text-[10px] font-medium"
              >
                {t("telemetry.now")}
              </text>
            </g>
          )}

          {/* Fadenkreuz */}
          {hovered && (
            <g pointerEvents="none">
              <line
                x1={hoverX}
                x2={hoverX}
                y1={TEMP_TOP}
                y2={height - AXIS_H}
                className="stroke-fg"
                strokeOpacity={0.55}
              />
              <circle
                cx={hoverX}
                cy={y(hovered.temperatureC)}
                r={4.5}
                strokeWidth={2}
                className={`stroke-surface ${
                  hovered.temperatureC > maxC || hovered.temperatureC < minC
                    ? "fill-bad"
                    : "fill-series"
                }`}
              />
            </g>
          )}
          <rect
            x={LEFT}
            y={0}
            width={plotW}
            height={height - AXIS_H}
            fill="transparent"
            onPointerMove={onMove}
            onPointerDown={onMove}
            onPointerLeave={() => setHover(null)}
          />
        </svg>
      )}

      {hovered && (
        <div
          role="status"
          className="pointer-events-none absolute z-10 w-52 rounded-xl border border-line-strong bg-surface p-3 text-xs shadow-card"
          style={{
            top: TEMP_TOP + 8,
            left: hoverX + 14 + 208 > width ? Math.max(0, hoverX - 14 - 208) : hoverX + 14,
          }}
        >
          <p className="font-mono text-[11px] text-fg-muted">
            {stamp.format(new Date(hovered.recordedAt))}
          </p>
          {hoverSegment && <p className="mt-0.5 text-fg-subtle">{hoverSegment.title}</p>}
          <p className="mt-2 flex items-center justify-between gap-3">
            <span className="flex items-center gap-1.5 text-fg-muted">
              <span className="h-0.5 w-3 rounded bg-series" aria-hidden />
              {t("telemetry.temperature")}
            </span>
            <span className="font-mono text-sm font-semibold text-fg">
              {temp(hovered.temperatureC)}
            </span>
          </p>
          {strips.map((name) => {
            const spec = stripSpec[name];
            const value = spec.read(hovered);
            return value === undefined ? null : (
              <p key={name} className="mt-1 flex items-center justify-between gap-3">
                <span className="text-fg-muted">{spec.label}</span>
                <span className="font-mono font-medium text-fg">
                  {formatNumber(value, lang, spec.digits).replace("-", "−")} {spec.unit}
                </span>
              </p>
            );
          })}
          {hovered.flags?.flightMode && (
            <p className="mt-2 border-t border-line pt-2 text-fg-subtle">
              {t("telemetry.buffered")}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
