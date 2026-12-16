import { describe, expect, it, vi } from "vitest";

import { TARIFF } from "@/data/tariff";

import { createShipment, draftShipment } from "./booking";
import { createDisruption, type DisruptionPreset } from "./disruptions";
import { findOffer, MAX_OFFERS, offersFor, proposalCharge, QUOTE_STEP_MS } from "./offers";
import { currentTotal, leadSurcharge, quoteFor, withoutCost } from "./pricing";
import { planInitial, planOf, proposeOptions } from "./routing";
import type { Offer, Quote, Shipment } from "./types";

vi.mock("@/data/network", async (original) =>
  (await import("@/test/world")).extendNetwork(await original()),
);
vi.mock("@/data/studies", async (original) =>
  (await import("@/test/world")).extendStudies(await original()),
);

const NOW = new Date("2026-12-09T20:00:00Z");
const READY = "2026-12-10T12:00:00Z";
const HOUR = 3600_000;

const draft = (studyId: string, originOrgId: string, readyAt = READY) =>
  draftShipment(studyId, originOrgId, readyAt, NOW);
const boston = () => draft("study-hlx-onc-301", "org-charite");
const singapore = () => draft("study-nvr-imm-207", "org-ukf");
const codes = (offer: Offer) => offer.quote.lines.map((line) => line.code);
const round = (value: number) => Math.round(value * 100) / 100;

function booked(studyId: string, originOrgId: string): Shipment {
  const shipment = createShipment(
    {
      studyId,
      originOrgId,
      readyAt: "2026-12-10T00:00:00Z",
      kitNumbers: ["KIT-1"],
      subject: { pseudonym: "DE-001-0001" },
      source: "manual",
    },
    [],
    NOW,
    "control",
  );
  const route = planInitial(shipment);
  const priced = { ...shipment, route };
  const offer = offersFor(priced, NOW.getTime())[0]!;
  return {
    ...priced,
    price: { ...offer.quote, quotedAt: NOW.toISOString(), offerId: offer.id, badges: offer.badges },
  };
}

function disrupt(shipment: Shipment, preset: DisruptionPreset): Shipment {
  const disruption = createDisruption(planOf(shipment)!, preset, shipment.disruptions ?? [], NOW);
  if (!disruption) throw new Error("Kein Ziel für die Störung");
  return { ...shipment, disruptions: [...(shipment.disruptions ?? []), disruption] };
}

describe("Kalkulation", () => {
  it("bildet jeden Schritt der Kette als Preisposition ab", () => {
    const offer = offersFor(boston(), NOW.getTime())[0]!;
    const steps = offer.plan.steps;
    const count = (kind: string) => steps.filter((step) => step.kind === kind).length;
    const lines = (code: string) => codes(offer).filter((item) => item === code).length;

    expect(lines("packaging")).toBe(1);
    expect(lines("logger")).toBe(1);
    expect(lines("monitoring")).toBe(1);
    expect(lines("first_mile") + lines("last_mile")).toBe(count("road"));
    expect(lines("air")).toBe(count("flight"));
    expect(lines("fuel_security")).toBe(count("flight"));
    expect(lines("export")).toBe(count("export"));
    expect(lines("import")).toBe(count("import"));
    expect(lines("transfer")).toBe(count("transfer"));
    expect(lines("reicing")).toBe(count("reicing"));
    // Gekühlte Sendung: kein Gefahrgut
    expect(lines("dry_ice_dg")).toBe(0);
  });

  it("summiert die Positionen auf den Cent und weist den Einstand darunter aus", () => {
    for (const shipment of [boston(), singapore()]) {
      for (const offer of offersFor(shipment, NOW.getTime())) {
        const { quote } = offer;
        expect(quote.total).toBe(round(quote.lines.reduce((sum, line) => sum + line.amount, 0)));
        expect(quote.cost).toBe(round(quote.lines.reduce((sum, line) => sum + line.cost!, 0)));
        expect(quote.cost!).toBeLessThan(quote.total);
        expect(quote.lines.every((line) => line.amount > 0)).toBe(true);
        expect(new Set(quote.lines.map((line) => line.key)).size).toBe(quote.lines.length);
        expect(quote).toMatchObject({ tariffId: TARIFF.id, currency: "EUR" });
      }
    }
  });

  it("berechnet Trockeneis je Flug als Gefahrgut und nach dem höheren Gewicht", () => {
    const offer = offersFor(singapore(), NOW.getTime())[0]!;
    const flights = offer.plan.steps.filter((step) => step.kind === "flight").length;
    expect(codes(offer).filter((code) => code === "dry_ice_dg")).toHaveLength(flights);
    expect(offer.quote.chargeableKg).toBeGreaterThan(
      offersFor(boston(), NOW.getTime())[0]!.quote.chargeableKg,
    );
  });

  it("staffelt den Zuschlag nach Vorlauf: unter 24 h Kurzfrist, unter 12 h Express", () => {
    const shipment = boston();
    const offer = offersFor(shipment, NOW.getTime())[0]!;
    const pickup = new Date(offer.pickupAt).getTime();
    const has = (quote: Quote, code: string) => quote.lines.some((line) => line.code === code);
    const express = quoteFor(shipment, offer.plan, pickup - 2 * HOUR);
    const short = quoteFor(shipment, offer.plan, pickup - 13 * HOUR);
    const early = quoteFor(shipment, offer.plan, pickup - 25 * HOUR);

    // Die Zuschläge addieren sich nicht: je Buchung höchstens einer
    expect(has(express, "express")).toBe(true);
    expect(has(express, "short_notice")).toBe(false);
    expect(has(short, "short_notice")).toBe(true);
    expect(has(short, "express")).toBe(false);
    expect(has(early, "short_notice") || has(early, "express")).toBe(false);

    expect(round(short.total - early.total)).toBe(TARIFF.shortNotice.price);
    expect(round(express.total - early.total)).toBe(TARIFF.express.price);
    // Beide Zuschläge tragen sich selbst: Preis über dem eigenen Einstand
    expect(round((short.cost ?? 0) - (early.cost ?? 0))).toBe(TARIFF.shortNotice.cost);
    expect(TARIFF.shortNotice.price).toBeGreaterThan(TARIFF.shortNotice.cost);
  });

  it("zieht die Grenzen genau bei 12 und 24 Stunden", () => {
    expect(leadSurcharge(12 * HOUR - 1)).toBe("express");
    expect(leadSurcharge(12 * HOUR)).toBe("short_notice");
    expect(leadSurcharge(24 * HOUR - 1)).toBe("short_notice");
    expect(leadSurcharge(24 * HOUR)).toBeUndefined();
  });

  it("erhebt den Nachtzuschlag nach der Ortszeit der Abholung", () => {
    const all = [
      ...offersFor(boston(), NOW.getTime()),
      ...offersFor(
        draft("study-hlx-onc-301", "org-charite", "2026-12-10T19:30:00Z"),
        NOW.getTime(),
      ),
    ];
    const hourInBerlin = (iso: string) =>
      Number(
        new Intl.DateTimeFormat("en-GB", {
          timeZone: "Europe/Berlin",
          hour: "2-digit",
          hourCycle: "h23",
        }).format(new Date(iso)),
      );
    expect(all.length).toBeGreaterThan(1);
    for (const offer of all) {
      const hour = hourInBerlin(offer.pickupAt);
      expect(codes(offer).includes("night_pickup")).toBe(hour >= 20 || hour < 6);
    }
  });

  it("gibt Kunden die Kalkulation ohne Einstandskosten", () => {
    const quote = withoutCost(offersFor(boston(), NOW.getTime())[0]!.quote);
    expect("cost" in quote).toBe(false);
    expect(quote.lines.some((line) => "cost" in line)).toBe(false);
    expect(quote.total).toBeGreaterThan(0);
  });
});

describe("Angebote", () => {
  it("nennt die Empfehlung zuerst und kennzeichnet schnellste und günstigste Kette", () => {
    for (const shipment of [boston(), singapore(), draft("study-hlx-vac-118", "org-hcsp")]) {
      const offers = offersFor(shipment, NOW.getTime());
      expect(offers.length).toBeGreaterThan(0);
      expect(offers.length).toBeLessThanOrEqual(MAX_OFFERS);
      expect(offers[0]!.badges).toContain("recommended");
      for (const badge of ["recommended", "fastest", "cheapest"] as const) {
        expect(offers.filter((offer) => offer.badges.includes(badge))).toHaveLength(1);
      }
      const cheapest = offers.find((offer) => offer.badges.includes("cheapest"))!;
      const fastest = offers.find((offer) => offer.badges.includes("fastest"))!;
      for (const offer of offers) {
        expect(offer.quote.total).toBeGreaterThanOrEqual(cheapest.quote.total);
        expect(new Date(offer.plan.eta!).getTime()).toBeGreaterThanOrEqual(
          new Date(fastest.plan.eta!).getTime(),
        );
      }
      expect(new Set(offers.map((offer) => offer.id)).size).toBe(offers.length);
    }
  });

  it("bietet nur Ketten an, deren Haltezeit den Sicherheitspuffer einhält", () => {
    for (const shipment of [boston(), singapore()]) {
      for (const offer of offersFor(shipment, NOW.getTime())) {
        expect(offer.plan.risk).toBe("ok");
        expect(offer.plan.holdMarginMin!).toBeGreaterThanOrEqual(offer.plan.safetyBufferMin);
      }
    }
  });

  it("vergibt stabile Angebotsnummern und findet das Angebot wieder", () => {
    const first = offersFor(boston(), NOW.getTime());
    const second = offersFor(boston(), NOW.getTime());
    expect(second.map((offer) => offer.id)).toEqual(first.map((offer) => offer.id));
    expect(first[0]!.id).toMatch(/^OF-[0-9A-F]{8}$/);
    const last = first[first.length - 1]!;
    expect(findOffer(boston(), NOW.getTime(), last.id)).toMatchObject({
      id: last.id,
      pickupAt: last.pickupAt,
      quote: { total: last.quote.total },
    });
    expect(findOffer(boston(), NOW.getTime(), "OF-00000000")).toBeUndefined();
  });

  it("hält den Preis innerhalb eines Fünf-Minuten-Fensters", () => {
    const start = Math.floor(NOW.getTime() / QUOTE_STEP_MS) * QUOTE_STEP_MS;
    const totals = (at: number) => offersFor(boston(), at).map((offer) => offer.quote.total);
    expect(totals(start + QUOTE_STEP_MS - 1)).toEqual(totals(start));
  });
});

describe("Mehrkosten einer Umplanung", () => {
  it("berechnet Re-Icing am Ziel ohne Umbuchung, wenn die Flüge bleiben", () => {
    const shipment = disrupt(booked("study-hlx-onc-301", "org-charite"), "customs_import");
    const proposal = proposeOptions(shipment, NOW.getTime()).find(
      (item) =>
        item.tags.includes("reicing") &&
        item.itinerary.flights.length === shipment.route!.itinerary.flights.length &&
        item.itinerary.flights.every(
          (flight, index) => flight.dep === shipment.route!.itinerary.flights[index]!.dep,
        ),
    )!;
    expect(proposal).toBeDefined();
    const charge = proposalCharge(shipment, proposal, NOW.toISOString())!;
    expect(charge.lines.map((line) => line.code)).toEqual(["reicing"]);
    expect(charge.total).toBe(TARIFF.reicing.pcm.price);
    expect(charge.version).toBe(2);
  });

  it("berechnet je geändertem Flug eine Umbuchung und schreibt Entfallenes gut", () => {
    const shipment = disrupt(booked("study-hlx-onc-301", "org-charite"), "flight_cancelled");
    const proposals = proposeOptions(shipment, NOW.getTime());
    expect(proposals.length).toBeGreaterThan(0);
    for (const proposal of proposals) {
      const charge = proposalCharge(shipment, proposal, NOW.toISOString())!;
      const rebooking = charge.lines.find((line) => line.code === "rebooking")!;
      expect(rebooking.qty).toBeGreaterThan(0);
      expect(rebooking.amount).toBe(TARIFF.rebooking.price * rebooking.qty!);
      expect(charge.total).toBe(round(charge.lines.reduce((sum, line) => sum + line.amount, 0)));
      // Zeitabhängige Zuschläge der ursprünglichen Abholung bleiben unberührt
      expect(
        charge.lines.some((line) =>
          ["express", "night_pickup", "weekend_pickup"].includes(line.code),
        ),
      ).toBe(false);

      const price = { ...shipment.price!, changes: [charge] };
      expect(currentTotal(price).total).toBe(round(shipment.price!.total + charge.total));
    }
  });

  it("kennt ohne gebuchten Preis keine Mehrkosten", () => {
    const shipment = disrupt(booked("study-hlx-onc-301", "org-charite"), "customs_import");
    const proposal = proposeOptions(shipment, NOW.getTime())[0]!;
    expect(proposalCharge({ ...shipment, price: undefined }, proposal, NOW.toISOString())).toBe(
      undefined,
    );
  });
});
