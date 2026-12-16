/**
 * Buchung: Vorbelegung aus den Stammdaten der Studie, Prüfung, Logger-Zuweisung.
 * Dieselben Funktionen bedienen die Buchungsmaske und die Schnittstelle /api/v1/bookings.
 */
import { getLoggerType, getPackaging, LOGGER_DEVICES } from "@/data/equipment";
import { getNode, getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";

import type {
  BookingSource,
  Iso,
  LoggerDevice,
  LoggerType,
  NetworkNode,
  Organization,
  PackagingType,
  Role,
  Shipment,
  Study,
  Subject,
} from "./types";

export type BookingError =
  | "offer_unavailable"
  /** Relation ohne Preisvereinbarung: Der Kunde stellt eine Anfrage */
  | "price_on_request"
  /** Der Preis erreicht den Ziel-Deckungsbeitrag nicht */
  | "below_target"
  | "origin_not_in_study"
  | "subject_required"
  | "kits_required"
  | "no_logger_available"
  | "ready_in_past";

export interface BookingInput {
  studyId: string;
  originOrgId: string;
  readyAt: Iso;
  kitNumbers: string[];
  subject?: Subject;
  remarks?: string;
  source: BookingSource;
  references?: Shipment["references"];
  /** Gewähltes Angebot; ohne Angabe gilt die Empfehlung der Engine */
  offerId?: string;
}

/** Alles, was sich aus der Wahl der Studie ergibt. */
export interface Prefill {
  study: Study;
  origin: Organization;
  originNode: NetworkNode;
  destination: Organization;
  destinationNode: NetworkNode;
  originAirport: NetworkNode;
  destAirport: NetworkNode;
  packaging: PackagingType;
  loggerType: LoggerType;
  /** Nächstes freies Gerät aus dem Pool; undefined, wenn keines frei ist */
  device?: LoggerDevice;
}

const OPEN_STATUSES = new Set<Shipment["status"]>(["unconfirmed", "booked", "in_transit"]);

/** Erstes Gerät des Typs, das keiner offenen Sendung zugewiesen ist. */
export function nextFreeDevice(
  loggerTypeId: string,
  shipments: readonly Shipment[],
): LoggerDevice | undefined {
  const inUse = new Set(
    shipments.filter((s) => OPEN_STATUSES.has(s.status)).map((s) => s.loggerDeviceId),
  );
  return LOGGER_DEVICES.find((device) => device.typeId === loggerTypeId && !inUse.has(device.id));
}

export function prefill(
  studyId: string,
  originOrgId: string,
  shipments: readonly Shipment[],
): Prefill {
  const study = getStudy(studyId);
  const originNode = orgNode(originOrgId);
  const destinationNode = orgNode(study.destOrgId);
  if (!originNode || !destinationNode) throw new Error("Organisation ohne Standort");
  return {
    study,
    origin: getOrg(originOrgId),
    originNode,
    destination: getOrg(study.destOrgId),
    destinationNode,
    originAirport: getNode(study.lane.originAirportId),
    destAirport: getNode(study.lane.destAirportId),
    packaging: getPackaging(study.packagingId),
    loggerType: getLoggerType(study.loggerTypeId),
    device: nextFreeDevice(study.loggerTypeId, shipments),
  };
}

/** Abholbereit: nächste halbe Stunde zuzüglich Vorlauf für Konditionierung und Anfahrt. */
export function defaultReadyAt(now: Date, leadHours = 3): Iso {
  const halfHour = 30 * 60 * 1000;
  const rounded = Math.ceil(now.getTime() / halfHour) * halfHour;
  return new Date(rounded + leadHours * 60 * 60 * 1000).toISOString();
}

export function nextShipmentId(shipments: readonly Shipment[], now: Date): string {
  const year = now.getUTCFullYear();
  const prefix = `CC-${year}-`;
  const highest = shipments
    .filter((shipment) => shipment.id.startsWith(prefix))
    .reduce((max, shipment) => Math.max(max, Number(shipment.id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(highest + 1).padStart(5, "0")}`;
}

/** Kit-Nummer nach dem Muster der Studie, fortlaufend je Sendungszahl. */
export function suggestKitNumber(study: Study, shipments: readonly Shipment[]): string {
  const short = study.protocol.split("-").pop() ?? "000";
  const count = shipments.filter((shipment) => shipment.studyId === study.id).length;
  return `KIT-${short}-${String(4100 + count * 3 + 1).padStart(5, "0")}`;
}

export function validateBooking(
  input: BookingInput,
  shipments: readonly Shipment[],
  now: Date,
): BookingError[] {
  const study = getStudy(input.studyId);
  const errors: BookingError[] = [];
  if (!study.originOrgIds.includes(input.originOrgId)) errors.push("origin_not_in_study");
  if (study.subjectBased && !input.subject?.pseudonym.trim()) errors.push("subject_required");
  if (input.kitNumbers.filter((kit) => kit.trim()).length === 0) errors.push("kits_required");
  if (!nextFreeDevice(study.loggerTypeId, shipments)) errors.push("no_logger_available");
  // 5 Minuten Toleranz für Uhrabweichungen zwischen Systemen
  if (new Date(input.readyAt).getTime() < now.getTime() - 5 * 60 * 1000) {
    errors.push("ready_in_past");
  }
  return errors;
}

export class BookingRejected extends Error {
  constructor(public readonly errors: BookingError[]) {
    super(`Buchung abgelehnt: ${errors.join(", ")}`);
  }
}

export function createShipment(
  input: BookingInput,
  shipments: readonly Shipment[],
  now: Date,
  createdByRole: Role | "system",
): Shipment {
  const errors = validateBooking(input, shipments, now);
  if (errors.length > 0) throw new BookingRejected(errors);
  const study = getStudy(input.studyId);
  const packaging = getPackaging(study.packagingId);
  const device = nextFreeDevice(study.loggerTypeId, shipments);
  if (!device) throw new BookingRejected(["no_logger_available"]);
  const subject = study.subjectBased && input.subject ? { ...input.subject } : undefined;
  return {
    id: nextShipmentId(shipments, now),
    studyId: study.id,
    originOrgId: input.originOrgId,
    destOrgId: study.destOrgId,
    source: input.source,
    createdAt: now.toISOString(),
    createdByRole,
    readyAt: input.readyAt,
    kitNumbers: input.kitNumbers.map((kit) => kit.trim()).filter(Boolean),
    subject,
    packagingId: packaging.id,
    minC: packaging.minC,
    maxC: packaging.maxC,
    holdTimeH: packaging.holdTimeH,
    loggerTypeId: study.loggerTypeId,
    loggerDeviceId: device.id,
    status: "booked",
    references: { ...input.references },
    remarks: input.remarks?.trim() || undefined,
  };
}

/**
 * Sendungsentwurf für eine Preisanfrage: trägt alles, was die Planung braucht, belegt aber
 * weder Sendungsnummer noch Datenlogger.
 */
export function draftShipment(
  studyId: string,
  originOrgId: string,
  readyAt: Iso,
  now: Date,
): Shipment {
  const study = getStudy(studyId);
  const packaging = getPackaging(study.packagingId);
  return {
    id: "ANFRAGE",
    studyId: study.id,
    originOrgId,
    destOrgId: study.destOrgId,
    source: "manual",
    createdAt: now.toISOString(),
    createdByRole: "system",
    readyAt,
    kitNumbers: [],
    packagingId: packaging.id,
    minC: packaging.minC,
    maxC: packaging.maxC,
    holdTimeH: packaging.holdTimeH,
    loggerTypeId: study.loggerTypeId,
    loggerDeviceId: "",
    status: "booked",
    references: {},
  };
}
