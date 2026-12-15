/**
 * Buchungen aus der Handy-App: Vertrag des Auftragseingangs.
 *
 * POST /api/v1/app/orders             Die App reicht einen Buchungsauftrag ein.
 * GET  /api/v1/app/orders/{orderId}   Die App fragt das Ergebnis ab.
 * GET  /api/v1/app/orders             Die Leitstelle holt offene Aufträge ab.
 * PUT  /api/v1/app/orders/{orderId}   Die Leitstelle meldet das Ergebnis.
 *
 * Geprüft und gebucht wird in der Leitstelle mit denselben Regeln wie am Bildschirm (Rechte,
 * Studie, Versender, Angebot und Preis). Der Auftrag trägt nur das Pseudonym eines Patienten,
 * nie den Klarnamen.
 */
import type { BookingError } from "@/engine/booking";
import { BOOKING_NUMBER } from "@/engine/tracking";
import type { Iso } from "@/engine/types";

import { type FieldError, OFFER_ID } from "./booking";

export const ORDER_ID = /^[A-Za-z0-9-]{8,40}$/;
export const MAX_KITS = 50;

export interface MobileOrder {
  /** Von der App vergebene Kennung; derselbe Auftrag wird nur einmal gebucht */
  orderId: string;
  actor: { role: "site" | "sponsor"; orgId: string };
  studyId: string;
  originOrgId: string;
  readyAt: Iso;
  kitNumbers: string[];
  subjectPseudonym?: string;
  remarks?: string;
  offerId: string;
  /** Nettopreis, der dem Kunden angezeigt wurde; gebucht wird nur zu diesem Preis */
  quotedTotal: number;
  /** Anlass der Buchung, wie in der App gewählt */
  reason: string;
}

export type MobileOrderError = BookingError | "forbidden";

export type MobileOrderResult =
  | { ok: true; bookingNumber: string; loggerDeviceId: string; total: number }
  | { ok: false; errors: MobileOrderError[] };

export type MobileOrderStatus =
  | { orderId: string; status: "pending" }
  | { orderId: string; status: "done"; result: MobileOrderResult };

const ERRORS: readonly MobileOrderError[] = [
  "origin_not_in_study",
  "subject_required",
  "kits_required",
  "no_logger_available",
  "ready_in_past",
  "offer_unavailable",
  "price_on_request",
  "below_target",
  "forbidden",
];

type Bag = Record<string, unknown>;
const bag = (value: unknown): Bag =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as Bag) : {};
const text = (value: unknown, max: number): value is string =>
  typeof value === "string" && value.trim().length > 0 && value.length <= max;

export function parseMobileOrder(
  body: unknown,
): { ok: true; order: MobileOrder } | { ok: false; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const add = (field: string, message: string) => errors.push({ field, code: "invalid", message });
  const input = bag(body);
  const actor = bag(input.actor);

  if (typeof input.orderId !== "string" || !ORDER_ID.test(input.orderId)) {
    add("orderId", "8 to 40 letters, digits or hyphens");
  }
  if (actor.role !== "site" && actor.role !== "sponsor") add("actor.role", "site or sponsor");
  if (!text(actor.orgId, 60)) add("actor.orgId", "Organisation id");
  if (!text(input.studyId, 60)) add("studyId", "Study id");
  if (!text(input.originOrgId, 60)) add("originOrgId", "Organisation id");
  const readyAt = typeof input.readyAt === "string" ? new Date(input.readyAt) : null;
  if (!readyAt || Number.isNaN(readyAt.getTime())) add("readyAt", "ISO 8601 timestamp");
  const kits = Array.isArray(input.kitNumbers) ? input.kitNumbers : null;
  if (!kits || kits.length > MAX_KITS || !kits.every((kit) => text(kit, 40))) {
    add("kitNumbers", `Up to ${MAX_KITS} kit or lot numbers`);
  }
  if (input.subjectPseudonym !== undefined && !text(input.subjectPseudonym, 40)) {
    add("subjectPseudonym", "Pseudonym with up to 40 characters");
  }
  if (
    input.remarks !== undefined &&
    (typeof input.remarks !== "string" || input.remarks.length > 500)
  ) {
    add("remarks", "Up to 500 characters");
  }
  if (typeof input.offerId !== "string" || !OFFER_ID.test(input.offerId)) {
    add("offerId", "Offer id as returned by the price quote");
  }
  if (
    typeof input.quotedTotal !== "number" ||
    !Number.isFinite(input.quotedTotal) ||
    input.quotedTotal < 0 ||
    input.quotedTotal > 1_000_000
  ) {
    add("quotedTotal", "Net price shown to the customer");
  }
  if (!text(input.reason, 200)) add("reason", "Reason with up to 200 characters");
  if (errors.length > 0) return { ok: false, errors };

  return {
    ok: true,
    order: {
      orderId: input.orderId as string,
      actor: { role: actor.role as "site" | "sponsor", orgId: actor.orgId as string },
      studyId: input.studyId as string,
      originOrgId: input.originOrgId as string,
      readyAt: readyAt!.toISOString(),
      kitNumbers: (kits as string[]).map((kit) => kit.trim()),
      subjectPseudonym: input.subjectPseudonym as string | undefined,
      remarks: (input.remarks as string | undefined) || undefined,
      offerId: input.offerId as string,
      quotedTotal: input.quotedTotal as number,
      reason: (input.reason as string).trim(),
    },
  };
}

export function parseMobileOrderResult(
  body: unknown,
): { ok: true; result: MobileOrderResult } | { ok: false; errors: FieldError[] } {
  const input = bag(body);
  const invalid = (field: string, message: string) => ({
    ok: false as const,
    errors: [{ field, code: "invalid", message }],
  });
  if (input.ok === true) {
    if (typeof input.bookingNumber !== "string" || !BOOKING_NUMBER.test(input.bookingNumber)) {
      return invalid("bookingNumber", "Format CC-YYYY-NNNNN");
    }
    if (!text(input.loggerDeviceId, 40)) return invalid("loggerDeviceId", "Device id");
    if (typeof input.total !== "number" || !Number.isFinite(input.total) || input.total < 0) {
      return invalid("total", "Net price");
    }
    return {
      ok: true,
      result: {
        ok: true,
        bookingNumber: input.bookingNumber,
        loggerDeviceId: input.loggerDeviceId,
        total: input.total,
      },
    };
  }
  if (input.ok === false) {
    const list = Array.isArray(input.errors) ? input.errors : [];
    const known = list.filter((code): code is MobileOrderError =>
      ERRORS.includes(code as MobileOrderError),
    );
    if (known.length === 0 || known.length !== list.length) {
      return invalid("errors", `One or more of: ${ERRORS.join(", ")}`);
    }
    return { ok: true, result: { ok: false, errors: known } };
  }
  return invalid("ok", "Boolean expected");
}
