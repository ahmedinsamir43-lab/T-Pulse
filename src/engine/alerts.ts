/**
 * Warn-Engine. Messwertbezogene Warnungen entstehen ausschließlich aus Messungen, die der
 * Logger bereits übertragen hat; Prozesswarnungen aus dem Zeitplan.
 *
 * Prädiktive Warnung: lineare Regression über die Messungen der letzten 45 Minuten. Entfernt
 * sich die Temperatur so vom Sollwert, dass sie die Grenze innerhalb des Vorwarnhorizonts
 * und vor der Zustellung (zuzüglich Reserve) erreicht, wird gewarnt, bevor eine Exkursion
 * eintritt. Die Rückkehr zum Sollwert nach einer Erwärmung ist kein Trend in diesem Sinn,
 * ebenso wenig der kurze Wärmeeintrag bei einer erkannten Box-Öffnung, die eigens gemeldet
 * wird.
 */
import { MIN } from "./time";
import { BATTERY_ALARM_PCT, LIGHT_ALARM_LUX, SHOCK_ALARM_G, type LoggedReading } from "./telemetry";
import type { Alert, Iso, RoutePlan, Shipment } from "./types";

/** Fenster der Trendberechnung */
export const TREND_WINDOW_MIN = 45;
const TREND_MIN_POINTS = 5;
/** Mindeststeigung, damit Messrauschen keine Warnung auslöst (°C/h) */
export const TREND_MIN_SLOPE = 0.3;
/** Vorwarnhorizont: Grenze wird bei gleichbleibendem Trend in dieser Zeit erreicht */
export const TREND_HORIZON_MIN = 180;
/** Reserve hinter der Zustellzeit, weil sich eine Erwärmung meist beschleunigt */
export const TREND_ETA_MARGIN_MIN = 120;
/** So lange nach einer Box-Öffnung wird der Trend nicht bewertet */
const OPENING_SETTLE_MIN = 25;
/** Unterbrechungen bis zu dieser Länge trennen ein Ereignis nicht in zwei */
const MERGE_GAP_MIN = 30;

const ms = (value: Iso) => new Date(value).getTime();
const iso = (time: number) => new Date(time).toISOString();
const round = (value: number, digits = 1) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

export interface Trend {
  /** Steigung in °C je Stunde */
  slopeCPerH: number;
  /** Ausgeglichener Wert am Ende des Fensters */
  fitC: number;
  at: number;
  /** Zeitpunkt, zu dem die Grenze bei gleichbleibendem Trend erreicht wird */
  breachAt: number | null;
  side: "high" | "low" | null;
}

/** Trend der Temperatur bis zur Messung `endIndex`; undefined bei zu wenigen Messungen. */
export function trendOf(
  readings: readonly LoggedReading[],
  minC: number,
  maxC: number,
  endIndex = readings.length - 1,
): Trend | undefined {
  const last = readings[endIndex];
  if (!last) return undefined;
  const end = ms(last.recordedAt);
  const window: { x: number; y: number }[] = [];
  for (let index = endIndex; index >= 0; index -= 1) {
    const reading = readings[index]!;
    const x = (ms(reading.recordedAt) - end) / (60 * MIN);
    if (x < -TREND_WINDOW_MIN / 60) break;
    window.push({ x, y: reading.temperatureC });
  }
  if (window.length < TREND_MIN_POINTS) return undefined;
  const n = window.length;
  const meanX = window.reduce((sum, point) => sum + point.x, 0) / n;
  const meanY = window.reduce((sum, point) => sum + point.y, 0) / n;
  let sxx = 0;
  let sxy = 0;
  for (const point of window) {
    sxx += (point.x - meanX) ** 2;
    sxy += (point.x - meanX) * (point.y - meanY);
  }
  if (sxx === 0) return undefined;
  const slope = sxy / sxx;
  const fit = meanY - slope * meanX;
  let breachAt: number | null = null;
  let side: Trend["side"] = null;
  const mid = (minC + maxC) / 2;
  if (slope >= TREND_MIN_SLOPE && fit > mid && fit < maxC) {
    breachAt = end + ((maxC - fit) / slope) * 60 * MIN;
    side = "high";
  } else if (slope <= -TREND_MIN_SLOPE && fit < mid && fit > minC) {
    breachAt = end + ((minC - fit) / slope) * 60 * MIN;
    side = "low";
  }
  return { slopeCPerH: slope, fitC: fit, at: end, breachAt, side };
}

interface Episode {
  first: number;
  last: number;
}

/** Fasst Treffer zu Ereignissen zusammen; kurze Unterbrechungen trennen nicht. */
function episodes(readings: readonly LoggedReading[], hit: (index: number) => boolean): Episode[] {
  const result: Episode[] = [];
  let current: Episode | undefined;
  readings.forEach((reading, index) => {
    if (!hit(index)) return;
    const previous = current && readings[current.last];
    if (
      current &&
      previous &&
      ms(reading.recordedAt) - ms(previous.recordedAt) <= MERGE_GAP_MIN * MIN
    ) {
      current.last = index;
    } else {
      current = { first: index, last: index };
      result.push(current);
    }
  });
  return result;
}

/** Warnungen aus den bis `now` übertragenen Messungen. */
export function telemetryAlerts(
  shipment: Shipment,
  plan: RoutePlan,
  readings: readonly LoggedReading[],
): Alert[] {
  const alerts: Alert[] = [];
  const { minC, maxC } = shipment;
  const eta = plan.eta === null ? Number.POSITIVE_INFINITY : ms(plan.eta);
  const out = (index: number) => {
    const value = readings[index]!.temperatureC;
    return value > maxC || value < minC;
  };
  /** Ende eines Ereignisses: erste Messung danach, die wieder unauffällig ist */
  const endOf = (episode: Episode, hit: (index: number) => boolean): Iso | undefined => {
    const lastAt = ms(readings[episode.last]!.recordedAt);
    for (let index = episode.last + 1; index < readings.length; index += 1) {
      const reading = readings[index]!;
      if (hit(index)) return undefined;
      if (ms(reading.recordedAt) - lastAt > MERGE_GAP_MIN * MIN) return reading.receivedAt;
    }
    return undefined;
  };

  // Temperaturexkursion
  for (const episode of episodes(readings, out)) {
    const first = readings[episode.first]!;
    const last = readings[episode.last]!;
    const high = first.temperatureC > maxC;
    let peak = first.temperatureC;
    for (let index = episode.first; index <= episode.last; index += 1) {
      const value = readings[index]!.temperatureC;
      if (out(index)) peak = high ? Math.max(peak, value) : Math.min(peak, value);
    }
    alerts.push({
      id: `excursion:${first.seq}`,
      type: "excursion",
      severity: "critical",
      at: first.receivedAt,
      endedAt: endOf(episode, out),
      data: {
        side: high ? "high" : "low",
        limitC: high ? maxC : minC,
        peakC: round(peak),
        startedAt: first.recordedAt,
        durationMin: Math.round((ms(last.recordedAt) - ms(first.recordedAt)) / MIN),
      },
    });
  }

  // Box geöffnet (Lichtsensor)
  const lit = (index: number) => (readings[index]!.lightLux ?? 0) > LIGHT_ALARM_LUX;
  const openings = episodes(readings, lit);
  for (const episode of openings) {
    const first = readings[episode.first]!;
    const at = ms(first.recordedAt);
    const station = plan.steps.find(
      (step) =>
        step.kind === "reicing" &&
        step.start !== null &&
        step.end !== null &&
        ms(step.start) <= at &&
        at <= ms(step.end) + 5 * MIN,
    );
    const where = plan.steps.find(
      (step) =>
        step.start !== null && step.end !== null && ms(step.start) <= at && at < ms(step.end),
    );
    alerts.push({
      id: `box:${first.seq}`,
      type: "box_opened",
      severity: station ? "info" : "warning",
      at: first.receivedAt,
      endedAt: endOf(episode, lit) ?? readings[episode.last + 1]?.receivedAt,
      data: {
        planned: station ? 1 : 0,
        nodeId: station?.fromNodeId ?? where?.fromNodeId ?? null,
        lux: Math.max(
          ...readings.slice(episode.first, episode.last + 1).map((item) => item.lightLux ?? 0),
        ),
        startedAt: first.recordedAt,
      },
    });
  }

  // Prädiktive Warnung, nur auf zeitnah übertragenen Messungen: Nachgelieferte Werte aus
  // dem Flug beschreiben eine Lage, die beim Eintreffen bereits entschieden ist.
  const settling = (index: number) => {
    const at = ms(readings[index]!.recordedAt);
    return openings.some(
      (episode) =>
        at >= ms(readings[episode.first]!.recordedAt) &&
        at <= ms(readings[episode.last]!.recordedAt) + OPENING_SETTLE_MIN * MIN,
    );
  };
  const trends = readings.map((reading, index) => {
    const delay = ms(reading.receivedAt) - ms(reading.recordedAt);
    if (delay > 20 * MIN || out(index) || settling(index)) return undefined;
    const trend = trendOf(readings, minC, maxC, index);
    if (!trend || trend.breachAt === null) return undefined;
    const withinHorizon = trend.breachAt - trend.at <= TREND_HORIZON_MIN * MIN;
    return withinHorizon && trend.breachAt < eta + TREND_ETA_MARGIN_MIN * MIN ? trend : undefined;
  });
  for (const side of ["high", "low"] as const) {
    const drifting = (index: number) => trends[index]?.side === side;
    for (const episode of episodes(readings, drifting)) {
      // Eine Messung allein ist noch kein Trend
      if (episode.last === episode.first) continue;
      const first = readings[episode.first]!;
      const confirmed = readings[episode.first + 1]!;
      const trend = trends[episode.last]!;
      const next = readings[episode.last + 1];
      alerts.push({
        id: `predictive:${first.seq}`,
        type: "predictive_temp",
        severity: "warning",
        at: confirmed.receivedAt,
        // Mit Beginn einer Exkursion geht die Vorwarnung in diese über
        endedAt: next && out(episode.last + 1) ? next.receivedAt : endOf(episode, drifting),
        data: {
          side,
          limitC: side === "high" ? maxC : minC,
          slopeCPerH: round(trend.slopeCPerH, 2),
          currentC: round(trend.fitC),
          breachAt: iso(trend.breachAt!),
          leadMin: Math.round((trend.breachAt! - trend.at) / MIN),
        },
      });
    }
  }

  // Erschütterung
  readings.forEach((reading) => {
    if ((reading.shockG ?? 0) < SHOCK_ALARM_G) return;
    alerts.push({
      id: `shock:${reading.seq}`,
      type: "shock",
      severity: "warning",
      at: reading.receivedAt,
      endedAt: reading.receivedAt,
      data: { g: round(reading.shockG ?? 0), startedAt: reading.recordedAt },
    });
  });

  const low = readings.find((reading) => (reading.batteryPct ?? 100) < BATTERY_ALARM_PCT);
  if (low) {
    alerts.push({
      id: "battery",
      type: "battery",
      severity: "warning",
      at: low.receivedAt,
      data: { batteryPct: low.batteryPct ?? 0 },
    });
  }
  return alerts.sort((a, b) => a.at.localeCompare(b.at));
}

/** Prozesswarnungen aus dem Zeitplan; `at` setzt der Aufrufer beim ersten Auftreten. */
export function planAlerts(plan: RoutePlan, now: number): Alert[] {
  const at = iso(now);
  const alerts: Alert[] = [];
  for (const issue of plan.issues) {
    if (issue.type === "missed_connection" || issue.type === "flight_cancelled") {
      alerts.push({
        id: `plan:missed:${issue.stepId}`,
        type: "missed_connection",
        severity: "critical",
        at,
        data: {
          stepId: issue.stepId,
          cancelled: issue.type === "flight_cancelled" ? 1 : 0,
          shortByMin: issue.type === "missed_connection" ? issue.shortByMin : null,
        },
      });
    } else {
      const breach = issue.type === "hold_exceeded";
      alerts.push({
        id: `plan:hold:${breach ? "breach" : "at_risk"}`,
        type: "hold_time",
        severity: breach ? "critical" : "warning",
        at,
        data: { marginMin: issue.marginMin, bufferMin: plan.safetyBufferMin, eta: plan.eta },
      });
    }
  }
  return alerts;
}

export const isOpen = (alert: Alert) => alert.endedAt === undefined;
export const needsAck = (alert: Alert) => alert.severity !== "info" && alert.ackAt === undefined;
