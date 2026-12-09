/**
 * Sendungsverfolgung für Empfänger und Versender: die Sicht, die allein mit der Buchungsnummer
 * abrufbar ist. Sie enthält nur, was zum Verfolgen nötig ist (Status, Weg, Termine, Zustand der
 * Kühlkette) und bewusst weder Patient, Studie, Kit-Nummern, Organisationen, Preise, Logger-ID
 * noch Audit-Einträge.
 */
import { getNode } from "@/data/network";

import {
  type MilestoneKind,
  milestones,
  type Phase,
  stepPath,
  type StepState,
  stepState,
  whereabouts,
} from "./progress";
import { planOf } from "./routing";
import { type Telemetry, telemetryAt } from "./telemetry";
import { MIN } from "./time";
import type {
  Iso,
  NetworkNode,
  RoutePlan,
  Shipment,
  ShipmentStatus,
  Stage,
  StepKind,
} from "./types";

export const BOOKING_NUMBER = /^TP-\d{4}-\d{5}$/;

/** Höchstzahl der Stützpunkte je Abschnitt; vermessene Straßenrouten werden ausgedünnt. */
export const MAX_PATH_POINTS = 64;

/**
 * Buchungsnummer in Normalform. Toleriert Kleinschreibung, Leerzeichen und fehlende
 * Bindestriche („tp 2026 00003“); alles andere ist keine Buchungsnummer.
 */
export function normalizeBookingNumber(input: string): string | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const match = /^TP(\d{4})(\d{5})$/.exec(compact);
  return match ? `TP-${match[1]}-${match[2]}` : null;
}

export interface TrackingPlace {
  /** IATA-Code eines Flughafens, sonst der Ort */
  code: string;
  city: string;
  country: string;
  lat: number;
  lng: number;
  timeZone: string;
}

export interface TrackingStep {
  kind: StepKind;
  stage: Stage;
  from: string;
  to: string;
  flightNo?: string;
  /** Straßenabschnitt über 150 km (Zubringer statt Kurierfahrt) */
  longHaul: boolean;
  start: Iso | null;
  end: Iso | null;
  state: StepState;
  /** Anschluss verpasst oder dahinter ohne Termin */
  lost: boolean;
  /** Linienzug für die Karte, nur bei Straße und Flug */
  path?: [number, number][];
}

export interface TrackingMilestone {
  kind: MilestoneKind;
  state: "done" | "next" | "pending" | "open";
  planned: Iso;
  at: Iso | null;
  delayMin: number;
  place?: string;
  /** Zeitzone des Orts, für die Anzeige in Ortszeit */
  timeZone?: string;
  flightNo?: string;
}

export type TemperatureState = "pending" | "ok" | "warning" | "excursion";

export interface TrackingView {
  bookingNumber: string;
  status: ShipmentStatus;
  /** Zeitpunkt, für den die Sicht gilt */
  asOf: Iso;
  origin: TrackingPlace;
  destination: TrackingPlace;
  pickupAt: Iso;
  plannedEta: Iso;
  /** Prognose; null, solange ein Anschluss offen ist */
  eta: Iso | null;
  deliveredAt: Iso | null;
  /** Verspätung gegenüber der Zusage bei Buchung in Minuten; null ohne Prognose */
  delayMin: number | null;
  position: {
    phase: Phase;
    lat: number;
    lng: number;
    /** Standort, solange die Sendung nicht unterwegs ist */
    place?: string;
    /** Laufender Schritt, −1 außerhalb eines Schritts */
    stepIndex: number;
  };
  steps: TrackingStep[];
  milestones: TrackingMilestone[];
  temperature: {
    minC: number;
    maxC: number;
    state: TemperatureState;
    lastC: number | null;
    lastAt: Iso | null;
    /** Logger sendet im Flug nicht; Werte folgen nach der Landung */
    flightMode: boolean;
    /** Logger ohne Funk: Auswertung erst nach der Zustellung */
    offline: boolean;
  };
}

const ms = (value: Iso) => new Date(value).getTime();
const coordinate = (value: number) => Math.round(value * 1e4) / 1e4;
const code = (node: NetworkNode) => node.iata ?? node.city;

function place(node: NetworkNode): TrackingPlace {
  return {
    code: code(node),
    city: node.city,
    country: node.country,
    lat: coordinate(node.lat),
    lng: coordinate(node.lng),
    timeZone: node.tz,
  };
}

/** Gleichmäßig ausgedünnter Linienzug; Anfang und Ende bleiben erhalten. */
function thin(path: readonly [number, number][]): [number, number][] {
  const step = Math.max(1, Math.ceil((path.length - 1) / (MAX_PATH_POINTS - 1)));
  const result: [number, number][] = [];
  for (let index = 0; index < path.length - 1; index += step) {
    const point = path[index]!;
    result.push([coordinate(point[0]), coordinate(point[1])]);
  }
  const last = path[path.length - 1];
  if (last) result.push([coordinate(last[0]), coordinate(last[1])]);
  return result;
}

/** Sicht der Sendungsverfolgung zur Zeit `now`. */
export function trackingView(
  shipment: Shipment,
  plan: RoutePlan,
  telemetry: Telemetry,
  now: number,
): TrackingView {
  const where = whereabouts(plan, now);
  const plannedEta = shipment.route?.originalEta ?? plan.plannedEta;
  const arrival = shipment.deliveredAt ?? plan.eta;
  const last = telemetry.readings[telemetry.readings.length - 1];
  const outOfRange = telemetry.readings.some(
    (reading) => reading.temperatureC > shipment.maxC || reading.temperatureC < shipment.minC,
  );
  const predicting = (shipment.alerts ?? []).some(
    (alert) => alert.type === "predictive_temp" && alert.endedAt === undefined,
  );

  return {
    bookingNumber: shipment.id,
    status: shipment.status,
    asOf: new Date(now).toISOString(),
    origin: place(getNode(plan.steps[0]!.fromNodeId)),
    destination: place(getNode(plan.steps[plan.steps.length - 1]!.toNodeId)),
    pickupAt: plan.pickupAt,
    plannedEta,
    eta: plan.eta,
    deliveredAt: shipment.deliveredAt ?? null,
    delayMin: arrival ? Math.max(0, Math.round((ms(arrival) - ms(plannedEta)) / MIN)) : null,
    position: {
      phase: where.phase,
      lat: coordinate(where.lat),
      lng: coordinate(where.lng),
      place: where.nodeId ? code(getNode(where.nodeId)) : undefined,
      stepIndex: where.stepIndex,
    },
    steps: plan.steps.map((step) => ({
      kind: step.kind,
      stage: step.stage,
      from: code(getNode(step.fromNodeId)),
      to: code(getNode(step.toNodeId)),
      flightNo: step.flightNo,
      longHaul: (step.distanceKm ?? 0) > 150,
      start: step.start,
      end: step.end,
      state: stepState(step, now),
      lost: step.status === "missed" || step.status === "unreachable",
      path: step.kind === "road" || step.kind === "flight" ? thin(stepPath(step)) : undefined,
    })),
    milestones: milestones(shipment, plan, now).map((item) => {
      const node = item.nodeId ? getNode(item.nodeId) : undefined;
      return {
        kind: item.kind,
        state: item.state,
        planned: item.planned,
        at: item.at,
        delayMin: item.delayMin,
        place: node ? code(node) : undefined,
        timeZone: node?.tz,
        flightNo: item.flightNo,
      };
    }),
    temperature: {
      minC: shipment.minC,
      maxC: shipment.maxC,
      state: !last ? "pending" : outOfRange ? "excursion" : predicting ? "warning" : "ok",
      lastC: last ? last.temperatureC : null,
      lastAt: last ? last.recordedAt : null,
      flightMode: telemetry.flightMode,
      offline: telemetry.offline,
    },
  };
}

/** Höchstzahl der Sendungen, die die Leitstelle je Meldung veröffentlicht. */
export const MAX_PUBLISHED_VIEWS = 100;

/** Sichten aller Sendungen zur Zeit `now`, neueste zuerst; Grundlage der Veröffentlichung. */
export function trackingViews(shipments: readonly Shipment[], now: number): TrackingView[] {
  const views: TrackingView[] = [];
  const newestFirst = [...shipments].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const shipment of newestFirst.slice(0, MAX_PUBLISHED_VIEWS)) {
    const plan = planOf(shipment);
    if (plan) views.push(trackingView(shipment, plan, telemetryAt(shipment, plan, now), now));
  }
  return views;
}
