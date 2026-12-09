/**
 * Angebote zu einer Anfrage: Die Engine plant alle Transportketten auf der Relation, bepreist
 * sie und stellt eine Auswahl zusammen, wie sie eine Buchungsplattform zeigt (Empfehlung,
 * schnellste, günstigste und spätere Abholungen). Die Auswahl ist deterministisch; dieselbe
 * Anfrage liefert dieselben Angebotsnummern.
 */
import { quoteFor, rerouteCharge } from "./pricing";
import { choiceKey, evaluate, planChoices, type PlanChoice } from "./routing";
import { sha256Hex } from "./sha256";
import type { Iso, Offer, OfferBadge, PriceChange, Proposal, Shipment } from "./types";

export const MAX_OFFERS = 4;
/**
 * Raster der Preisstellung: Anfragen innerhalb desselben Fünf-Minuten-Fensters erhalten
 * denselben Preis. So stimmt der angezeigte Preis mit dem gebuchten überein, auch wenn
 * zwischen Anzeige und Buchung die Uhr weiterläuft.
 */
export const QUOTE_STEP_MS = 5 * 60_000;
export const quoteTime = (ms: number) => Math.floor(ms / QUOTE_STEP_MS) * QUOTE_STEP_MS;

const RISK_RANK = { ok: 0, at_risk: 1, breach: 2, missed: 3 } as const;
const time = (value: string | null) => new Date(value ?? Number.NaN).getTime();

export function offerId(choice: Pick<PlanChoice, "itinerary" | "pickupAt">): string {
  return `OF-${sha256Hex(choiceKey(choice)).slice(0, 8).toUpperCase()}`;
}

/** Angebote für eine Sendung oder einen Entwurf, die Empfehlung zuerst. */
export function offersFor(shipment: Shipment, requestedAt: number, max = MAX_OFFERS): Offer[] {
  const at = quoteTime(requestedAt);
  const choices = planChoices(shipment);
  const best = choices[0];
  if (!best) return [];
  // Nur Ketten der besten erreichbaren Sicherheitsstufe; eine unsichere Kette wird nicht
  // als günstige Alternative neben einer sicheren angeboten.
  const pool = choices
    .filter((choice) => RISK_RANK[choice.plan.risk] === RISK_RANK[best.plan.risk])
    .map((choice) => ({
      id: offerId(choice),
      ...choice,
      quote: quoteFor(shipment, choice.plan, at),
      badges: [] as OfferBadge[],
    }));

  const recommended = pool[0]!;
  const fastest = [...pool].sort((a, b) => time(a.plan.eta) - time(b.plan.eta))[0]!;
  const cheapest = [...pool].sort(
    (a, b) => a.quote.total - b.quote.total || time(a.plan.eta) - time(b.plan.eta),
  )[0]!;
  recommended.badges.push("recommended");
  // Bei gleicher Zustellzeit gilt die Empfehlung auch als schnellste
  (time(fastest.plan.eta) === time(recommended.plan.eta) ? recommended : fastest).badges.push(
    "fastest",
  );
  (cheapest.quote.total === recommended.quote.total ? recommended : cheapest).badges.push(
    "cheapest",
  );

  const picked: Offer[] = [];
  const add = (offer: Offer) => {
    if (picked.length < max && !picked.some((item) => item.id === offer.id)) picked.push(offer);
  };
  for (const offer of pool) if (offer.badges.length > 0) add(offer);
  // Auffüllen mit den nächstbesten Ketten, die sich im ersten Abflug unterscheiden
  for (const offer of pool) {
    const first = offer.itinerary.flights[0]?.dep;
    if (!picked.some((item) => item.itinerary.flights[0]?.dep === first)) add(offer);
  }
  return picked.sort(
    (a, b) =>
      Number(b.badges.includes("recommended")) - Number(a.badges.includes("recommended")) ||
      time(a.plan.eta) - time(b.plan.eta) ||
      a.quote.total - b.quote.total,
  );
}

export function findOffer(shipment: Shipment, requestedAt: number, id: string): Offer | undefined {
  const all = planChoices(shipment);
  const choice = all.find((item) => offerId(item) === id);
  if (!choice) return undefined;
  const listed = offersFor(shipment, requestedAt).find((item) => item.id === id);
  return (
    listed ?? {
      id,
      ...choice,
      quote: quoteFor(shipment, choice.plan, quoteTime(requestedAt)),
      badges: [],
    }
  );
}

/**
 * Mehr- oder Minderkosten, wenn eine gebuchte Sendung auf den Weg eines Vorschlags wechselt.
 * Verglichen werden die Transportketten selbst, ohne die laufenden Störungen: Eine Verspätung
 * ändert den Preis nicht, eine andere Kette schon.
 */
export function proposalCharge(
  shipment: Shipment,
  proposal: Pick<Proposal, "itinerary" | "pickupAt">,
  at: Iso,
): PriceChange | undefined {
  if (!shipment.route || !shipment.price) return undefined;
  const before = evaluate(shipment, shipment.route.itinerary, shipment.route.pickupAt);
  const after = evaluate(shipment, proposal.itinerary, proposal.pickupAt);
  return rerouteCharge(shipment, before, after, at, shipment.route.version + 1);
}
