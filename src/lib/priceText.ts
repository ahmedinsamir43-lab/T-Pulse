import { PRICE_GROUPS } from "@/engine/costing";
import { lineNode } from "@/engine/pricing";
import type { Lang, OfferBadge, PriceCode, PriceGroup, PriceLine } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";

import { formatMoney, formatNumber } from "./format";

type T = (key: TKey, vars?: TVars) => string;

const LINE_KEY: Record<PriceCode, TKey> = {
  packaging: "price.line.packaging",
  logger: "price.line.logger",
  monitoring: "price.line.monitoring",
  first_mile: "price.line.first_mile",
  night_pickup: "price.line.night_pickup",
  weekend_pickup: "price.line.weekend_pickup",
  short_notice: "price.line.short_notice",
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
  adjustment: "price.line.adjustment",
};

export const GROUP_KEY: Record<PriceGroup, TKey> = {
  equipment: "price.group.equipment",
  road: "price.group.road",
  air: "price.group.air",
  handling: "price.group.handling",
  service: "price.group.service",
};

export const GROUP_ORDER: PriceGroup[] = PRICE_GROUPS;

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

/** Menge mit höchstens einer Nachkommastelle, z. B. „22,8“ oder „34“. */
function qtyText(value: number, lang: Lang): string {
  return formatNumber(value, lang, Number.isInteger(value) ? 0 : 1);
}

/**
 * Rechenweg einer Position in Worten, z. B. „68,00 € + 22,8 km × 1,55 €“. Pauschalen und
 * Differenzbeträge einer Umplanung haben keinen Rechenweg.
 */
export function basisText(line: PriceLine, t: T, lang: Lang): string | undefined {
  const basis = line.basis;
  if (!basis || basis.kind === "flat") return undefined;
  const qty = line.qty ?? 0;
  const rate = formatMoney(basis.rate ?? 0, lang);
  const min = formatMoney(basis.min ?? 0, lang);
  if (basis.kind === "count") return t("price.basis.count", { qty: qtyText(qty, lang), rate });
  if (basis.kind === "distance") {
    const vars = { base: formatMoney(basis.base ?? 0, lang), km: qtyText(qty, lang), rate, min };
    return t(basis.minApplied ? "price.basis.distanceMin" : "price.basis.distance", vars);
  }
  const vars = {
    kg: qtyText(qty, lang),
    rate,
    min,
    km: formatNumber(basis.distanceKm ?? 0, lang),
  };
  if (basis.distanceKm === undefined) return t("price.basis.weight", vars);
  return t(basis.minApplied ? "price.basis.airMin" : "price.basis.air", vars);
}
