import type { Excursion } from "@/engine/report";
import type { LoggedReading } from "@/engine/telemetry";
import type { Lang } from "@/engine/types";
import { formatNumber } from "@/lib/format";

const W = 720;
const H = 262;
const LEFT = 46;
const RIGHT = 14;
const TOP = 14;
const BOTTOM = 46;
const HOUR = 3_600_000;

const ms = (iso: string) => new Date(iso).getTime();

/** Schrittweite der Achse aus der Spanne, sodass vier bis acht Striche entstehen. */
function step(span: number, candidates: readonly number[]): number {
  return candidates.find((value) => span / value <= 8) ?? candidates[candidates.length - 1]!;
}

/**
 * Temperaturverlauf für den Bericht: eine Messreihe gegen den Sollbereich, Exkursionen rot
 * hinterlegt. Statisches SVG ohne Interaktion, damit Bildschirm und Ausdruck übereinstimmen;
 * die Zahlen stehen in den Tabellen darunter.
 */
export function ReportChart({
  readings,
  excursions,
  minC,
  maxC,
  lang,
  labels,
}: {
  readings: readonly LoggedReading[];
  excursions: readonly Excursion[];
  minC: number;
  maxC: number;
  lang: Lang;
  labels: { title: string; upper: string; lower: string; axis: string; excursion: string };
}) {
  const first = readings[0];
  const last = readings[readings.length - 1];
  if (!first || !last) return null;
  const from = ms(first.recordedAt);
  const to = Math.max(ms(last.recordedAt), from + HOUR);
  const values = readings.map((reading) => reading.temperatureC);
  const pad = Math.max(1, (maxC - minC) * 0.35);
  const low = Math.min(minC, ...values) - pad;
  const high = Math.max(maxC, ...values) + pad;

  const x = (time: number) => LEFT + ((time - from) / (to - from)) * (W - LEFT - RIGHT);
  const y = (value: number) => TOP + ((high - value) / (high - low)) * (H - TOP - BOTTOM);
  const temp = (value: number) => `${formatNumber(value, lang, 1).replace("-", "−")} °C`;

  const line = readings
    .map((reading, index) => {
      const px = x(ms(reading.recordedAt)).toFixed(1);
      const py = y(reading.temperatureC).toFixed(1);
      return `${index === 0 ? "M" : "L"}${px} ${py}`;
    })
    .join(" ");

  const yStep = step(high - low, [0.5, 1, 2, 5, 10, 20]);
  const yTicks: number[] = [];
  for (let value = Math.ceil(low / yStep) * yStep; value <= high; value += yStep) {
    // „+ 0“ macht aus −0 eine 0
    yTicks.push(Math.round(value * 10) / 10 + 0);
  }
  const xStep = step((to - from) / HOUR, [1, 2, 3, 6, 12, 24]) * HOUR;
  const xTicks: number[] = [];
  for (let time = Math.ceil(from / xStep) * xStep; time <= to; time += xStep) xTicks.push(time);
  const clock = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  });
  const day = new Intl.DateTimeFormat(lang === "de" ? "de-DE" : "en-GB", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "UTC",
  });

  return (
    <svg
      viewBox={`0 0 ${W} ${H}`}
      role="img"
      aria-label={labels.title}
      className="h-auto w-full"
      style={{ fontFamily: "inherit" }}
    >
      {/* Sollbereich */}
      <rect
        x={LEFT}
        y={y(maxC)}
        width={W - LEFT - RIGHT}
        height={y(minC) - y(maxC)}
        fill="var(--good-soft)"
      />
      {excursions.map((item) => (
        <rect
          key={item.from}
          x={x(ms(item.from))}
          y={TOP}
          width={Math.max(2, x(ms(item.to)) - x(ms(item.from)))}
          height={H - TOP - BOTTOM}
          fill="var(--bad-soft)"
        >
          <title>{`${labels.excursion}: ${temp(item.peakC)}`}</title>
        </rect>
      ))}
      {yTicks.map((value) => (
        <g key={value}>
          <line
            x1={LEFT}
            x2={W - RIGHT}
            y1={y(value)}
            y2={y(value)}
            stroke="var(--line)"
            strokeWidth={1}
          />
          <text
            x={LEFT - 6}
            y={y(value) + 3.5}
            textAnchor="end"
            fontSize={10}
            fill="var(--fg-subtle)"
          >
            {formatNumber(value, lang, yStep < 1 ? 1 : 0).replace("-", "−")}
          </text>
        </g>
      ))}
      {[
        { value: maxC, label: labels.upper, dy: -4 },
        { value: minC, label: labels.lower, dy: 11 },
      ].map((limit) => (
        <g key={limit.label}>
          <line
            x1={LEFT}
            x2={W - RIGHT}
            y1={y(limit.value)}
            y2={y(limit.value)}
            stroke="var(--good)"
            strokeWidth={1}
            strokeDasharray="4 3"
          />
          <text x={LEFT + 6} y={y(limit.value) + limit.dy} fontSize={10} fill="var(--good-text)">
            {limit.label}
          </text>
        </g>
      ))}
      <path d={line} fill="none" stroke="var(--series)" strokeWidth={1.75} strokeLinejoin="round" />
      {/* Messungen außerhalb des Sollbereichs */}
      {readings
        .filter((reading) => reading.temperatureC > maxC || reading.temperatureC < minC)
        .map((reading) => (
          <circle
            key={reading.seq}
            cx={x(ms(reading.recordedAt))}
            cy={y(reading.temperatureC)}
            r={1.8}
            fill="var(--bad)"
          />
        ))}
      <line
        x1={LEFT}
        x2={W - RIGHT}
        y1={H - BOTTOM}
        y2={H - BOTTOM}
        stroke="var(--line-strong)"
        strokeWidth={1}
      />
      {xTicks.map((time, index) => {
        const previous = xTicks[index - 1];
        const newDay =
          previous === undefined || day.format(new Date(previous)) !== day.format(new Date(time));
        return (
          <g key={time}>
            <line
              x1={x(time)}
              x2={x(time)}
              y1={H - BOTTOM}
              y2={H - BOTTOM + 4}
              stroke="var(--line-strong)"
              strokeWidth={1}
            />
            <text
              x={x(time)}
              y={H - BOTTOM + 15}
              textAnchor="middle"
              fontSize={10}
              fill="var(--fg-subtle)"
            >
              {clock.format(new Date(time))}
            </text>
            {newDay && (
              <text
                x={x(time)}
                y={H - BOTTOM + 27}
                textAnchor="middle"
                fontSize={10}
                fill="var(--fg-muted)"
              >
                {day.format(new Date(time))}
              </text>
            )}
          </g>
        );
      })}
      <text x={W - RIGHT} y={H - 4} textAnchor="end" fontSize={10} fill="var(--fg-subtle)">
        {labels.axis}
      </text>
      <text x={4} y={TOP + 4} fontSize={10} fill="var(--fg-subtle)">
        °C
      </text>
    </svg>
  );
}
