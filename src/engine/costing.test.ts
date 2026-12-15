/**
 * Wirtschaftlichkeit: Kennzahlen, Gliederung nach Leistungsart und der Rechenweg der
 * Preispositionen. Geprüft wird gegen den Demodatenbestand des Stores.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { TARIFF } from "@/data/tariff";
import { useApp } from "@/store";
import { simMs } from "@/store/clock";

import { draftShipment } from "./booking";
import {
  byGroup,
  clampTarget,
  costedOptions,
  economics,
  portfolioEconomics,
  shipmentEconomics,
} from "./costing";
import { offersFor } from "./offers";
import { currentTotal, withoutCost } from "./pricing";
import { visibleShipments } from "./rbac";
import type { PriceLine } from "./types";

const app = () => useApp.getState();
const close = (a: number, b: number) => expect(Math.abs(a - b)).toBeLessThan(0.006);

beforeEach(() => {
  app().resetDemo();
});

describe("Kennzahlen", () => {
  it("rechnet Deckungsbeitrag, Zielpreis und Abstand zum Ziel", () => {
    const result = economics(1000, 700, 25);
    expect(result.margin).toBe(300);
    expect(result.marginPct).toBe(30);
    // 700 € Einstand bei 25 % Ziel: 700 / 0,75
    expect(result.targetPrice).toBe(933.33);
    expect(result.gap).toBe(66.67);
    expect(result.meetsTarget).toBe(true);
  });

  it("meldet Unterdeckung, wenn der Preis unter dem Zielpreis liegt", () => {
    const result = economics(900, 700, 25);
    expect(result.meetsTarget).toBe(false);
    expect(result.gap).toBe(-33.33);
    // Genau auf dem Zielpreis gilt das Ziel als erreicht
    expect(economics(933.33, 700, 25).meetsTarget).toBe(true);
  });

  it("begrenzt das Ziel auf den zulässigen Bereich und ganze Prozent", () => {
    expect(clampTarget(-5)).toBe(0);
    expect(clampTarget(27.4)).toBe(27);
    expect(clampTarget(95)).toBe(60);
    expect(clampTarget(Number.NaN)).toBe(0);
    expect(economics(0, 0, 25).marginPct).toBe(0);
  });
});

describe("Rechenweg der Preispositionen", () => {
  const lines = (): PriceLine[] => app().shipments.flatMap((item) => item.price?.lines ?? []);

  it("trägt jede Position einen Rechenweg, der den Betrag ergibt", () => {
    expect(lines().length).toBeGreaterThan(40);
    for (const line of lines()) {
      const basis = line.basis;
      expect(basis, line.key).toBeDefined();
      if (!basis || basis.kind === "flat") continue;
      const qty = line.qty ?? 0;
      const computed = (basis.base ?? 0) + qty * (basis.rate ?? 0);
      if (basis.minApplied) {
        expect(computed).toBeLessThan(basis.min ?? 0);
        close(line.amount, basis.min ?? 0);
      } else {
        close(line.amount, computed);
      }
    }
  });

  it("nennt bei Luftfracht die Flugstrecke und den Satz ihrer Entfernungsstufe", () => {
    const air = lines().filter((line) => line.code === "air");
    expect(air.length).toBeGreaterThan(6);
    for (const line of air) {
      const km = line.basis?.distanceKm ?? -1;
      const band = TARIFF.air.bands.find((item) => km <= item.maxKm)!;
      expect(line.basis).toMatchObject({ kind: "weight", rate: band.perKg, min: band.min });
    }
  });

  it("rechnet den Straßentransport als Grundbetrag plus Kilometer", () => {
    const road = lines().filter((line) => line.group === "road" && line.basis?.kind === "distance");
    expect(road.length).toBeGreaterThan(10);
    for (const line of road) {
      expect(line.basis).toMatchObject({ base: TARIFF.road.base, rate: TARIFF.road.perKm });
      close(line.cost ?? 0, line.amount * TARIFF.road.costShare);
    }
  });
});

describe("Wirtschaftlichkeit der Sendungen", () => {
  it("stimmt je Sendung mit dem Auftragswert überein und gliedert vollständig", () => {
    for (const shipment of app().shipments) {
      const result = shipmentEconomics(shipment, 25)!;
      const total = currentTotal(shipment.price!);
      expect(result.revenue).toBe(total.total);
      expect(result.cost).toBe(total.cost);
      close(
        result.groups.reduce((sum, item) => sum + item.revenue, 0),
        result.revenue,
      );
      close(
        result.groups.reduce((sum, item) => sum + item.cost, 0),
        result.cost,
      );
      // Der Satz je kg ist auf Cent gerundet
      expect(Math.abs(result.costPerKg * result.chargeableKg - result.cost)).toBeLessThan(
        result.chargeableKg * 0.006,
      );
    }
  });

  it("gibt Kunden keine Auswertung, weil ihnen die Einstandskosten fehlen", () => {
    const session = { ...app().session, role: "sponsor" as const };
    const own = visibleShipments(session, app().shipments);
    expect(own.length).toBeGreaterThan(0);
    for (const shipment of own) expect(shipmentEconomics(shipment, 25)).toBeUndefined();
    expect(portfolioEconomics(own, 25).rows).toHaveLength(0);
  });

  it("summiert das Gesamtbild aus den Sendungen und zählt Stornos nicht mit", () => {
    const all = portfolioEconomics(app().shipments, 25);
    expect(all.rows).toHaveLength(7);
    close(
      all.rows.reduce((sum, row) => sum + row.revenue, 0),
      all.revenue,
    );
    close(
      all.groups.reduce((sum, item) => sum + item.cost, 0),
      all.cost,
    );
    expect(all.margin).toBeGreaterThan(0);
    // Die unwirtschaftlichste Sendung steht oben
    const pcts = all.rows.map((row) => row.marginPct);
    expect(pcts).toEqual([...pcts].sort((a, b) => a - b));

    const booked = app().shipments.find((item) => item.status === "booked")!;
    expect(app().cancel(booked.id, "Storno zur Prüfung der Auswertung")).toBe(true);
    const after = portfolioEconomics(app().shipments, 25);
    expect(after.cancelled).toBe(1);
    expect(after.rows).toHaveLength(6);
    close(after.revenue, all.revenue - shipmentEconomics(booked, 25)!.revenue);
  });

  it("zählt mit höherem Ziel mehr Sendungen als unwirtschaftlich", () => {
    const low = portfolioEconomics(app().shipments, 0);
    const high = portfolioEconomics(app().shipments, 60);
    expect(low.belowTarget).toBe(0);
    expect(high.belowTarget).toBe(7);
  });

  it("führt Mehrkosten einer Umplanung getrennt vom gebuchten Stand", () => {
    const shipment = app().shipments[0]!;
    const price = shipment.price!;
    const changed = {
      ...shipment,
      price: {
        ...price,
        changes: [
          {
            at: shipment.createdAt,
            version: 2,
            total: 140,
            cost: 92,
            lines: [
              { key: "reicing:x", code: "reicing", group: "handling", amount: 140, cost: 92 },
            ] satisfies PriceLine[],
          },
        ],
      },
    };
    const before = shipmentEconomics(shipment, 25)!;
    const after = shipmentEconomics(changed, 25)!;
    expect(after.changes).toEqual({ count: 1, revenue: 140, cost: 92 });
    expect(after.booked).toEqual(before.booked);
    close(after.margin, before.margin + 48);
    const handling = (value: typeof after) =>
      value.groups.find((item) => item.group === "handling")?.revenue ?? 0;
    close(handling(after), handling(before) + 140);
  });

  it("gliedert Positionen nach Leistungsart in fester Reihenfolge", () => {
    const groups = byGroup(app().shipments[0]!.price!.lines).map((item) => item.group);
    expect(groups).toEqual(["equipment", "road", "air", "handling", "service"]);
  });
});

describe("Transportkalkulator", () => {
  const draft = () => {
    const shipment = app().shipments[0]!;
    const readyAt = new Date(simMs() + 6 * 3600_000).toISOString();
    return draftShipment(shipment.studyId, shipment.originOrgId, readyAt, new Date(simMs()));
  };

  it("zeigt dieselben Ketten und Preise wie die Buchung", () => {
    const options = costedOptions(draft(), simMs(), 25, 4);
    const offers = offersFor(draft(), simMs());
    expect(options.map((item) => item.offer.id)).toEqual(offers.map((item) => item.id));
    for (const [index, option] of options.entries()) {
      expect(option.economics.revenue).toBe(offers[index]!.quote.total);
      expect(option.economics.cost).toBe(offers[index]!.quote.cost);
    }
  });

  it("kennzeichnet den niedrigsten Einstand und den höchsten Deckungsbeitrag", () => {
    const options = costedOptions(draft(), simMs(), 25);
    expect(options.length).toBeGreaterThan(1);
    const lowest = options.filter((item) => item.badges.includes("lowest_cost"));
    const richest = options.filter((item) => item.badges.includes("best_margin"));
    expect(lowest).toHaveLength(1);
    expect(richest).toHaveLength(1);
    expect(lowest[0]!.economics.cost).toBe(Math.min(...options.map((o) => o.economics.cost)));
    expect(richest[0]!.economics.margin).toBe(Math.max(...options.map((o) => o.economics.margin)));
  });

  it("behält den Rechenweg, wenn Kunden die Kalkulation ohne Einstand sehen", () => {
    const quote = withoutCost(offersFor(draft(), simMs())[0]!.quote);
    expect(quote.cost).toBeUndefined();
    expect(quote.lines.every((line) => line.cost === undefined && line.basis)).toBe(true);
  });
});

describe("Ziel-Deckungsbeitrag", () => {
  it("lässt nur die Leitstelle ändern und schreibt einen Audit-Eintrag", () => {
    expect(app().targetMarginPct).toBe(TARIFF.targetMarginPct);
    const entries = app().audit.length;
    expect(app().setTargetMargin(35)).toBe(true);
    expect(app().targetMarginPct).toBe(35);
    const last = app().audit[app().audit.length - 1]!;
    expect(app().audit).toHaveLength(entries + 1);
    expect(last.action).toBe("costing.target");
    expect(last.details).toEqual({ fromPct: TARIFF.targetMarginPct, toPct: 35 });
    // Unveränderter Wert: kein weiterer Eintrag
    expect(app().setTargetMargin(35)).toBe(false);
    expect(app().audit).toHaveLength(entries + 1);

    app().setRole("sponsor");
    expect(app().setTargetMargin(10)).toBe(false);
    expect(app().targetMarginPct).toBe(35);

    app().resetDemo();
    expect(app().targetMarginPct).toBe(TARIFF.targetMarginPct);
  });
});
