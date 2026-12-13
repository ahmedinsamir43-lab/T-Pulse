/**
 * Eingangsschnittstelle für automatisierte Buchungen (IWRS, SAP).
 *
 * Vertrag von POST /api/v1/bookings. Die Prüfung läuft gegen dieselben Stammdaten wie die
 * Buchungsmaske. Der Sendungsbestand der Demo liegt im Browser; die Schnittstelle prüft
 * und normalisiert den Auftrag, die Leitstelle (Client) legt die Sendung an und weist
 * den Datenlogger zu.
 */
import { ORGANIZATIONS } from "@/data/network";
import { findStudyByProtocol } from "@/data/studies";
import { sha256Hex } from "@/engine/sha256";
import type { BookingSource, Iso } from "@/engine/types";

export interface InboundBookingOrder {
  sourceSystem: "IWRS" | "SAP";
  /** Auftragsnummer im Quellsystem (IWRS-Order bzw. SAP-Lieferung) */
  externalOrderId: string;
  protocol: string;
  /** Zentrumsnummer (IWRS) bzw. Werk (SAP) des Versenders */
  originCode: string;
  /** Pseudonym des Patienten; nie ein Klartextname */
  subjectId?: string;
  kitNumbers: string[];
  readyAt: Iso;
  remarks?: string;
  /** Angebotsnummer aus POST /api/v1/quotes; ohne Angabe gilt die Empfehlung */
  offerId?: string;
}

export interface NormalizedOrder {
  studyId: string;
  originOrgId: string;
  readyAt: Iso;
  kitNumbers: string[];
  subjectPseudonym?: string;
  source: BookingSource;
  references: { iwrsOrderId?: string; sapDeliveryNo?: string; bookingRef: string };
  remarks?: string;
  offerId?: string;
}

export interface BookingAck {
  bookingRef: string;
  status: "ACCEPTED";
  receivedAt: Iso;
  order: NormalizedOrder;
}

export interface FieldError {
  field: string;
  code: string;
  message: string;
}

export interface ApiProblem {
  status: number;
  code: string;
  message: string;
  errors: FieldError[];
}

const isString = (value: unknown): value is string => typeof value === "string";
/** Form einer Angebotsnummer, wie sie die Preisauskunft vergibt */
export const OFFER_ID = /^OF-[0-9A-F]{8}$/;

/**
 * Die Demo rechnet in Simulationszeit. Mit diesem Kopf nennt die Oberfläche dem Server ihre
 * Uhr, damit „abholbereit ab“ gegen dieselbe Zeit geprüft wird. Abschaltbar über
 * COLDCHAIN_DEMO_CLOCK=off; im Produktivbetrieb gilt allein die Serverzeit.
 */
export const DEMO_CLOCK_HEADER = "x-coldchain-demo-clock";

/** Bezugszeit einer Anfrage: Demo-Uhr aus dem Kopf, sonst Serverzeit. */
export function requestClock(headers: Headers, demoClock = process.env.COLDCHAIN_DEMO_CLOCK): Date {
  if (demoClock === "off") return new Date();
  const value = headers.get(DEMO_CLOCK_HEADER);
  const at = value ? new Date(value) : undefined;
  return at && !Number.isNaN(at.getTime()) ? at : new Date();
}

/** Gleiche Auftragsnummer ergibt dieselbe Referenz (idempotente Wiederholung). */
export function bookingRef(sourceSystem: string, externalOrderId: string): string {
  return `BK-${sha256Hex(`${sourceSystem}|${externalOrderId}`).slice(0, 10).toUpperCase()}`;
}

export function parseBookingOrder(
  body: unknown,
  now: Date,
): { ok: true; ack: BookingAck } | { ok: false; problem: ApiProblem } {
  const errors: FieldError[] = [];
  const add = (field: string, code: string, message: string) =>
    errors.push({ field, code, message });
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  const sourceSystem = input.sourceSystem;
  if (sourceSystem !== "IWRS" && sourceSystem !== "SAP") {
    add("sourceSystem", "invalid", "Expected IWRS or SAP");
  }
  const externalOrderId = isString(input.externalOrderId) ? input.externalOrderId.trim() : "";
  if (!externalOrderId) add("externalOrderId", "required", "External order id is required");

  const study = isString(input.protocol) ? findStudyByProtocol(input.protocol.trim()) : undefined;
  if (!study) add("protocol", "unknown", "Unknown study protocol");

  const originCode = isString(input.originCode) ? input.originCode.trim() : "";
  const origin = ORGANIZATIONS.find((org) => org.externalCode === originCode);
  if (!origin) {
    add("originCode", "unknown", "Unknown site number or plant");
  } else if (study && !study.originOrgIds.includes(origin.id)) {
    add("originCode", "not_in_study", "Origin is not registered for this study");
  }

  const kitNumbers = Array.isArray(input.kitNumbers)
    ? input.kitNumbers
        .filter(isString)
        .map((kit) => kit.trim())
        .filter(Boolean)
    : [];
  if (kitNumbers.length === 0) add("kitNumbers", "required", "At least one kit number");
  if (kitNumbers.length > 50) add("kitNumbers", "too_many", "At most 50 kits per shipment");

  const subjectId = isString(input.subjectId) ? input.subjectId.trim() : "";
  if (study?.subjectBased && !subjectId) {
    add("subjectId", "required", "Subject id is required for this study");
  }

  const readyAt = isString(input.readyAt) ? new Date(input.readyAt) : new Date(NaN);
  if (Number.isNaN(readyAt.getTime())) {
    add("readyAt", "invalid", "ISO 8601 timestamp expected");
  } else if (readyAt.getTime() < now.getTime() - 5 * 60 * 1000) {
    add("readyAt", "in_past", "Pickup readiness lies in the past");
  }

  const offerId = isString(input.offerId) ? input.offerId.trim() : "";
  if (offerId && !OFFER_ID.test(offerId))
    add("offerId", "invalid", "Offer id as returned by /quotes");

  if (errors.length > 0 || !study || !origin) {
    return {
      ok: false,
      problem: {
        status: 422,
        code: "validation_failed",
        message: "The booking order was rejected",
        errors,
      },
    };
  }

  const ref = bookingRef(sourceSystem as string, externalOrderId);
  return {
    ok: true,
    ack: {
      bookingRef: ref,
      status: "ACCEPTED",
      receivedAt: now.toISOString(),
      order: {
        studyId: study.id,
        originOrgId: origin.id,
        readyAt: readyAt.toISOString(),
        kitNumbers,
        subjectPseudonym: study.subjectBased ? subjectId : undefined,
        source: sourceSystem === "SAP" ? "api_sap" : "api_iwrs",
        references:
          sourceSystem === "SAP"
            ? { sapDeliveryNo: externalOrderId, bookingRef: ref }
            : { iwrsOrderId: externalOrderId, bookingRef: ref },
        remarks: isString(input.remarks)
          ? input.remarks.trim().slice(0, 500) || undefined
          : undefined,
        ...(offerId ? { offerId } : {}),
      },
    },
  };
}
