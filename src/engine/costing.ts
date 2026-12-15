/**
 * Wirtschaftlichkeit: Auswertung der Kalkulation für die Leitstelle. Aus Auftragswert und
 * Einstandskosten folgen Deckungsbeitrag, Preisuntergrenze und der Preis, bei dem der
 * Ziel-Deckungsbeitrag erreicht ist. Alle Funktionen rechnen auf den Preispositionen der
 * Sendungen (engine/pricing); eigene Sätze kennt dieses Modul nicht.
 */
import { MAX_OFFERS, offersFor } from "./offers";
import type { Offer, PriceGroup, PriceLine, Shipment } from "./types";

export const PRICE_GROUPS: PriceGroup[] = ["equipment", "road", "air", "handling", "service"];

/** Zulässiger Bereich des Ziel-Deckungsbeitrags in Prozent. */
export const TARGET_MARGIN_RANGE = { min: 0, max: 60 } as const;

const cents = (value: number) => Math.round(value * 100) / 100;

export interface Economics {
  /** Auftragswert netto */
  revenue: number;
  /** Einstandskosten */
  cost: number;
  /** Deckungsbeitrag: Auftragswert abzüglich Einstand */
  margin: number;
  /** Deckungsbeitrag in Prozent des Auftragswerts */
  marginPct: number;
  /** Preis, bei dem der Ziel-Deckungsbeitrag genau erreicht ist */
  targetPrice: number;
  /** Abstand des Auftragswerts zum Zielpreis; negativ bedeutet Unterdeckung */
  gap: number;
  meetsTarget: boolean;
}

export function clampTarget(pct: number): number {
  if (!Number.isFinite(pct)) return TARGET_MARGIN_RANGE.min;
  return Math.min(TARGET_MARGIN_RANGE.max, Math.max(TARGET_MARGIN_RANGE.min, Math.round(pct)));
}

/** Kennzahlen zu einem Betragspaar. Die Preisuntergrenze ist der Einstand selbst. */
export function economics(revenue: number, cost: number, targetPct: number): Economics {
  const margin = cents(revenue - cost);
  const targetPrice = cents(cost / (1 - clampTarget(targetPct) / 100));
  const gap = cents(revenue - targetPrice);
  return {
    revenue: cents(revenue),
    cost: cents(cost),
    margin,
    marginPct: revenue > 0 ? (margin / revenue) * 100 : 0,
    targetPrice,
    gap,
    meetsTarget: gap >= 0,
  };
}

export interface GroupShare {
  group: PriceGroup;
  revenue: number;
  cost: number;
  margin: number;
}

/** Preis und Einstand je Leistungsart; Leistungsarten ohne Position entfallen. */
export function byGroup(lines: readonly PriceLine[]): GroupShare[] {
  return PRICE_GROUPS.flatMap((group) => {
    const items = lines.filter((line) => line.group === group);
    if (items.length === 0) return [];
    const revenue = cents(items.reduce((sum, line) => sum + line.amount, 0));
    const cost = cents(items.reduce((sum, line) => sum + (line.cost ?? 0), 0));
    return [{ group, revenue, cost, margin: cents(revenue - cost) }];
  });
}

/** Mehr- oder Minderbeträge aus bestätigten Umplanungen. */
export interface ChangeTotals {
  count: number;
  revenue: number;
  cost: number;
}

export interface ShipmentEconomics extends Economics {
  shipmentId: string;
  /** Stand der Buchung, vor Umplanungen */
  booked: { revenue: number; cost: number };
  changes: ChangeTotals;
  chargeableKg: number;
  revenuePerKg: number;
  costPerKg: number;
  groups: GroupShare[];
}

/**
 * Wirtschaftlichkeit einer Sendung einschließlich aller Umplanungen. Ohne Preis oder ohne
 * Einstandskosten (Sicht eines Kunden) gibt es keine Auswertung.
 */
export function shipmentEconomics(
  shipment: Shipment,
  targetPct: number,
): ShipmentEconomics | undefined {
  const price = shipment.price;
  if (!price || price.cost === undefined) return undefined;
  const changes = price.changes ?? [];
  const change: ChangeTotals = {
    count: changes.length,
    revenue: cents(changes.reduce((sum, item) => sum + item.total, 0)),
    cost: cents(changes.reduce((sum, item) => sum + (item.cost ?? 0), 0)),
  };
  const result = economics(price.total + change.revenue, price.cost + change.cost, targetPct);
  const kg = price.chargeableKg;
  return {
    ...result,
    shipmentId: shipment.id,
    booked: { revenue: price.total, cost: price.cost },
    changes: change,
    chargeableKg: kg,
    revenuePerKg: kg > 0 ? cents(result.revenue / kg) : 0,
    costPerKg: kg > 0 ? cents(result.cost / kg) : 0,
    groups: byGroup([...price.lines, ...changes.flatMap((item) => item.lines)]),
  };
}

export interface Portfolio extends Economics {
  /** Abgerechnete Sendungen, die unwirtschaftlichste zuerst */
  rows: ShipmentEconomics[];
  groups: GroupShare[];
  changes: ChangeTotals;
  belowTarget: number;
  /** Stornierte Sendungen; sie werden nicht berechnet und zählen nicht mit */
  cancelled: number;
}

/** Gesamtbild aller Sendungen mit Preis. */
export function portfolioEconomics(shipments: readonly Shipment[], targetPct: number): Portfolio {
  const billed = shipments.filter((shipment) => shipment.status !== "cancelled");
  const rows = billed
    .flatMap((shipment) => shipmentEconomics(shipment, targetPct) ?? [])
    .sort((a, b) => a.marginPct - b.marginPct || a.shipmentId.localeCompare(b.shipmentId));
  const sum = (pick: (row: ShipmentEconomics) => number) =>
    cents(rows.reduce((total, row) => total + pick(row), 0));
  const groups = PRICE_GROUPS.flatMap((group) => {
    const parts = rows.flatMap((row) => row.groups.filter((item) => item.group === group));
    if (parts.length === 0) return [];
    const revenue = cents(parts.reduce((total, item) => total + item.revenue, 0));
    const cost = cents(parts.reduce((total, item) => total + item.cost, 0));
    return [{ group, revenue, cost, margin: cents(revenue - cost) }];
  });
  return {
    ...economics(
      sum((row) => row.revenue),
      sum((row) => row.cost),
      targetPct,
    ),
    rows,
    groups,
    changes: {
      count: rows.reduce((total, row) => total + row.changes.count, 0),
      revenue: sum((row) => row.changes.revenue),
      cost: sum((row) => row.changes.cost),
    },
    belowTarget: rows.filter((row) => !row.meetsTarget).length,
    cancelled: shipments.length - billed.length,
  };
}

export type CostBadge = "lowest_cost" | "best_margin";

/** Transportkette einer Anfrage mit ihrer Wirtschaftlichkeit. */
export interface CostedOption {
  offer: Offer;
  economics: Economics;
  costPerKg: number;
  badges: CostBadge[];
}

/**
 * Transportketten zu einer Anfrage aus Sicht der Leitstelle: dieselben Ketten und Preise wie
 * in der Buchung, ergänzt um Einstand und Deckungsbeitrag. Gekennzeichnet werden die Kette
 * mit dem niedrigsten Einstand und die mit dem höchsten Deckungsbeitrag.
 */
export function costedOptions(
  shipment: Shipment,
  requestedAt: number,
  targetPct: number,
  max = MAX_OFFERS,
): CostedOption[] {
  const options: CostedOption[] = offersFor(shipment, requestedAt, max).map((offer) => {
    const kg = offer.quote.chargeableKg;
    const result = economics(offer.quote.total, offer.quote.cost ?? 0, targetPct);
    return {
      offer,
      economics: result,
      costPerKg: kg > 0 ? cents(result.cost / kg) : 0,
      badges: [],
    };
  });
  if (options.length === 0) return options;
  const lowest = options.reduce((best, item) =>
    item.economics.cost < best.economics.cost ? item : best,
  );
  const richest = options.reduce((best, item) =>
    item.economics.margin > best.economics.margin ? item : best,
  );
  lowest.badges.push("lowest_cost");
  richest.badges.push("best_margin");
  return options;
}
