/**
 * Multi-Leg-Routing der Kühlkette: First Mile (Straße), Main Leg (Luftfracht einschließlich
 * Export-, Umlade- und Importabfertigung) und Last Mile (Straße).
 *
 * Kern ist ein Vorwärtsdurchlauf über die Transportkette. Flüge sind feste Termine: Eine
 * Verspätung davor wird vom Puffer aufgefangen oder der Anschluss ist verpasst. Die Haltezeit
 * der Verpackung läuft ab Pack-out bei der Abholung und beginnt nach einem Re-Icing neu.
 * Ein Re-Icing am Abflug- oder Umladeflughafen liegt unmittelbar vor dem Abflug, am
 * Zielflughafen läuft es parallel zur Importabfertigung.
 *
 * Herkunft: Vorwärtssimulation eines Zeitplans nach route-optimizer (backend/app/timeplan.py),
 * Distanzschätzung nach tms/geo.py.
 */
import { getPackaging } from "@/data/equipment";
import { FLIGHT_SERVICES, getService, hubNode } from "@/data/flights";
import { HQ_ROUTES, type RoadRoute } from "@/data/hqRoutes";
import { getNode, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";

import { haversineKm, roadKm } from "./geo";
import { sha256Hex } from "./sha256";
import { dailyOccurrences, HOUR, MIN, nextWithinWindow } from "./time";
import type {
  Disruption,
  FlightRef,
  FlightService,
  HoldSegment,
  Iso,
  Itinerary,
  NetworkNode,
  PlanIssue,
  PlanRisk,
  PlanStep,
  Proposal,
  ProposalTag,
  RoutePlan,
  RouteState,
  Shipment,
  Stage,
  StepKind,
} from "./types";

/** Reserve zwischen Abholung und spätester Anlieferung am Flughafen */
export const PICKUP_BUFFER_MIN = 30;
/** Übergabe und Dokumentenprüfung je Straßenabschnitt */
export const HANDOVER_MIN = 10;
/** Zuschlag auf die Fahrzeit ohne Verkehr für vermessene Routen */
export const TRAFFIC_FACTOR = 1.25;
const DEFAULT_TRANSFER_MIN = 150;
const DEFAULT_REICING_MIN = 120;
const MAX_FLIGHTS = 2;
const MAX_PROPOSALS = 4;
/** Vorlauf, den eine Umbuchung auf einen anderen Flug mindestens braucht */
export const REBOOK_LEAD_MIN = 60;

/** Sicherheitspuffer auf die Haltezeit: 10 %, mindestens 4 Stunden. */
export function safetyBufferMin(holdTimeH: number): number {
  return Math.max(240, Math.round(holdTimeH * 60 * 0.1));
}

// ---------------------------------------------------------------------------------------------
// Straße
// ---------------------------------------------------------------------------------------------

export interface RoadLeg {
  distanceKm: number;
  durationMin: number;
  routeId?: string;
  via?: string;
}

/** Vermessene Straßenrouten zwischen zwei Knoten; die erste ist die Standardroute. */
export function roadRoutes(fromNodeId: string, toNodeId: string): RoadRoute[] {
  return HQ_ROUTES.filter(
    (route) => route.fromNodeId === fromNodeId && route.toNodeId === toNodeId,
  );
}

/**
 * Straßenabschnitt. Liegt eine vermessene Route vor, gilt deren Fahrzeit mit Verkehrszuschlag;
 * sonst Luftlinie × Umwegfaktor mit Geschwindigkeit nach Entfernungsklasse.
 */
export function roadLeg(fromNodeId: string, toNodeId: string, routeId?: string): RoadLeg {
  const routes = roadRoutes(fromNodeId, toNodeId);
  const route = routes.find((item) => item.id === routeId) ?? routes[0];
  if (route) {
    return {
      distanceKm: route.distanceKm,
      durationMin: Math.round(route.freeFlowMin * TRAFFIC_FACTOR) + HANDOVER_MIN,
      routeId: route.id,
      via: route.via,
    };
  }
  const from = getNode(fromNodeId);
  const to = getNode(toNodeId);
  const km = roadKm(from.lat, from.lng, to.lat, to.lng);
  const speedKmh = km < 30 ? 35 : km < 150 ? 60 : 75;
  return {
    distanceKm: Math.round(km * 10) / 10,
    durationMin: Math.round((km / speedKmh) * 60) + HANDOVER_MIN,
  };
}

// ---------------------------------------------------------------------------------------------
// Bewertung einer Transportkette
// ---------------------------------------------------------------------------------------------

interface Context {
  shipment: Shipment;
  origin: NetworkNode;
  destination: NetworkNode;
  originAirport: NetworkNode;
  holdMin: number;
  reicable: boolean;
}

function context(shipment: Shipment): Context {
  const study = getStudy(shipment.studyId);
  const origin = orgNode(shipment.originOrgId);
  const destination = orgNode(shipment.destOrgId);
  if (!origin || !destination) throw new Error("Organisation ohne Standort");
  return {
    shipment,
    origin,
    destination,
    originAirport: getNode(study.lane.originAirportId),
    holdMin: shipment.holdTimeH * 60,
    reicable: getPackaging(shipment.packagingId).reicable,
  };
}

export function flightStepId(flight: FlightRef): string {
  return `flight:${flight.serviceId}@${flight.dep}`;
}

interface Effects {
  delayMin: Map<string, number>;
  cancelled: Set<string>;
}

function effects(disruptions: readonly Disruption[]): Effects {
  const delayMin = new Map<string, number>();
  const cancelled = new Set<string>();
  for (const disruption of disruptions) {
    if (disruption.clearedAt || disruption.kind === "tarmac_heat") continue;
    if (disruption.kind === "flight_cancelled") cancelled.add(disruption.stepId);
    else {
      delayMin.set(disruption.stepId, (delayMin.get(disruption.stepId) ?? 0) + disruption.delayMin);
    }
  }
  return { delayMin, cancelled };
}

interface RawStep {
  id: string;
  kind: StepKind;
  stage: Stage;
  fromNodeId: string;
  toNodeId: string;
  start: number | null;
  end: number | null;
  requiredMin: number;
  slackMin: number;
  missed: boolean;
  flightNo?: string;
  distanceKm?: number;
  roadRouteId?: string;
  via?: string;
}

interface Timeline {
  steps: RawStep[];
  issues: PlanIssue[];
  /** Ankunft beim Empfänger */
  arrival: number | null;
  /** Zustellung innerhalb der Warenannahme */
  eta: number | null;
}

/** Vorwärtsdurchlauf über die Kette; nach einem verpassten Anschluss bleiben die Zeiten leer. */
function timeline(ctx: Context, itinerary: Itinerary, pickupAt: number, fx: Effects): Timeline {
  const steps: RawStep[] = [];
  const issues: PlanIssue[] = [];
  let t: number | null = pickupAt;

  const push = (
    step: Omit<RawStep, "start" | "end" | "slackMin" | "missed">,
    durationMin: number,
    fixedEnd?: number,
  ): void => {
    if (t === null) {
      steps.push({ ...step, start: null, end: null, slackMin: 0, missed: false });
      return;
    }
    const start: number = t;
    const earliestEnd = start + durationMin * MIN;
    const end = fixedEnd ?? earliestEnd;
    steps.push({
      ...step,
      start,
      end,
      slackMin: Math.round((end - earliestEnd) / MIN),
      missed: false,
    });
    t = end;
  };

  const blank = (step: Omit<RawStep, "start" | "end" | "slackMin" | "missed">): void => {
    steps.push({ ...step, start: null, end: null, slackMin: 0, missed: false });
  };

  /** Re-Icing an einer Station: Schritt, Dauer einschließlich Störung und frühester Beginn. */
  const reicing = (node: NetworkNode) => {
    if (!itinerary.reicingAt.includes(node.id)) return undefined;
    const id = `reicing:${node.id}`;
    const required = node.handling?.reicingMin ?? DEFAULT_REICING_MIN;
    const from = itinerary.reicingFrom?.[node.id];
    return {
      step: {
        id,
        kind: "reicing" as const,
        stage: "main_leg" as const,
        fromNodeId: node.id,
        toNodeId: node.id,
        requiredMin: required,
      },
      durationMin: required + (fx.delayMin.get(id) ?? 0),
      notBefore: from ? ms(from) : Number.NEGATIVE_INFINITY,
    };
  };

  // First Mile
  const first = roadLeg(ctx.origin.id, ctx.originAirport.id, itinerary.firstMileRouteId);
  const firstId = `road:${first.routeId ?? `${ctx.origin.id}>${ctx.originAirport.id}`}`;
  push(
    {
      id: firstId,
      kind: "road",
      stage: "first_mile",
      fromNodeId: ctx.origin.id,
      toNodeId: ctx.originAirport.id,
      requiredMin: first.durationMin,
      distanceKm: first.distanceKm,
      roadRouteId: first.routeId,
      via: first.via,
    },
    first.durationMin + (fx.delayMin.get(firstId) ?? 0),
  );

  // Main Leg
  const destAirport = getNode(itinerary.destAirportId);
  let at = ctx.originAirport;
  itinerary.flights.forEach((flight, index) => {
    const service = getService(flight.serviceId);
    const isLast = index === itinerary.flights.length - 1;
    const to = isLast ? destAirport : hubNode(service.toIata);
    const flightId = flightStepId(flight);
    const kind: StepKind = index === 0 ? "export" : "transfer";
    const groundId = `${kind}:${at.id}`;
    const required =
      index === 0
        ? (at.handling?.exportMin ?? 120)
        : (at.handling?.transferMin ?? DEFAULT_TRANSFER_MIN);
    const dep = new Date(flight.dep).getTime() + (fx.delayMin.get(flightId) ?? 0) * MIN;
    const cancelled = fx.cancelled.has(flightId);

    const ground = {
      id: groundId,
      kind,
      stage: "main_leg" as const,
      fromNodeId: at.id,
      toNodeId: at.id,
      requiredMin: required,
    };
    const flightStep = {
      id: flightId,
      kind: "flight" as const,
      stage: "main_leg" as const,
      fromNodeId: at.id,
      toNodeId: to.id,
      requiredMin: service.durationMin,
      flightNo: service.flightNo,
      distanceKm: Math.round(haversineKm(at.lat, at.lng, to.lat, to.lng)),
    };
    const needed = required + (fx.delayMin.get(groundId) ?? 0);
    const fresh = reicing(at);
    if (t !== null) {
      const handled: number = t + needed * MIN;
      const ready = fresh ? Math.max(handled, fresh.notBefore) + fresh.durationMin * MIN : handled;
      if (cancelled || ready > dep) {
        // Abfertigung endet ohne Anschluss; alles Weitere ist offen
        push(ground, needed);
        if (fresh) blank(fresh.step);
        steps.push({ ...flightStep, start: null, end: null, slackMin: 0, missed: true });
        issues.push(
          cancelled
            ? { type: "flight_cancelled", stepId: flightId }
            : {
                type: "missed_connection",
                stepId: flightId,
                shortByMin: Math.round((ready - dep) / MIN),
              },
        );
        t = null;
      } else {
        // Frisches Kühlmittel unmittelbar vor dem Abflug
        push(ground, needed, dep - (fresh?.durationMin ?? 0) * MIN);
        if (fresh) push(fresh.step, fresh.durationMin);
        push(flightStep, service.durationMin);
      }
    } else {
      blank(ground);
      if (fresh) blank(fresh.step);
      blank(flightStep);
    }
    at = to;
  });

  // Import und Last Mile. Ein Re-Icing am Zielflughafen läuft unter Zollaufsicht parallel
  // zur Importabfertigung und verlängert sie nur, wenn es später endet als diese.
  const landed: number | null = t;
  const importId = `import:${destAirport.id}`;
  const importMin = destAirport.handling?.importMin ?? 180;
  const importStep = {
    id: importId,
    kind: "import" as const,
    stage: "main_leg" as const,
    fromNodeId: destAirport.id,
    toNodeId: destAirport.id,
    requiredMin: importMin,
  };
  const freshAtDest = reicing(destAirport);
  if (landed === null) {
    if (freshAtDest) blank(freshAtDest.step);
    blank(importStep);
  } else {
    let cleared = landed + (importMin + (fx.delayMin.get(importId) ?? 0)) * MIN;
    if (freshAtDest) {
      const start = Math.max(landed, freshAtDest.notBefore);
      const end = start + freshAtDest.durationMin * MIN;
      steps.push({ ...freshAtDest.step, start, end, slackMin: 0, missed: false });
      cleared = Math.max(cleared, end);
    }
    steps.push({ ...importStep, start: landed, end: cleared, slackMin: 0, missed: false });
    t = cleared;
  }
  const last = roadLeg(destAirport.id, ctx.destination.id);
  const lastId = `road:${destAirport.id}>${ctx.destination.id}`;
  push(
    {
      id: lastId,
      kind: "road",
      stage: "last_mile",
      fromNodeId: destAirport.id,
      toNodeId: ctx.destination.id,
      requiredMin: last.durationMin,
      distanceKm: last.distanceKm,
    },
    last.durationMin + (fx.delayMin.get(lastId) ?? 0),
  );

  const arrival: number | null = t;
  const receiving = ctx.destination.receiving;
  const eta =
    arrival !== null && receiving
      ? nextWithinWindow(ctx.destination.tz, arrival, receiving.open, receiving.close)
      : arrival;
  return { steps, issues, arrival, eta };
}

function holdSegments(ctx: Context, run: Timeline, pickupAt: number): HoldSegment[] {
  if (run.eta === null) return [];
  const segments: HoldSegment[] = [];
  let from = pickupAt;
  const close = (to: number, endsWith: HoldSegment["endsWith"], nodeId?: string) => {
    const expiresAt = from + ctx.holdMin * MIN;
    segments.push({
      from: iso(from),
      to: iso(to),
      expiresAt: iso(expiresAt),
      usedMin: Math.round((to - from) / MIN),
      marginMin: Math.round((expiresAt - to) / MIN),
      endsWith,
      nodeId,
    });
  };
  for (const step of run.steps) {
    if (step.kind !== "reicing" || step.start === null || step.end === null) continue;
    close(step.start, "reicing", step.fromNodeId);
    from = step.end;
  }
  close(run.eta, "delivery");
  return segments;
}

const iso = (time: number) => new Date(time).toISOString();
const ms = (value: string) => new Date(value).getTime();

/**
 * Zeitplan einer Transportkette. Soll-Zeiten stammen aus dem Durchlauf ohne Störungen,
 * die Prognose aus dem Durchlauf mit den gemeldeten Störungen.
 */
export function evaluate(
  shipment: Shipment,
  itinerary: Itinerary,
  pickupAt: string,
  disruptions: readonly Disruption[] = [],
): RoutePlan {
  const plan = tryEvaluate(shipment, itinerary, pickupAt, disruptions);
  if (!plan) throw new Error("Transportkette ohne erreichbaren Anschluss");
  return plan;
}

/** Wie evaluate; liefert undefined, wenn die Kette schon ohne Störungen nicht aufgeht. */
function tryEvaluate(
  shipment: Shipment,
  itinerary: Itinerary,
  pickupAt: string,
  disruptions: readonly Disruption[],
): RoutePlan | undefined {
  const ctx = context(shipment);
  const pickup = ms(pickupAt);
  const planned = timeline(ctx, itinerary, pickup, effects([]));
  const forecast = timeline(ctx, itinerary, pickup, effects(disruptions));
  if (planned.eta === null) return undefined;

  let dead = false;
  const steps: PlanStep[] = forecast.steps.map((step, index) => {
    const plan = planned.steps[index]!;
    const delayMin =
      step.end !== null && plan.end !== null
        ? Math.max(0, Math.round((step.end - plan.end) / MIN))
        : 0;
    const status = step.missed
      ? "missed"
      : dead || step.end === null
        ? "unreachable"
        : delayMin > 0
          ? "delayed"
          : "on_time";
    if (step.missed) dead = true;
    return {
      id: step.id,
      kind: step.kind,
      stage: step.stage,
      fromNodeId: step.fromNodeId,
      toNodeId: step.toNodeId,
      plannedStart: iso(plan.start!),
      plannedEnd: iso(plan.end!),
      start: step.start === null ? null : iso(step.start),
      end: step.end === null ? null : iso(step.end),
      delayMin,
      requiredMin: step.requiredMin,
      slackMin: step.slackMin,
      status,
      flightNo: step.flightNo,
      distanceKm: step.distanceKm,
      roadRouteId: step.roadRouteId,
      via: step.via,
    };
  });

  const segments = holdSegments(ctx, forecast, pickup);
  const buffer = safetyBufferMin(shipment.holdTimeH);
  const margin = segments.length > 0 ? Math.min(...segments.map((s) => s.marginMin)) : null;
  const issues = [...forecast.issues];
  let risk: PlanRisk = "ok";
  if (forecast.eta === null || margin === null) risk = "missed";
  else if (margin < 0) {
    risk = "breach";
    issues.push({ type: "hold_exceeded", marginMin: margin });
  } else if (margin < buffer) {
    risk = "at_risk";
    issues.push({ type: "hold_below_buffer", marginMin: margin });
  }

  return {
    itinerary,
    pickupAt,
    steps,
    plannedEta: iso(planned.eta),
    eta: forecast.eta === null ? null : iso(forecast.eta),
    deliveryWaitMin:
      forecast.eta !== null && forecast.arrival !== null
        ? Math.round((forecast.eta - forecast.arrival) / MIN)
        : 0,
    holdSegments: segments,
    holdMarginMin: margin,
    safetyBufferMin: buffer,
    risk,
    issues,
  };
}

export function activeDisruptions(shipment: Shipment): Disruption[] {
  return (shipment.disruptions ?? []).filter((disruption) => !disruption.clearedAt);
}

/** Aktueller Zeitplan einer Sendung aus Planungsstand und aktiven Störungen. */
export function planOf(shipment: Shipment): RoutePlan | undefined {
  if (!shipment.route) return undefined;
  return evaluate(
    shipment,
    shipment.route.itinerary,
    shipment.route.pickupAt,
    activeDisruptions(shipment),
  );
}

// ---------------------------------------------------------------------------------------------
// Suche nach Transportketten
// ---------------------------------------------------------------------------------------------

function departures(service: FlightService, from: number, count: number): FlightRef[] {
  const tz = hubNode(service.fromIata).tz;
  return dailyOccurrences(tz, service.depLocal, from, count + 2)
    .filter((dep) => dep >= from)
    .slice(0, count)
    .map((dep) => ({ serviceId: service.id, dep: iso(dep) }));
}

const arrivalOf = (flight: FlightRef) =>
  ms(flight.dep) + getService(flight.serviceId).durationMin * MIN;

/** Flugfolgen ab einem Flughafen zu einem der Zielflughäfen, direkt oder mit einer Umladung. */
function flightPaths(
  fromIata: string,
  destIatas: readonly string[],
  earliest: number,
  maxFlights: number,
): FlightRef[][] {
  const paths: FlightRef[][] = [];
  if (maxFlights < 1) return paths;
  for (const service of FLIGHT_SERVICES) {
    if (service.fromIata !== fromIata) continue;
    for (const flight of departures(service, earliest, 4)) {
      if (destIatas.includes(service.toIata)) {
        paths.push([flight]);
        continue;
      }
      if (maxFlights < 2) continue;
      for (const onward of FLIGHT_SERVICES) {
        if (onward.fromIata !== service.toIata || !destIatas.includes(onward.toIata)) continue;
        for (const next of departures(onward, arrivalOf(flight) + HOUR, 3)) {
          paths.push([flight, next]);
        }
      }
    }
  }
  return paths;
}

interface Search {
  /** Bereits geflogene bzw. nicht mehr änderbare Flüge */
  frozen: FlightRef[];
  /** Feste Abholzeit; null = Abholung passend zum ersten Flug */
  fixedPickup: number | null;
  /** Früheste Abholung, wenn die Abholzeit frei ist */
  minPickup: number;
  roadRouteIds: (string | undefined)[];
  /** Re-Icing-Stationen, die bereits passiert oder fest eingeplant sind */
  baseReicing: string[];
  /** Erster Bodenhalt (0 = Abflughafen), an dem noch ein Re-Icing ergänzt werden kann */
  minGroundIndex: number;
  destAirportIds: string[];
  disruptions: readonly Disruption[];
  /** Aktuelle Zeit: neue Flüge und neues Re-Icing dürfen nicht in der Vergangenheit liegen */
  now?: number;
  /** Frühester Beginn der bereits festgelegten Re-Icing-Stationen */
  baseReicingFrom?: Record<string, string>;
}

interface Candidate {
  itinerary: Itinerary;
  pickupAt: string;
  plan: RoutePlan;
}

const RISK_RANK: Record<PlanRisk, number> = { ok: 0, at_risk: 1, breach: 2, missed: 3 };

function canReice(node: NetworkNode): boolean {
  return node.capabilities.includes("reicing");
}

function candidates(shipment: Shipment, search: Search): Candidate[] {
  const ctx = context(shipment);
  const destNodes = search.destAirportIds.map(getNode);
  const destIatas = destNodes.map((node) => node.iata ?? "");
  const lastFrozen = search.frozen[search.frozen.length - 1];
  const startIata = lastFrozen
    ? getService(lastFrozen.serviceId).toIata
    : (ctx.originAirport.iata ?? "");
  const earliest = Math.max(
    lastFrozen ? arrivalOf(lastFrozen) : (search.fixedPickup ?? search.minPickup),
    search.now === undefined ? Number.NEGATIVE_INFINITY : search.now + REBOOK_LEAD_MIN * MIN,
  );

  const complete = lastFrozen !== undefined && destIatas.includes(startIata);
  const tails = complete
    ? [[] as FlightRef[]]
    : flightPaths(startIata, destIatas, earliest, MAX_FLIGHTS - search.frozen.length);

  const result: Candidate[] = [];
  for (const tail of tails) {
    const flights = [...search.frozen, ...tail];
    const first = flights[0];
    const final = flights[flights.length - 1];
    if (!first || !final) continue;
    const destAirport = destNodes.find((node) => node.iata === getService(final.serviceId).toIata);
    if (!destAirport) continue;
    // Bodenhalte entlang des Wegs: Abflughafen, Umladungen, Zielflughafen
    const grounds = [
      ctx.originAirport,
      ...flights.slice(0, -1).map((flight) => hubNode(getService(flight.serviceId).toIata)),
      destAirport,
    ];
    const stations = ctx.reicable
      ? grounds.filter(
          (node, index) =>
            index >= search.minGroundIndex &&
            canReice(node) &&
            !search.baseReicing.includes(node.id),
        )
      : [];

    for (const routeId of search.roadRouteIds) {
      const road = roadLeg(ctx.origin.id, ctx.originAirport.id, routeId);
      const build = (extra?: NetworkNode): Candidate | undefined => {
        const reicingAt = extra ? [...search.baseReicing, extra.id] : [...search.baseReicing];
        let pickup = search.fixedPickup;
        if (pickup === null) {
          const lead =
            road.durationMin +
            (ctx.originAirport.handling?.exportMin ?? 120) +
            (reicingAt.includes(ctx.originAirport.id)
              ? (ctx.originAirport.handling?.reicingMin ?? DEFAULT_REICING_MIN)
              : 0) +
            PICKUP_BUFFER_MIN;
          pickup = ms(first.dep) - lead * MIN;
          if (pickup < search.minPickup) return undefined;
        }
        const reicingFrom: Record<string, string> = {};
        for (const nodeId of reicingAt) {
          const from =
            nodeId === extra?.id && search.now !== undefined
              ? iso(search.now)
              : search.baseReicingFrom?.[nodeId];
          if (from) reicingFrom[nodeId] = from;
        }
        const itinerary: Itinerary = {
          firstMileRouteId: road.routeId,
          flights,
          destAirportId: destAirport.id,
          reicingAt,
          ...(Object.keys(reicingFrom).length > 0 ? { reicingFrom } : {}),
        };
        const plan = tryEvaluate(shipment, itinerary, iso(pickup), search.disruptions);
        return !plan || plan.risk === "missed"
          ? undefined
          : { itinerary, pickupAt: iso(pickup), plan };
      };

      const plain = build();
      if (plain) result.push(plain);
      // Re-Icing nur anbieten, wo die Kette ohne es nicht sicher ist
      if (plain?.plan.risk === "ok") continue;
      for (const station of stations) {
        const withReicing = build(station);
        if (withReicing) result.push(withReicing);
      }
    }
  }
  return result;
}

function compare(a: Candidate, b: Candidate): number {
  return (
    RISK_RANK[a.plan.risk] - RISK_RANK[b.plan.risk] ||
    a.itinerary.reicingAt.length - b.itinerary.reicingAt.length ||
    ms(a.plan.eta!) - ms(b.plan.eta!) ||
    a.itinerary.flights.length - b.itinerary.flights.length ||
    ms(b.pickupAt) - ms(a.pickupAt)
  );
}

/** Eine planbare Transportkette mit ihrem Zeitplan. */
export interface PlanChoice {
  itinerary: Itinerary;
  pickupAt: Iso;
  plan: RoutePlan;
}

/** Kennung eines Wegs einschließlich Abholzeit; gleich für gleiche Ketten. */
export function choiceKey(choice: Pick<PlanChoice, "itinerary" | "pickupAt">): string {
  return signature(choice.itinerary, choice.pickupAt);
}

/**
 * Alle Transportketten auf der Relation der Studie, die beste zuerst: sicher vor unsicher,
 * ohne Re-Icing vor mit, frühe Zustellung vor später, direkt vor Umladung.
 */
export function planChoices(shipment: Shipment): PlanChoice[] {
  const study = getStudy(shipment.studyId);
  return candidates(shipment, {
    frozen: [],
    fixedPickup: null,
    minPickup: ms(shipment.readyAt),
    roadRouteIds: [undefined],
    baseReicing: [],
    minGroundIndex: 0,
    destAirportIds: [study.lane.destAirportId],
    disruptions: [],
  }).sort(compare);
}

export class NoRouteError extends Error {
  constructor(shipmentId: string) {
    super(`Keine Flugverbindung für ${shipmentId} im Planungshorizont`);
  }
}

/**
 * Erstplanung bei Buchung: früheste sichere Zustellung auf der Relation der Studie.
 * Die Abholung wird passend zum Flug gelegt, damit die Haltezeit nicht am Boden verstreicht.
 */
export function planInitial(shipment: Shipment): RouteState {
  const best = planChoices(shipment)[0];
  if (!best) throw new NoRouteError(shipment.id);
  return {
    version: 1,
    itinerary: best.itinerary,
    pickupAt: best.pickupAt,
    originalEta: best.plan.eta!,
  };
}

function signature(itinerary: Itinerary, pickupAt: string): string {
  return [
    itinerary.firstMileRouteId ?? "-",
    itinerary.flights.map(flightStepId).join(">"),
    itinerary.destAirportId,
    [...itinerary.reicingAt].sort().join(","),
    pickupAt,
  ].join("|");
}

function tagsOf(current: RouteState, candidate: Candidate): ProposalTag[] {
  const tags: ProposalTag[] = [];
  const before = current.itinerary;
  const after = candidate.itinerary;
  const path = (itinerary: Itinerary) =>
    itinerary.flights.map((flight) => getService(flight.serviceId).toIata).join(">");
  if (after.firstMileRouteId !== before.firstMileRouteId) tags.push("alt_road");
  if (after.destAirportId !== before.destAirportId) tags.push("alt_airport");
  else if (path(after) !== path(before)) tags.push("reroute");
  else if (after.flights.map(flightStepId).join() !== before.flights.map(flightStepId).join()) {
    tags.push("next_flight");
  }
  if (after.reicingAt.some((nodeId) => !before.reicingAt.includes(nodeId))) tags.push("reicing");
  if (candidate.pickupAt !== current.pickupAt) tags.push("later_pickup");
  return tags;
}

/**
 * Handlungsoptionen, wenn die Kette gefährdet ist. Was bereits geschehen ist, bleibt
 * unverändert: mit `now` alles vor der aktuellen Zeit (abgeflogene und nicht mehr umbuchbare
 * Flüge, die Abholung, begonnenes Re-Icing), ohne `now` alles vor der frühesten Störung.
 * Dahinter sucht die Engine andere Flüge, Umladungen über einen Hub, Ausweichflughäfen,
 * eine andere Straßenroute und Re-Icing-Stationen.
 */
export function proposeOptions(shipment: Shipment, now?: number): Proposal[] {
  const route = shipment.route;
  if (!route) return [];
  const disruptions = activeDisruptions(shipment);
  const current = evaluate(shipment, route.itinerary, route.pickupAt, disruptions);
  if (current.risk === "ok") return [];

  const study = getStudy(shipment.studyId);
  const affected = new Set(
    disruptions.filter((item) => item.kind !== "tarmac_heat").map((item) => item.stepId),
  );
  const position = current.steps.findIndex((step) => affected.has(step.id));
  const at = position < 0 ? 0 : position;
  const hit = current.steps[at]!;
  const pickup = ms(route.pickupAt);
  const beforePickup = now === undefined || now < pickup;
  const committedBy = now === undefined ? undefined : now + REBOOK_LEAD_MIN * MIN;

  // Flüge vor der Störung und solche, die abgeflogen oder nicht mehr umbuchbar sind
  let fixedFlights = 0;
  let flightIndex = 0;
  current.steps.forEach((step, index) => {
    if (step.kind !== "flight") return;
    flightIndex += 1;
    const flown = committedBy !== undefined && step.start !== null && ms(step.start) <= committedBy;
    if (index < at || flown) fixedFlights = flightIndex;
  });
  const frozen = route.itinerary.flights.slice(0, fixedFlights);

  const importStep = current.steps.find((step) => step.kind === "import");
  const leftAirport =
    now !== undefined &&
    importStep !== undefined &&
    importStep.end !== null &&
    ms(importStep.end) <= now;
  // Hinter der Importabfertigung gibt es keine Station mehr für ein Re-Icing
  const minGroundIndex =
    hit.stage === "last_mile" || leftAirport ? Number.POSITIVE_INFINITY : frozen.length;
  const allFlown = frozen.length === route.itinerary.flights.length;
  const firstFlightHit = hit.kind === "flight" && frozen.length === 0;
  const roadHit = at === 0 && hit.kind === "road";

  const grounds = [
    getNode(study.lane.originAirportId).id,
    ...route.itinerary.flights
      .slice(0, -1)
      .map((flight) => hubNode(getService(flight.serviceId).toIata).id),
    route.itinerary.destAirportId,
  ];
  const begun = (nodeId: string) => {
    const step = current.steps.find((item) => item.id === `reicing:${nodeId}`);
    return now !== undefined && step?.start != null && ms(step.start) <= now;
  };
  const baseReicing = route.itinerary.reicingAt.filter(
    (nodeId) => grounds.indexOf(nodeId) < minGroundIndex || begun(nodeId),
  );

  const origin = orgNode(shipment.originOrgId)!;
  const routes = roadRoutes(origin.id, study.lane.originAirportId).map((item) => item.id);
  const found = candidates(shipment, {
    frozen,
    fixedPickup: firstFlightHit && beforePickup ? null : pickup,
    minPickup: Math.max(pickup, now ?? pickup),
    roadRouteIds:
      roadHit && beforePickup && routes.length > 0 ? routes : [route.itinerary.firstMileRouteId],
    baseReicing,
    minGroundIndex,
    destAirportIds: allFlown
      ? [route.itinerary.destAirportId]
      : [study.lane.destAirportId, ...(study.lane.altDestAirportIds ?? [])],
    disruptions,
    now,
    baseReicingFrom: route.itinerary.reicingFrom,
  });

  const currentSignature = signature(route.itinerary, route.pickupAt);
  const currentMargin = current.holdMarginMin ?? Number.NEGATIVE_INFINITY;
  const better = found
    .filter((candidate) => signature(candidate.itinerary, candidate.pickupAt) !== currentSignature)
    .filter(
      (candidate) =>
        RISK_RANK[candidate.plan.risk] < RISK_RANK[current.risk] ||
        (candidate.plan.holdMarginMin ?? 0) > currentMargin,
    )
    .sort(compareOption);

  // Je Maßnahmenart die beste Option, damit die Auswahl unterschiedliche Wege zeigt
  const byKind = new Map<string, Proposal>();
  for (const candidate of better) {
    const tags = tagsOf(route, candidate);
    const key = tags.join("+");
    if (byKind.has(key)) continue;
    byKind.set(key, {
      id: sha256Hex(signature(candidate.itinerary, candidate.pickupAt)).slice(0, 12),
      itinerary: candidate.itinerary,
      pickupAt: candidate.pickupAt,
      plan: candidate.plan,
      tags,
    });
  }
  // Optionen streichen, die eine einfachere Option mit weniger Eingriffen nicht übertreffen
  const options = [...byKind.values()];
  const dominated = (option: Proposal) =>
    options.some(
      (other) =>
        other !== option &&
        other.tags.length < option.tags.length &&
        other.tags.every((tag) => option.tags.includes(tag)) &&
        RISK_RANK[other.plan.risk] <= RISK_RANK[option.plan.risk] &&
        ms(other.plan.eta!) <= ms(option.plan.eta!),
    );
  return options.filter((option) => !dominated(option)).slice(0, MAX_PROPOSALS);
}

/** Reihenfolge der Vorschläge: erst sicher, dann früh, dann große Reserve, dann wenig Eingriff. */
function compareOption(a: Candidate, b: Candidate): number {
  return (
    RISK_RANK[a.plan.risk] - RISK_RANK[b.plan.risk] ||
    ms(a.plan.eta!) - ms(b.plan.eta!) ||
    (b.plan.holdMarginMin ?? 0) - (a.plan.holdMarginMin ?? 0) ||
    a.itinerary.reicingAt.length - b.itinerary.reicingAt.length ||
    a.itinerary.flights.length - b.itinerary.flights.length
  );
}

/** Kurzform des Wegs für Tabellen und Audit Trail, z. B. „Berlin → BER → FRA (Re-Icing) → BOS → Cambridge, MA“. */
export function routeSummary(
  shipment: Shipment,
  itinerary: Itinerary,
  reicingLabel: string,
): string {
  const ctx = context(shipment);
  const mark = (node: NetworkNode) => {
    const code = node.iata ?? node.city;
    return itinerary.reicingAt.includes(node.id) ? `${code} (${reicingLabel})` : code;
  };
  const stops = [ctx.origin.city, mark(ctx.originAirport)];
  itinerary.flights.forEach((flight, index) => {
    const isLast = index === itinerary.flights.length - 1;
    stops.push(
      mark(
        isLast ? getNode(itinerary.destAirportId) : hubNode(getService(flight.serviceId).toIata),
      ),
    );
  });
  stops.push(ctx.destination.city);
  return stops.join(" → ");
}
