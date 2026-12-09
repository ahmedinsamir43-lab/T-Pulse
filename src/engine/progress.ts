/**
 * Fortschritt einer Sendung zur Simulationszeit: aktueller Schritt, Aufenthaltsort und
 * Meilensteine. Alles ist aus Zeitplan und Zeit abgeleitet; gespeichert wird nichts.
 */
import { HQ_ROUTES } from "@/data/hqRoutes";
import { getNode } from "@/data/network";

import { greatCircle } from "./geo";
import { MIN } from "./time";
import type { Iso, PlanStep, RoutePlan, Shipment } from "./types";

const ms = (value: Iso) => new Date(value).getTime();

export type StepState = "done" | "active" | "pending" | "open";

/** Zustand eines Schritts; „open“ heißt ohne Termin hinter einem verpassten Anschluss. */
export function stepState(step: PlanStep, now: number): StepState {
  if (step.start === null || step.end === null) return "open";
  if (ms(step.end) <= now) return "done";
  return ms(step.start) <= now ? "active" : "pending";
}

/**
 * Laufender Schritt. Überlappen zwei Schritte (Re-Icing während der Importabfertigung),
 * gilt der zuerst geführte.
 */
export function activeIndex(plan: RoutePlan, now: number): number {
  return plan.steps.findIndex((step) => stepState(step, now) === "active");
}

export type Phase = "before_pickup" | "moving" | "ground" | "waiting" | "delivered";

export interface Whereabouts {
  phase: Phase;
  /** Laufender Schritt, −1 außerhalb eines Schritts */
  stepIndex: number;
  /** Standort, solange die Sendung nicht unterwegs ist */
  nodeId?: string;
  lat: number;
  lng: number;
}

function along(path: readonly [number, number][], fraction: number): [number, number] {
  const first = path[0]!;
  if (path.length === 1 || fraction <= 0) return first;
  const last = path[path.length - 1]!;
  if (fraction >= 1) return last;
  const lengths: number[] = [];
  let total = 0;
  for (let index = 1; index < path.length; index += 1) {
    const a = path[index - 1]!;
    const b = path[index]!;
    const scale = Math.cos(((a[0] + b[0]) / 2) * (Math.PI / 180));
    const length = Math.hypot(b[0] - a[0], (b[1] - a[1]) * scale);
    lengths.push(length);
    total += length;
  }
  let rest = fraction * total;
  for (let index = 0; index < lengths.length; index += 1) {
    const length = lengths[index]!;
    if (rest <= length || index === lengths.length - 1) {
      const a = path[index]!;
      const b = path[index + 1]!;
      const f = length === 0 ? 0 : rest / length;
      return [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    }
    rest -= length;
  }
  return last;
}

/** Linienzug eines Straßen- oder Flugabschnitts, wie ihn die Karte zeichnet. */
export function stepPath(step: PlanStep): [number, number][] {
  const from = getNode(step.fromNodeId);
  const to = getNode(step.toNodeId);
  if (step.kind === "flight") return greatCircle([from.lat, from.lng], [to.lat, to.lng]);
  const surveyed = HQ_ROUTES.find((route) => route.id === step.roadRouteId)?.path;
  return (
    surveyed ?? [
      [from.lat, from.lng],
      [to.lat, to.lng],
    ]
  );
}

export function whereabouts(plan: RoutePlan, now: number): Whereabouts {
  const origin = getNode(plan.steps[0]!.fromNodeId);
  const at = (nodeId: string, phase: Phase, stepIndex = -1): Whereabouts => {
    const node = getNode(nodeId);
    return { phase, stepIndex, nodeId, lat: node.lat, lng: node.lng };
  };
  if (now < ms(plan.pickupAt)) return at(origin.id, "before_pickup");
  if (plan.eta !== null && now >= ms(plan.eta)) {
    return at(plan.steps[plan.steps.length - 1]!.toNodeId, "delivered");
  }
  const index = activeIndex(plan, now);
  const step = plan.steps[index];
  if (step && step.start !== null && step.end !== null) {
    if (step.kind !== "road" && step.kind !== "flight") return at(step.fromNodeId, "ground", index);
    const fraction = (now - ms(step.start)) / Math.max(1, ms(step.end) - ms(step.start));
    const [lat, lng] = along(stepPath(step), fraction);
    return { phase: "moving", stepIndex: index, lat, lng };
  }
  // Zwischen zwei Schritten: Anschluss verpasst oder Warten auf die Warenannahme
  let nodeId = origin.id;
  for (const item of plan.steps) {
    if (item.end !== null && ms(item.end) <= now) nodeId = item.toNodeId;
  }
  return at(nodeId, "waiting");
}

export type MilestoneKind =
  "booked" | "pickup" | "airport" | "departure" | "hub" | "landed" | "cleared" | "delivered";

export interface Milestone {
  id: string;
  kind: MilestoneKind;
  nodeId?: string;
  flightNo?: string;
  planned: Iso;
  /** Prognose bzw. Ist-Zeit; null, solange der Anschluss offen ist */
  at: Iso | null;
  delayMin: number;
  state: "done" | "next" | "pending" | "open";
}

/** Meilensteine der Kette von der Buchung bis zur Zustellung. */
export function milestones(shipment: Shipment, plan: RoutePlan, now: number): Milestone[] {
  const raw: Omit<Milestone, "state" | "delayMin">[] = [
    { id: "booked", kind: "booked", planned: shipment.createdAt, at: shipment.createdAt },
    {
      id: "pickup",
      kind: "pickup",
      nodeId: plan.steps[0]!.fromNodeId,
      planned: plan.pickupAt,
      at: plan.pickupAt,
    },
  ];
  const flights = plan.steps.filter((step) => step.kind === "flight");
  plan.steps.forEach((step) => {
    if (step.kind === "road" && step.stage === "first_mile") {
      raw.push({
        id: "airport",
        kind: "airport",
        nodeId: step.toNodeId,
        planned: step.plannedEnd,
        at: step.end,
      });
    } else if (step.kind === "flight") {
      const index = flights.indexOf(step);
      if (index === 0) {
        raw.push({
          id: `departure:${step.id}`,
          kind: "departure",
          nodeId: step.fromNodeId,
          flightNo: step.flightNo,
          planned: step.plannedStart,
          at: step.start,
        });
      }
      const isLast = index === flights.length - 1;
      raw.push({
        id: `${isLast ? "landed" : "hub"}:${step.id}`,
        kind: isLast ? "landed" : "hub",
        nodeId: step.toNodeId,
        flightNo: step.flightNo,
        planned: step.plannedEnd,
        at: step.end,
      });
    } else if (step.kind === "import") {
      raw.push({
        id: "cleared",
        kind: "cleared",
        nodeId: step.toNodeId,
        planned: step.plannedEnd,
        at: step.end,
      });
    }
  });
  raw.push({
    id: "delivered",
    kind: "delivered",
    nodeId: plan.steps[plan.steps.length - 1]!.toNodeId,
    planned: plan.plannedEta,
    at: plan.eta,
  });

  let nextFound = false;
  return raw.map((item) => {
    const delayMin =
      item.at === null ? 0 : Math.max(0, Math.round((ms(item.at) - ms(item.planned)) / MIN));
    let state: Milestone["state"];
    if (item.at === null) state = "open";
    else if (ms(item.at) <= now) state = "done";
    else if (!nextFound) {
      state = "next";
      nextFound = true;
    } else state = "pending";
    return { ...item, delayMin, state };
  });
}

/** Nächster Termin nach `now` über alle Zeitpläne: Abholung, Schrittwechsel, Zustellung. */
export function nextEventAfter(plans: readonly RoutePlan[], now: number): number | undefined {
  let next: number | undefined;
  const consider = (value: Iso | null) => {
    if (value === null) return;
    const time = ms(value);
    if (time > now && (next === undefined || time < next)) next = time;
  };
  for (const plan of plans) {
    consider(plan.pickupAt);
    consider(plan.eta);
    for (const step of plan.steps) {
      consider(step.start);
      consider(step.end);
    }
  }
  return next;
}
