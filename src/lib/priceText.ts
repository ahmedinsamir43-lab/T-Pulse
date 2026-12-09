import { lineNode } from "@/engine/pricing";
import type { Lang, OfferBadge, PriceCode, PriceGroup, PriceLine } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";

import { formatNumber } from "./format";

type T = (key: TKey, vars?: TVars) => string;

const LINE_KEY: Record<PriceCode, TKey> = {
  packaging: "price.line.packaging",
  logger: "price.line.logger",
  monitoring: "price.line.monitoring",
  first_mile: "price.line.first_mile",
  night_pickup: "price.line.night_pickup",
  weekend_pickup: "price.line.weekend_pickup",
  express: "price.line.express",
  export: "price.line.export",
  air: "price.line.air",
  fuel_security: "price.line.fuel_security",
  dry_ice_dg: "price.line.dry_ice_dg",
  transfer: "price.line.transfer",
  reicing: "price.line.reicing",
  import: "price.line.import",
  last_mile: "price.line.last_mile",
  rebooking: "price.line.rebooking",
};

export const GROUP_KEY: Record<PriceGroup, TKey> = {
  equipment: "price.group.equipment",
  road: "price.group.road",
  air: "price.group.air",
  handling: "price.group.handling",
  service: "price.group.service",
};

export const GROUP_ORDER: PriceGroup[] = ["equipment", "road", "air", "handling", "service"];

export const BADGE_KEY: Record<OfferBadge, TKey> = {
  recommended: "offer.badge.recommended",
  fastest: "offer.badge.fastest",
  cheapest: "offer.badge.cheapest",
};

/** Bezeichnung einer Preisposition mit Ort, Flug und Menge. */
export function priceLineLabel(line: PriceLine, t: T, lang: Lang): string {
  return t(LINE_KEY[line.code], {
    node: lineNode(line) ?? "",
    flight: line.flightNo ?? "",
    qty: line.qty === undefined ? "" : formatNumber(line.qty, lang),
  });
}
