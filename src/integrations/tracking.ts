/**
 * Sendungsverfolgung über die Buchungsnummer: Vertrag der Tracking-Schnittstelle.
 *
 * PUT /api/v1/tracking         Die Leitstelle veröffentlicht den Stand ihrer Sendungen
 *                              (ersetzt den bisherigen Stand vollständig).
 * GET /api/v1/tracking         Meldet, ob eine Leitstelle laufend veröffentlicht.
 * GET /api/v1/tracking/{nr}    Die Tracking-App liest den Stand einer Sendung.
 *
 * Veröffentlicht wird nur die reduzierte Sicht aus `engine/tracking.ts`; Patient, Studie,
 * Kit-Nummern, Preise und Audit-Einträge verlassen den Browser der Leitstelle nicht.
 */
import {
  BOOKING_NUMBER,
  MAX_PATH_POINTS,
  MAX_PUBLISHED_VIEWS,
  type TrackingMilestone,
  type TrackingPlace,
  type TrackingStep,
  type TrackingView,
} from "@/engine/tracking";
import type { Iso } from "@/engine/types";

import type { FieldError } from "./booking";

export interface TrackingPublish {
  /** Zeit der Leitstelle (in der Demo die Simulationszeit), für die der Stand gilt */
  asOf: Iso;
  views: TrackingView[];
}

/** Antwort von GET /api/v1/tracking: ob eine Leitstelle laufend meldet und mit welcher Zeit. */
export interface TrackingStatus {
  live: boolean;
  asOf: Iso | null;
  ageMs: number | null;
  shipments: number;
}

export interface TrackingPublishAck {
  stored: number;
  publishedAt: Iso;
}

export interface TrackingResponse {
  view: TrackingView;
  /** Zeitpunkt (Serverzeit), zu dem die Leitstelle diesen Stand gemeldet hat */
  publishedAt: Iso;
  /** Alter der Meldung in Millisekunden, nach der Uhr des Servers */
  ageMs: number;
}

const STATUSES = [
  "unconfirmed",
  "booked",
  "in_transit",
  "delivered",
  "released",
  "quarantined",
  "cancelled",
];
const PHASES = ["before_pickup", "moving", "ground", "waiting", "delivered"];
const STEP_KINDS = ["road", "export", "flight", "transfer", "reicing", "import"];
const STAGES = ["first_mile", "main_leg", "last_mile"];
const STEP_STATES = ["done", "active", "pending", "open"];
const MILESTONE_KINDS = [
  "booked",
  "pickup",
  "airport",
  "departure",
  "hub",
  "landed",
  "cleared",
  "delivered",
];
const MILESTONE_STATES = ["done", "next", "pending", "open"];
const TEMPERATURE_STATES = ["pending", "ok", "warning", "excursion"];

const MAX_STEPS = 24;
const MAX_ERRORS = 20;

type Bag = Record<string, unknown>;

/** Sammelt Fehler mit Feldpfad; alle Leser liefern bei einem Fehler einen neutralen Wert. */
class Reader {
  readonly errors: FieldError[] = [];

  fail(field: string, code: string, message: string): void {
    if (this.errors.length < MAX_ERRORS) this.errors.push({ field, code, message });
  }

  bag(value: unknown, path: string): Bag {
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Bag;
    this.fail(path, "invalid", "Object expected");
    return {};
  }

  list(value: unknown, path: string, max: number): unknown[] {
    if (Array.isArray(value) && value.length <= max) return value;
    this.fail(path, "invalid", `Array with at most ${max} items expected`);
    return [];
  }

  text(value: unknown, path: string, max = 60): string {
    if (typeof value === "string" && value.length > 0 && value.length <= max) return value;
    this.fail(path, "invalid", `Text with 1 to ${max} characters expected`);
    return "";
  }

  optionalText(value: unknown, path: string, max = 60): string | undefined {
    return value === undefined || value === null ? undefined : this.text(value, path, max);
  }

  oneOf<T extends string>(value: unknown, options: readonly string[], path: string): T {
    if (typeof value === "string" && options.includes(value)) return value as T;
    this.fail(path, "invalid", `One of: ${options.join(", ")}`);
    return options[0] as T;
  }

  number(value: unknown, min: number, max: number, path: string): number {
    if (typeof value === "number" && Number.isFinite(value) && value >= min && value <= max) {
      return value;
    }
    this.fail(path, "out_of_range", `${min} … ${max}`);
    return min;
  }

  flag(value: unknown, path: string): boolean {
    if (typeof value === "boolean") return value;
    this.fail(path, "invalid", "Boolean expected");
    return false;
  }

  iso(value: unknown, path: string): Iso {
    const date = typeof value === "string" ? new Date(value) : null;
    if (date && !Number.isNaN(date.getTime())) return date.toISOString();
    this.fail(path, "invalid", "ISO 8601 timestamp");
    return "";
  }

  isoOrNull(value: unknown, path: string): Iso | null {
    return value === null || value === undefined ? null : this.iso(value, path);
  }
}

function parsePlace(reader: Reader, raw: unknown, path: string): TrackingPlace {
  const input = reader.bag(raw, path);
  return {
    code: reader.text(input.code, `${path}.code`),
    city: reader.text(input.city, `${path}.city`),
    country: reader.text(input.country, `${path}.country`),
    lat: reader.number(input.lat, -90, 90, `${path}.lat`),
    lng: reader.number(input.lng, -180, 180, `${path}.lng`),
    timeZone: reader.text(input.timeZone, `${path}.timeZone`),
  };
}

function parsePath(reader: Reader, raw: unknown, path: string): [number, number][] | undefined {
  if (raw === undefined || raw === null) return undefined;
  return reader.list(raw, path, MAX_PATH_POINTS).map((point, index) => {
    const pair = Array.isArray(point) && point.length === 2 ? point : [];
    return [
      reader.number(pair[0], -90, 90, `${path}[${index}][0]`),
      reader.number(pair[1], -180, 180, `${path}[${index}][1]`),
    ];
  });
}

function parseStep(reader: Reader, raw: unknown, path: string): TrackingStep {
  const input = reader.bag(raw, path);
  return {
    kind: reader.oneOf(input.kind, STEP_KINDS, `${path}.kind`),
    stage: reader.oneOf(input.stage, STAGES, `${path}.stage`),
    from: reader.text(input.from, `${path}.from`),
    to: reader.text(input.to, `${path}.to`),
    flightNo: reader.optionalText(input.flightNo, `${path}.flightNo`, 12),
    longHaul: reader.flag(input.longHaul, `${path}.longHaul`),
    start: reader.isoOrNull(input.start, `${path}.start`),
    end: reader.isoOrNull(input.end, `${path}.end`),
    state: reader.oneOf(input.state, STEP_STATES, `${path}.state`),
    lost: reader.flag(input.lost, `${path}.lost`),
    path: parsePath(reader, input.path, `${path}.path`),
  };
}

function parseMilestone(reader: Reader, raw: unknown, path: string): TrackingMilestone {
  const input = reader.bag(raw, path);
  return {
    kind: reader.oneOf(input.kind, MILESTONE_KINDS, `${path}.kind`),
    state: reader.oneOf(input.state, MILESTONE_STATES, `${path}.state`),
    planned: reader.iso(input.planned, `${path}.planned`),
    at: reader.isoOrNull(input.at, `${path}.at`),
    delayMin: reader.number(input.delayMin, 0, 60 * 24 * 60, `${path}.delayMin`),
    place: reader.optionalText(input.place, `${path}.place`),
    timeZone: reader.optionalText(input.timeZone, `${path}.timeZone`),
    flightNo: reader.optionalText(input.flightNo, `${path}.flightNo`, 12),
  };
}

function parseView(reader: Reader, raw: unknown, path: string): TrackingView {
  const input = reader.bag(raw, path);
  const position = reader.bag(input.position, `${path}.position`);
  const temperature = reader.bag(input.temperature, `${path}.temperature`);
  const bookingNumber = reader.text(input.bookingNumber, `${path}.bookingNumber`, 20);
  if (bookingNumber && !BOOKING_NUMBER.test(bookingNumber)) {
    reader.fail(`${path}.bookingNumber`, "invalid", "Format CC-YYYY-NNNNN");
  }
  const steps = reader.list(input.steps, `${path}.steps`, MAX_STEPS);
  return {
    bookingNumber,
    status: reader.oneOf(input.status, STATUSES, `${path}.status`),
    asOf: reader.iso(input.asOf, `${path}.asOf`),
    origin: parsePlace(reader, input.origin, `${path}.origin`),
    destination: parsePlace(reader, input.destination, `${path}.destination`),
    pickupAt: reader.iso(input.pickupAt, `${path}.pickupAt`),
    plannedEta: reader.iso(input.plannedEta, `${path}.plannedEta`),
    eta: reader.isoOrNull(input.eta, `${path}.eta`),
    deliveredAt: reader.isoOrNull(input.deliveredAt, `${path}.deliveredAt`),
    delayMin:
      input.delayMin === null || input.delayMin === undefined
        ? null
        : reader.number(input.delayMin, 0, 60 * 24 * 60, `${path}.delayMin`),
    position: {
      phase: reader.oneOf(position.phase, PHASES, `${path}.position.phase`),
      lat: reader.number(position.lat, -90, 90, `${path}.position.lat`),
      lng: reader.number(position.lng, -180, 180, `${path}.position.lng`),
      place: reader.optionalText(position.place, `${path}.position.place`),
      stepIndex: reader.number(
        position.stepIndex,
        -1,
        Math.max(-1, steps.length - 1),
        `${path}.position.stepIndex`,
      ),
    },
    steps: steps.map((step, index) => parseStep(reader, step, `${path}.steps[${index}]`)),
    milestones: reader
      .list(input.milestones, `${path}.milestones`, MAX_STEPS)
      .map((item, index) => parseMilestone(reader, item, `${path}.milestones[${index}]`)),
    temperature: {
      minC: reader.number(temperature.minC, -200, 100, `${path}.temperature.minC`),
      maxC: reader.number(temperature.maxC, -200, 100, `${path}.temperature.maxC`),
      state: reader.oneOf(temperature.state, TEMPERATURE_STATES, `${path}.temperature.state`),
      lastC:
        temperature.lastC === null || temperature.lastC === undefined
          ? null
          : reader.number(temperature.lastC, -200, 100, `${path}.temperature.lastC`),
      lastAt: reader.isoOrNull(temperature.lastAt, `${path}.temperature.lastAt`),
      flightMode: reader.flag(temperature.flightMode, `${path}.temperature.flightMode`),
      offline: reader.flag(temperature.offline, `${path}.temperature.offline`),
    },
  };
}

/**
 * Prüft eine Veröffentlichung der Leitstelle. Übernommen werden nur bekannte Felder mit
 * gültigen Werten; unbekannte Felder werden verworfen, jeder Fehler weist die Meldung ab.
 */
export function parseTrackingPublish(
  body: unknown,
): { ok: true; publish: TrackingPublish } | { ok: false; errors: FieldError[] } {
  const reader = new Reader();
  const input = reader.bag(body, "body");
  const views = reader
    .list(input.views, "views", MAX_PUBLISHED_VIEWS)
    .map((view, index) => parseView(reader, view, `views[${index}]`));
  const seen = new Set<string>();
  views.forEach((view, index) => {
    if (seen.has(view.bookingNumber)) {
      reader.fail(`views[${index}].bookingNumber`, "duplicate", "Booking number repeated");
    }
    seen.add(view.bookingNumber);
  });
  const asOf = reader.iso(input.asOf, "asOf");
  return reader.errors.length > 0
    ? { ok: false, errors: reader.errors }
    : { ok: true, publish: { asOf, views } };
}
