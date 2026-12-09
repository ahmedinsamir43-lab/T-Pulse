/**
 * Preisauskunft für Kundensysteme: Vertrag von POST /api/v1/quotes.
 *
 * Die Antwort nennt buchbare Transportketten mit Zeitplan und Nettopreis nach dem Demo-Tarif.
 * Eine Angebotsnummer kann als `offerId` im Buchungsauftrag (POST /api/v1/bookings)
 * mitgegeben werden. Einstandskosten werden nicht ausgegeben.
 */
import { getService } from "@/data/flights";
import { ORGANIZATIONS } from "@/data/network";
import { findStudyByProtocol } from "@/data/studies";
import { draftShipment } from "@/engine/booking";
import { offersFor } from "@/engine/offers";
import { withoutCost } from "@/engine/pricing";
import { routeSummary } from "@/engine/routing";
import type { Iso, OfferBadge, PlanRisk, PriceLine } from "@/engine/types";

import type { ApiProblem, FieldError } from "./booking";

export interface QuoteRequest {
  protocol: string;
  /** Zentrumsnummer (IWRS) bzw. Werk (SAP) des Versenders */
  originCode: string;
  readyAt: Iso;
}

export interface QuotedOffer {
  offerId: string;
  badges: OfferBadge[];
  route: string;
  flights: string[];
  pickupAt: Iso;
  deliveryAt: Iso;
  transitMin: number;
  holdMarginMin: number | null;
  risk: PlanRisk;
  price: {
    currency: "EUR";
    /** Nettobetrag */
    total: number;
    lines: Pick<PriceLine, "key" | "code" | "group" | "qty" | "amount">[];
  };
}

export interface QuoteResponse {
  quotedAt: Iso;
  tariffId: string;
  chargeableKg: number;
  offers: QuotedOffer[];
}

const isString = (value: unknown): value is string => typeof value === "string";

export function parseQuoteRequest(
  body: unknown,
  now: Date,
): { ok: true; response: QuoteResponse } | { ok: false; problem: ApiProblem } {
  const errors: FieldError[] = [];
  const add = (field: string, code: string, message: string) =>
    errors.push({ field, code, message });
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  const study = isString(input.protocol) ? findStudyByProtocol(input.protocol.trim()) : undefined;
  if (!study) add("protocol", "unknown", "Unknown study protocol");

  const originCode = isString(input.originCode) ? input.originCode.trim() : "";
  const origin = ORGANIZATIONS.find((org) => org.externalCode === originCode);
  if (!origin) {
    add("originCode", "unknown", "Unknown site number or plant");
  } else if (study && !study.originOrgIds.includes(origin.id)) {
    add("originCode", "not_in_study", "Origin is not registered for this study");
  }

  const readyAt = isString(input.readyAt) ? new Date(input.readyAt) : new Date(NaN);
  if (Number.isNaN(readyAt.getTime())) {
    add("readyAt", "invalid", "ISO 8601 timestamp expected");
  } else if (readyAt.getTime() < now.getTime() - 5 * 60 * 1000) {
    add("readyAt", "in_past", "Pickup readiness lies in the past");
  }

  if (errors.length > 0 || !study || !origin) {
    return {
      ok: false,
      problem: {
        status: 422,
        code: "validation_failed",
        message: "The quote request was rejected",
        errors,
      },
    };
  }

  const draft = draftShipment(study.id, origin.id, readyAt.toISOString(), now);
  const offers = offersFor(draft, now.getTime());
  const first = offers[0];
  if (!first) {
    return {
      ok: false,
      problem: {
        status: 422,
        code: "no_route",
        message: "No flight connection within the planning horizon",
        errors: [],
      },
    };
  }
  return {
    ok: true,
    response: {
      quotedAt: now.toISOString(),
      tariffId: first.quote.tariffId,
      chargeableKg: first.quote.chargeableKg,
      offers: offers.map((offer) => {
        const quote = withoutCost(offer.quote);
        const eta = offer.plan.eta ?? offer.plan.plannedEta;
        return {
          offerId: offer.id,
          badges: offer.badges,
          route: routeSummary(draft, offer.itinerary, "re-icing"),
          flights: offer.itinerary.flights.map((flight) => getService(flight.serviceId).flightNo),
          pickupAt: offer.pickupAt,
          deliveryAt: eta,
          transitMin: Math.round(
            (new Date(eta).getTime() - new Date(offer.pickupAt).getTime()) / 60000,
          ),
          holdMarginMin: offer.plan.holdMarginMin,
          risk: offer.plan.risk,
          price: {
            currency: quote.currency,
            total: quote.total,
            lines: quote.lines.map(({ key, code, group, qty, amount }) => ({
              key,
              code,
              group,
              ...(qty !== undefined ? { qty } : {}),
              amount,
            })),
          },
        };
      }),
    },
  };
}
