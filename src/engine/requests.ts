/**
 * Anfragen und Preisvereinbarungen. Zwei Wege führen zur Buchung:
 *
 *  - Relation mit Preisvereinbarung (häufig gebuchte Touren): Der Kunde sieht die Preise
 *    sofort und bucht ohne Rückfrage.
 *  - Jede andere Relation: Der Kunde stellt eine Anfrage, die Leitstelle kalkuliert, gibt ein
 *    Angebot frei, und der Kunde bucht es zum freigegebenen Preis.
 *
 * Auf beiden Wegen gilt dieselbe Regel: Gebucht wird nur, was den Ziel-Deckungsbeitrag
 * erreicht. Eine Preisvereinbarung wird nur erteilt, solange der Tarif der Relation das Ziel
 * erreicht (`tariffCheck`). Dieses Modul enthält die Regeln; der Store wendet sie an und schreibt den Audit
 * Trail.
 */
import { getStudy } from "@/data/studies";

import { draftShipment, type BookingError, type BookingInput } from "./booking";
import { economics } from "./costing";
import { offersFor } from "./offers";
import { withoutCost } from "./pricing";
import type {
  Iso,
  PriceAgreement,
  PriceLine,
  Quote,
  Role,
  Session,
  Shipment,
  TransportRequest,
} from "./types";

const HOUR = 3600_000;
const cents = (value: number) => Math.round(value * 100) / 100;

/** Ein freigegebenes Angebot gilt höchstens so lange, längstens bis zur Abholung. */
export const OFFER_VALID_H = 24;
/** Ab so vielen Buchungen gilt eine Relation als häufig gebucht. */
export const FREQUENT_BOOKINGS = 2;

type Relation = Pick<PriceAgreement, "studyId" | "originOrgId">;

export const relationKey = (relation: Relation) => `${relation.studyId}|${relation.originOrgId}`;

export function hasAgreement(agreements: readonly PriceAgreement[], relation: Relation): boolean {
  const key = relationKey(relation);
  return agreements.some((item) => relationKey(item) === key);
}

/**
 * Darf die Rolle auf der Relation ohne Rückfrage buchen? Die Leitstelle immer; Kunden nur mit
 * Preisvereinbarung.
 */
export function directBooking(
  role: Role,
  agreements: readonly PriceAgreement[],
  relation: Relation,
): boolean {
  return role === "control" || hasAgreement(agreements, relation);
}

/**
 * Muss die Leitstelle die Buchung bestätigen, bevor der Transport startet? Ja, solange für die
 * Relation keine Preisvereinbarung gilt und nicht die Leitstelle selbst bucht.
 */
export function needsConfirmation(
  role: Role,
  agreements: readonly PriceAgreement[],
  relation: Relation,
): boolean {
  return !directBooking(role, agreements, relation);
}

/** Vorlauf der Vergleichsrechnung: weit genug für eine Buchung ohne Kurzfristzuschlag. */
export const TARIFF_CHECK_LEAD_H = 48;

/**
 * Erreicht der Tarif einer Relation den Ziel-Deckungsbeitrag?
 * `ok`: jedes Angebot erreicht das Ziel; `partial`: nur ein Teil; `below`: keines;
 * `none`: zurzeit keine Verbindung.
 */
export interface TariffCheck {
  state: "ok" | "partial" | "below" | "none";
  offers: number;
  /** Angebote, die das Ziel erreichen */
  meeting: number;
  minMarginPct: number;
  maxMarginPct: number;
}

/**
 * Prüft den Tarif einer Relation gegen das Ziel: Angebote für eine Abholung mit üblichem
 * Vorlauf, also ohne Kurzfristzuschlag. Grundlage für das Erteilen einer Preisvereinbarung;
 * jede einzelne Buchung prüft der Store zusätzlich selbst.
 */
export function tariffCheck(relation: Relation, now: number, targetPct: number): TariffCheck {
  const readyAt = new Date(now + TARIFF_CHECK_LEAD_H * HOUR).toISOString();
  const draft = draftShipment(relation.studyId, relation.originOrgId, readyAt, new Date(now));
  const results = offersFor(draft, now).map((offer) =>
    economics(offer.quote.total, offer.quote.cost ?? 0, targetPct),
  );
  if (results.length === 0) {
    return { state: "none", offers: 0, meeting: 0, minMarginPct: 0, maxMarginPct: 0 };
  }
  const meeting = results.filter((item) => item.meetsTarget).length;
  const margins = results.map((item) => item.marginPct);
  return {
    state: meeting === results.length ? "ok" : meeting > 0 ? "partial" : "below",
    offers: results.length,
    meeting,
    minMarginPct: Math.min(...margins),
    maxMarginPct: Math.max(...margins),
  };
}

/** Niedrigster Preis, den die Leitstelle zu einer Kalkulation freigeben darf (Zielpreis). */
export function minReleasePrice(quote: Quote, targetPct: number): number {
  return economics(quote.total, quote.cost ?? 0, targetPct).targetPrice;
}

/** Vorschlag für die Freigabe: der Tarifpreis, mindestens aber der Zielpreis. */
export function suggestedPrice(quote: Quote, targetPct: number): number {
  return Math.max(quote.total, minReleasePrice(quote, targetPct));
}

/**
 * Kalkulation zum freigegebenen Preis. Weicht er vom Tarif ab, steht die Differenz als
 * eigene Position „Preisanpassung“ in der Kalkulation; der Einstand bleibt unverändert.
 */
export function releasedQuote(quote: Quote, price: number): Quote {
  const delta = cents(price - quote.total);
  if (delta === 0) return quote;
  const adjustment: PriceLine = {
    key: "adjustment",
    code: "adjustment",
    group: "service",
    amount: delta,
    cost: 0,
  };
  return { ...quote, lines: [...quote.lines, adjustment], total: cents(price) };
}

export function validUntil(releasedAt: number, pickupAt: Iso): Iso {
  return new Date(
    Math.min(releasedAt + OFFER_VALID_H * HOUR, new Date(pickupAt).getTime()),
  ).toISOString();
}

export function isExpired(request: TransportRequest, now: number): boolean {
  return (
    request.status === "offered" && !!request.offer && now > Date.parse(request.offer.validUntil)
  );
}

export function nextRequestId(requests: readonly TransportRequest[], now: Date): string {
  const prefix = `AN-${now.getUTCFullYear()}-`;
  const highest = requests
    .filter((request) => request.id.startsWith(prefix))
    .reduce((max, request) => Math.max(max, Number(request.id.slice(prefix.length)) || 0), 0);
  return `${prefix}${String(highest + 1).padStart(5, "0")}`;
}

/** Prüfung einer Anfrage; ein Datenlogger wird erst bei der Buchung belegt. */
export function validateRequest(input: BookingInput, now: Date): BookingError[] {
  const study = getStudy(input.studyId);
  const errors: BookingError[] = [];
  if (!study.originOrgIds.includes(input.originOrgId)) errors.push("origin_not_in_study");
  if (study.subjectBased && !input.subject?.pseudonym.trim()) errors.push("subject_required");
  if (input.kitNumbers.filter((kit) => kit.trim()).length === 0) errors.push("kits_required");
  if (new Date(input.readyAt).getTime() < now.getTime() - 5 * 60 * 1000) {
    errors.push("ready_in_past");
  }
  return errors;
}

export function createRequest(
  input: BookingInput,
  requests: readonly TransportRequest[],
  now: Date,
  by: { role: Role; actor: string },
): TransportRequest {
  const study = getStudy(input.studyId);
  return {
    id: nextRequestId(requests, now),
    studyId: study.id,
    originOrgId: input.originOrgId,
    readyAt: input.readyAt,
    kitNumbers: input.kitNumbers.map((kit) => kit.trim()).filter(Boolean),
    subject: study.subjectBased && input.subject ? { ...input.subject } : undefined,
    remarks: input.remarks?.trim() || undefined,
    createdAt: now.toISOString(),
    requestedByRole: by.role,
    requestedBy: by.actor,
    status: "open",
  };
}

/** Buchungsdaten einer Anfrage, wie sie die Buchung erwartet. */
export function requestInput(request: TransportRequest): BookingInput {
  return {
    studyId: request.studyId,
    originOrgId: request.originOrgId,
    readyAt: request.readyAt,
    kitNumbers: request.kitNumbers,
    subject: request.subject,
    remarks: request.remarks,
    source: "manual",
    offerId: request.offer?.offerId,
    references: { requestId: request.id },
  };
}

function mayAccess(session: Session, relation: Relation): boolean {
  if (session.role === "control") return true;
  if (session.role === "site") return relation.originOrgId === session.siteOrgId;
  return getStudy(relation.studyId).sponsorId === session.sponsorOrgId;
}

/**
 * Sicht einer Rolle auf die Anfragen, neueste zuerst. Kunden sehen die Anfragen ihrer
 * Relationen ohne Einstandskosten; den Klartextnamen eines Patienten sieht nur der Versender.
 */
export function visibleRequests(
  session: Session,
  requests: readonly TransportRequest[],
): TransportRequest[] {
  return requests
    .filter((request) => mayAccess(session, request))
    .map((request) => {
      const ownSite = session.role === "site" && request.originOrgId === session.siteOrgId;
      const subject =
        request.subject && !ownSite ? { pseudonym: request.subject.pseudonym } : request.subject;
      const offer =
        request.offer && session.role !== "control"
          ? { ...request.offer, quote: withoutCost(request.offer.quote) }
          : request.offer;
      return { ...request, subject, offer };
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

export interface RelationStats {
  studyId: string;
  originOrgId: string;
  agreed: boolean;
  agreement?: PriceAgreement;
  /** Berechnete Sendungen auf der Relation (ohne Stornos) */
  bookings: number;
  revenue: number;
  cost: number;
  marginPct: number;
  /** Häufig gebucht, aber noch ohne Preisvereinbarung */
  recommended: boolean;
}

/** Alle Relationen der Studien mit Buchungszahl, Deckungsbeitrag und Stand der Vereinbarung. */
export function relationStats(
  studies: readonly { id: string; originOrgIds: readonly string[] }[],
  shipments: readonly Shipment[],
  agreements: readonly PriceAgreement[],
): RelationStats[] {
  return studies.flatMap((study) =>
    study.originOrgIds.map((originOrgId): RelationStats => {
      const relation = { studyId: study.id, originOrgId };
      const agreement = agreements.find((item) => relationKey(item) === relationKey(relation));
      let revenue = 0;
      let cost = 0;
      let bookings = 0;
      for (const shipment of shipments) {
        if (shipment.status === "cancelled" || !shipment.price) continue;
        if (relationKey(shipment) !== relationKey(relation)) continue;
        const changes = shipment.price.changes ?? [];
        bookings += 1;
        revenue += shipment.price.total + changes.reduce((sum, item) => sum + item.total, 0);
        cost +=
          (shipment.price.cost ?? 0) + changes.reduce((sum, item) => sum + (item.cost ?? 0), 0);
      }
      return {
        ...relation,
        agreed: !!agreement,
        agreement,
        bookings,
        revenue: cents(revenue),
        cost: cents(cost),
        marginPct: revenue > 0 ? ((revenue - cost) / revenue) * 100 : 0,
        recommended: !agreement && bookings >= FREQUENT_BOOKINGS,
      };
    }),
  );
}

export interface CustomerStats {
  /** Auftraggeber: der Sponsor der Studie */
  sponsorId: string;
  /** Gebuchte Transporte des Kunden (ohne Stornos) */
  bookings: number;
  cancelled: number;
  /** Anfragen in Kalkulation oder mit offenem Angebot */
  openRequests: number;
  revenue: number;
  cost: number;
  marginPct: number;
  lastBookedAt?: Iso;
  /** Die Relationen des Kunden mit ihrer Buchungszahl */
  relations: RelationStats[];
}

/**
 * Buchungen je Kunde: wie oft ein Auftraggeber gebucht hat, auf welchen Relationen und mit
 * welchem Deckungsbeitrag. Der Kunde mit den meisten Buchungen steht oben.
 */
export function customerStats(
  studies: readonly { id: string; sponsorId: string; originOrgIds: readonly string[] }[],
  shipments: readonly Shipment[],
  requests: readonly TransportRequest[],
  agreements: readonly PriceAgreement[],
): CustomerStats[] {
  const sponsorOf = new Map(studies.map((study) => [study.id, study.sponsorId]));
  const relations = relationStats(studies, shipments, agreements);
  const sponsors = [...new Set(studies.map((study) => study.sponsorId))];
  return sponsors
    .map((sponsorId): CustomerStats => {
      const own = relations.filter((item) => sponsorOf.get(item.studyId) === sponsorId);
      const booked = shipments.filter((item) => sponsorOf.get(item.studyId) === sponsorId);
      const active = booked.filter((item) => item.status !== "cancelled" && item.price);
      const revenue = own.reduce((sum, item) => sum + item.revenue, 0);
      const cost = own.reduce((sum, item) => sum + item.cost, 0);
      return {
        sponsorId,
        bookings: own.reduce((sum, item) => sum + item.bookings, 0),
        cancelled: booked.filter((item) => item.status === "cancelled").length,
        openRequests: requests.filter(
          (item) =>
            sponsorOf.get(item.studyId) === sponsorId &&
            (item.status === "open" || item.status === "offered"),
        ).length,
        revenue: cents(revenue),
        cost: cents(cost),
        marginPct: revenue > 0 ? ((revenue - cost) / revenue) * 100 : 0,
        lastBookedAt: active
          .map((item) => item.createdAt)
          .sort()
          .at(-1),
        relations: own,
      };
    })
    .sort((a, b) => b.bookings - a.bookings || a.sponsorId.localeCompare(b.sponsorId));
}
