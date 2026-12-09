/**
 * GDP Temperature Excursion & Delivery Report: Auswertung einer Sendung aus Zeitplan,
 * übertragenen Messungen, Warnungen und Entscheidungen. Reine Funktion; dieselben Eingaben
 * ergeben denselben Bericht und dieselbe Prüfsumme.
 */
import { getLoggerType } from "@/data/equipment";

import { needsAck } from "./alerts";
import { can } from "./rbac";
import { sha256Hex } from "./sha256";
import type { LoggedReading } from "./telemetry";
import type {
  Alert,
  Disposition,
  DispositionDecision,
  Iso,
  Role,
  RoutePlan,
  Shipment,
  ShipmentStatus,
} from "./types";

const MIN = 60_000;
const ms = (iso: Iso) => new Date(iso).getTime();
const round = (value: number, digits = 2) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Aktivierungsenergie geteilt durch die Gaskonstante (83,144 kJ/mol), in Kelvin. */
const MKT_DELTA_H_OVER_R = 10_000;

/** Die Sendung ist beim Empfänger angekommen (zugestellt, freigegeben oder gesperrt). */
export const hasArrived = (status: ShipmentStatus) =>
  status === "delivered" || status === "released" || status === "quarantined";

export interface Excursion {
  from: Iso;
  /** Erste Messung wieder im Bereich; bei laufender Exkursion die letzte Messung */
  to: Iso;
  durationMin: number;
  side: "high" | "low";
  limitC: number;
  peakC: number;
  ongoing: boolean;
}

export interface TemperatureStats {
  readings: number;
  intervalMin: number;
  firstAt: Iso;
  lastAt: Iso;
  minC: number;
  maxC: number;
  meanC: number;
  /** Mittlere kinetische Temperatur (Haynes) */
  mktC: number;
  inRangePct: number;
  aboveMin: number;
  belowMin: number;
}

export type Assessment = "pending" | "compliant" | "deviation" | "excursion";
export type Recommendation = "pending" | "release" | "review" | "quarantine";

export interface GdpReport {
  /** Abschlussbericht nach der Zustellung, sonst Zwischenstand */
  kind: "final" | "interim";
  shipmentId: string;
  status: ShipmentStatus;
  planVersion: number;
  timing: {
    pickupPlanned: Iso;
    pickupActual: Iso | null;
    deliveryPlanned: Iso;
    deliveryActual: Iso | null;
    transitMin: number | null;
    delayMin: number | null;
  };
  hold: {
    qualifiedMin: number;
    /** Längster Abschnitt zwischen zwei Konditionierungen */
    usedMin: number;
    marginMin: number;
    reicings: number;
  };
  temperature: TemperatureStats | null;
  excursions: Excursion[];
  excursionTotalMin: number;
  /** Warnungen ohne reine Hinweise */
  alerts: Alert[];
  unacknowledged: number;
  assessment: Assessment;
  recommendation: Recommendation;
  dispositions: Disposition[];
  /** SHA-256 über den Inhalt des Berichts */
  checksum: string;
}

/** Mittlere kinetische Temperatur einer Messreihe in °C. */
export function meanKineticTemperature(valuesC: readonly number[]): number {
  if (valuesC.length === 0) return Number.NaN;
  const sum = valuesC.reduce(
    (total, value) => total + Math.exp(-MKT_DELTA_H_OVER_R / (value + 273.15)),
    0,
  );
  return MKT_DELTA_H_OVER_R / -Math.log(sum / valuesC.length) - 273.15;
}

/** Zusammenhängende Messungen außerhalb des Sollbereichs. */
export function findExcursions(
  readings: readonly Pick<LoggedReading, "recordedAt" | "temperatureC">[],
  minC: number,
  maxC: number,
): Excursion[] {
  const result: Excursion[] = [];
  let index = 0;
  while (index < readings.length) {
    const first = readings[index]!;
    const side = first.temperatureC > maxC ? "high" : first.temperatureC < minC ? "low" : null;
    if (!side) {
      index += 1;
      continue;
    }
    const out = (value: number) => (side === "high" ? value > maxC : value < minC);
    let peak = first.temperatureC;
    let end = index;
    while (end + 1 < readings.length && out(readings[end + 1]!.temperatureC)) {
      end += 1;
      const value = readings[end]!.temperatureC;
      peak = side === "high" ? Math.max(peak, value) : Math.min(peak, value);
    }
    const next = readings[end + 1];
    const to = next ?? readings[end]!;
    result.push({
      from: first.recordedAt,
      to: to.recordedAt,
      durationMin: Math.round((ms(to.recordedAt) - ms(first.recordedAt)) / MIN),
      side,
      limitC: side === "high" ? maxC : minC,
      peakC: round(peak, 1),
      ongoing: next === undefined,
    });
    index = end + 1;
  }
  return result;
}

function temperatureStats(
  shipment: Shipment,
  readings: readonly LoggedReading[],
): TemperatureStats | null {
  const first = readings[0];
  const last = readings[readings.length - 1];
  if (!first || !last) return null;
  const intervalMin = getLoggerType(shipment.loggerTypeId).measureIntervalMin;
  const values = readings.map((reading) => reading.temperatureC);
  const above = values.filter((value) => value > shipment.maxC).length;
  const below = values.filter((value) => value < shipment.minC).length;
  return {
    readings: values.length,
    intervalMin,
    firstAt: first.recordedAt,
    lastAt: last.recordedAt,
    minC: round(Math.min(...values), 1),
    maxC: round(Math.max(...values), 1),
    meanC: round(values.reduce((total, value) => total + value, 0) / values.length, 1),
    mktC: round(meanKineticTemperature(values), 1),
    inRangePct: round(((values.length - above - below) / values.length) * 100, 1),
    aboveMin: above * intervalMin,
    belowMin: below * intervalMin,
  };
}

/**
 * Bericht zum Stand `readings` (die bis dahin übertragenen Messungen). Nach der Zustellung
 * ist der Logger vollständig ausgelesen; der Bericht ist dann abschließend.
 */
export function buildGdpReport(
  shipment: Shipment,
  plan: RoutePlan,
  readings: readonly LoggedReading[],
): GdpReport {
  const arrived = hasArrived(shipment.status);
  const deliveryPlanned = shipment.route?.originalEta ?? plan.plannedEta;
  const deliveryActual = arrived ? (shipment.deliveredAt ?? plan.eta) : null;
  const pickupActual = shipment.pickedUpAt ?? null;
  const longest = plan.holdSegments.reduce(
    (worst, segment) => (segment.usedMin > worst.usedMin ? segment : worst),
    plan.holdSegments[0] ?? { usedMin: 0, marginMin: shipment.holdTimeH * 60 },
  );
  const temperature = temperatureStats(shipment, readings);
  const excursions = findExcursions(readings, shipment.minC, shipment.maxC);
  const alerts = (shipment.alerts ?? []).filter((alert) => alert.severity !== "info");
  const unacknowledged = alerts.filter(needsAck).length;

  let assessment: Assessment = "pending";
  let recommendation: Recommendation = "pending";
  if (arrived) {
    assessment =
      excursions.length > 0 ? "excursion" : alerts.length > 0 ? "deviation" : "compliant";
    recommendation =
      excursions.length > 0 ? "quarantine" : unacknowledged > 0 ? "review" : "release";
  }

  const body = {
    kind: arrived ? ("final" as const) : ("interim" as const),
    shipmentId: shipment.id,
    status: shipment.status,
    planVersion: shipment.route?.version ?? 1,
    timing: {
      pickupPlanned: plan.pickupAt,
      pickupActual,
      deliveryPlanned,
      deliveryActual,
      transitMin:
        pickupActual && deliveryActual
          ? Math.round((ms(deliveryActual) - ms(pickupActual)) / MIN)
          : null,
      delayMin: deliveryActual
        ? Math.round((ms(deliveryActual) - ms(deliveryPlanned)) / MIN)
        : null,
    },
    hold: {
      qualifiedMin: shipment.holdTimeH * 60,
      usedMin: Math.round(longest.usedMin),
      marginMin: Math.round(longest.marginMin),
      reicings: plan.steps.filter((step) => step.kind === "reicing").length,
    },
    temperature,
    excursions,
    excursionTotalMin: excursions.reduce((total, item) => total + item.durationMin, 0),
    alerts,
    unacknowledged,
    assessment,
    recommendation,
    dispositions: shipment.dispositions ?? [],
  };
  return { ...body, checksum: sha256Hex(JSON.stringify(body)) };
}

/**
 * Entscheidungen, die eine Rolle für die Sendung treffen darf. Die Qualitätssicherung des
 * Sponsors gibt frei oder sperrt; die Leitstelle kann nur vorsorglich sperren. Eine Freigabe
 * ist endgültig, eine Sperre kann der Sponsor nach Prüfung aufheben.
 */
export function dispositionOptions(role: Role, status: ShipmentStatus): DispositionDecision[] {
  const options: DispositionDecision[] = [];
  if (status !== "delivered" && status !== "quarantined") return options;
  if (can(role, "disposition.release")) options.push("released");
  if (status === "delivered" && can(role, "disposition.quarantine")) options.push("quarantined");
  return options;
}
