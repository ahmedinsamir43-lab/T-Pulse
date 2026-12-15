/**
 * Preisermittlung. Der Preis einer Sendung folgt aus ihrer Transportkette: jede Position der
 * Kalkulation entspricht einem Schritt des Plans oder einer gebuchten Leistung. Dieselbe
 * Funktion bedient Angebote, Buchung, Umplanung und die Schnittstelle /api/v1/quotes.
 */
import { getPackaging } from "@/data/equipment";
import { getNode, orgNode } from "@/data/network";
import { type Rate, TARIFF } from "@/data/tariff";

import { localTime } from "./time";
import type {
  Iso,
  Itinerary,
  PriceBasis,
  PriceChange,
  PriceLine,
  Quote,
  RoutePlan,
  Shipment,
} from "./types";

const HOUR = 3600_000;
const cents = (value: number) => Math.round(value * 100) / 100;

type Priced = Pick<Shipment, "packagingId" | "loggerTypeId" | "originOrgId">;

/** Satz mit Rechenweg; ohne Angabe gilt die Position als Pauschale. */
type Calculated = Rate & { basis?: PriceBasis };

const FLAT: PriceBasis = { kind: "flat" };

function line(
  key: string,
  code: PriceLine["code"],
  group: PriceLine["group"],
  rate: Calculated,
  extra: Partial<PriceLine> = {},
): PriceLine {
  return {
    key,
    code,
    group,
    ...extra,
    amount: cents(rate.price),
    cost: cents(rate.cost),
    basis: rate.basis ?? FLAT,
  };
}

function roadRate(km: number): Calculated {
  const { base, perKm, min, costShare } = TARIFF.road;
  const byDistance = base + km * perKm;
  const price = Math.max(min, byDistance);
  return {
    price,
    cost: price * costShare,
    basis: { kind: "distance", base, rate: perKm, min, minApplied: byDistance < min },
  };
}

/** Entfernungsstufe der Luftfracht für eine Flugstrecke. */
export function airBand(km: number) {
  return TARIFF.air.bands.find((item) => km <= item.maxKm) ?? TARIFF.air.bands[0]!;
}

function airRate(km: number, kg: number): Calculated {
  const band = airBand(km);
  const byWeight = kg * band.perKg;
  const price = Math.max(band.min, byWeight);
  return {
    price,
    cost: price * TARIFF.air.costShare,
    basis: {
      kind: "weight",
      rate: band.perKg,
      min: band.min,
      minApplied: byWeight < band.min,
      distanceKm: Math.round(km),
    },
  };
}

function sum(lines: readonly PriceLine[]): { total: number; cost: number } {
  return {
    total: cents(lines.reduce((value, item) => value + item.amount, 0)),
    cost: cents(lines.reduce((value, item) => value + (item.cost ?? 0), 0)),
  };
}

/**
 * Zuschlag für kurzen Vorlauf: unter 24 Stunden bis zur Abholung der Kurzfristzuschlag, unter
 * zwölf Stunden stattdessen der Expresszuschlag. Die Zuschläge addieren sich nicht.
 */
export function leadSurcharge(leadMs: number): "express" | "short_notice" | undefined {
  if (leadMs < TARIFF.express.withinH * HOUR) return "express";
  if (leadMs < TARIFF.shortNotice.withinH * HOUR) return "short_notice";
  return undefined;
}

/**
 * Kalkulation einer Transportkette. `requestedAt` ist der Zeitpunkt der Anfrage bzw. Buchung;
 * der Vorlauf bis zur Abholung entscheidet über Kurzfrist- und Expresszuschlag.
 */
export function quoteFor(shipment: Priced, plan: RoutePlan, requestedAt: number): Quote {
  const packaging = getPackaging(shipment.packagingId);
  const kg = packaging.chargeableKg;
  const dryIce = packaging.coolant === "dry_ice";
  const lines: PriceLine[] = [];

  const packagingRate = TARIFF.packaging[packaging.id];
  if (packagingRate) lines.push(line("packaging", "packaging", "equipment", packagingRate));
  const loggerRate = TARIFF.logger[shipment.loggerTypeId];
  if (loggerRate) lines.push(line("logger", "logger", "equipment", loggerRate));

  const pickup = new Date(plan.pickupAt).getTime();
  const originTz = orgNode(shipment.originOrgId)?.tz ?? "UTC";
  const local = localTime(originTz, pickup);
  const weekday = new Date(Date.UTC(local.year, local.month - 1, local.day)).getUTCDay();

  for (const step of plan.steps) {
    switch (step.kind) {
      case "road": {
        const km = step.distanceKm ?? 0;
        const first = step.stage === "first_mile";
        lines.push(
          line(
            `${first ? "first_mile" : "last_mile"}:${step.id}`,
            first ? "first_mile" : "last_mile",
            "road",
            roadRate(km),
            {
              qty: km,
              nodeId: first ? step.toNodeId : step.fromNodeId,
            },
          ),
        );
        if (first) {
          if (local.hour >= 20 || local.hour < 6) {
            lines.push(line("night_pickup", "night_pickup", "road", TARIFF.nightPickup));
          }
          if (weekday === 0 || weekday === 6) {
            lines.push(line("weekend_pickup", "weekend_pickup", "road", TARIFF.weekendPickup));
          }
          const surcharge = leadSurcharge(pickup - requestedAt);
          if (surcharge === "express") {
            lines.push(line("express", "express", "service", TARIFF.express));
          } else if (surcharge === "short_notice") {
            lines.push(line("short_notice", "short_notice", "service", TARIFF.shortNotice));
          }
        }
        break;
      }
      case "export":
        lines.push(
          line(`export:${step.fromNodeId}`, "export", "handling", TARIFF.exportHandling, {
            nodeId: step.fromNodeId,
          }),
        );
        break;
      case "flight": {
        const km = step.distanceKm ?? 0;
        const ref = step.id.split("@")[0] ?? step.id;
        lines.push(
          line(`air:${ref}`, "air", "air", airRate(km, kg), { flightNo: step.flightNo, qty: kg }),
        );
        const fuel = kg * TARIFF.fuelSecurity.perKg;
        lines.push(
          line(
            `fuel:${ref}`,
            "fuel_security",
            "air",
            {
              price: fuel,
              cost: fuel * TARIFF.fuelSecurity.costShare,
              basis: { kind: "weight", rate: TARIFF.fuelSecurity.perKg },
            },
            { flightNo: step.flightNo, qty: kg },
          ),
        );
        if (dryIce) {
          lines.push(
            line(`dg:${ref}`, "dry_ice_dg", "air", TARIFF.dryIceDg, { flightNo: step.flightNo }),
          );
        }
        break;
      }
      case "transfer":
        lines.push(
          line(`transfer:${step.fromNodeId}`, "transfer", "handling", TARIFF.transfer, {
            nodeId: step.fromNodeId,
          }),
        );
        break;
      case "reicing":
        lines.push(
          line(
            `reicing:${step.fromNodeId}`,
            "reicing",
            "handling",
            dryIce ? TARIFF.reicing.dry_ice : TARIFF.reicing.pcm,
            { nodeId: step.fromNodeId },
          ),
        );
        break;
      case "import":
        lines.push(
          line(`import:${step.fromNodeId}`, "import", "handling", TARIFF.importClearance, {
            nodeId: step.fromNodeId,
          }),
        );
        break;
    }
  }
  lines.push(line("monitoring", "monitoring", "service", TARIFF.monitoring));

  return {
    tariffId: TARIFF.id,
    currency: TARIFF.currency,
    chargeableKg: kg,
    lines,
    ...sum(lines),
  };
}

const flightKeys = (itinerary: Itinerary) =>
  itinerary.flights.map((flight) => `${flight.serviceId}@${flight.dep}`);

/**
 * Mehr- oder Minderkosten einer Umplanung: Unterschied der Kalkulation zwischen bisherigem
 * und neuem Weg, dazu die Umbuchung je geändertem Flug. Zeitabhängige Zuschläge der Abholung
 * bleiben, wie sie gebucht wurden.
 */
export function rerouteCharge(
  shipment: Shipment,
  before: RoutePlan,
  after: RoutePlan,
  at: Iso,
  version: number,
): PriceChange {
  const requestedAt = new Date(shipment.price?.quotedAt ?? shipment.createdAt).getTime();
  const fixed = new Set(["night_pickup", "weekend_pickup", "short_notice", "express"]);
  const old = new Map(
    quoteFor(shipment, before, requestedAt).lines.map((item) => [item.key, item]),
  );
  const lines: PriceLine[] = [];
  for (const item of quoteFor(shipment, after, requestedAt).lines) {
    if (fixed.has(item.key)) continue;
    const previous = old.get(item.key);
    old.delete(item.key);
    const amount = cents(item.amount - (previous?.amount ?? 0));
    const cost = cents((item.cost ?? 0) - (previous?.cost ?? 0));
    if (amount === 0 && cost === 0) continue;
    // Der Rechenweg gilt nur für neu hinzugekommene Leistungen, nicht für Differenzbeträge
    lines.push({ ...item, amount, cost, basis: previous ? undefined : item.basis });
  }
  // Entfallene Leistungen werden gutgeschrieben
  for (const item of old.values()) {
    if (fixed.has(item.key)) continue;
    lines.push({ ...item, amount: -item.amount, cost: -(item.cost ?? 0), basis: undefined });
  }
  const kept = new Set(flightKeys(before.itinerary));
  const changed = flightKeys(after.itinerary).filter((key) => !kept.has(key)).length;
  if (changed > 0) {
    lines.push({
      key: `rebooking:${version}`,
      code: "rebooking",
      group: "service",
      qty: changed,
      amount: cents(TARIFF.rebooking.price * changed),
      cost: cents(TARIFF.rebooking.cost * changed),
      basis: { kind: "count", rate: TARIFF.rebooking.price },
    });
  }
  return { at, version, lines, ...sum(lines) };
}

/** Aktueller Auftragswert: gebuchter Preis zuzüglich aller Änderungen. */
export function currentTotal(price: NonNullable<Shipment["price"]>): {
  total: number;
  cost: number;
} {
  const changes = price.changes ?? [];
  return {
    total: cents(price.total + changes.reduce((value, item) => value + item.total, 0)),
    cost: cents((price.cost ?? 0) + changes.reduce((value, item) => value + (item.cost ?? 0), 0)),
  };
}

/** Kalkulation ohne Einstandskosten, wie Kunden sie sehen. */
export function withoutCost<T extends Quote | PriceChange>(value: T): T {
  const rest = { ...value };
  delete rest.cost;
  return {
    ...rest,
    lines: value.lines.map((item) => {
      const copy = { ...item };
      delete copy.cost;
      return copy;
    }),
  } as T;
}

/** Ort einer Position für die Anzeige (IATA-Code oder Stadt). */
export function lineNode(item: PriceLine): string | undefined {
  if (!item.nodeId) return undefined;
  const node = getNode(item.nodeId);
  return node.iata ?? node.city;
}
