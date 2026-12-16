import { describe, expect, it, vi } from "vitest";

import { getNode } from "@/data/network";

import { createShipment } from "./booking";
import { createDisruption, type DisruptionPreset } from "./disruptions";
import {
  evaluate,
  planInitial,
  planOf,
  proposeOptions,
  roadLeg,
  routeSummary,
  safetyBufferMin,
} from "./routing";
import { localTime, nextWithinWindow, tzOffsetMin, zonedToUtc } from "./time";
import type { Shipment } from "./types";

vi.mock("@/data/network", async (original) =>
  (await import("@/test/world")).extendNetwork(await original()),
);
vi.mock("@/data/studies", async (original) =>
  (await import("@/test/world")).extendStudies(await original()),
);

const NOW = new Date("2026-12-09T20:00:00Z");

function booked(studyId: string, originOrgId: string, readyAt: string): Shipment {
  const shipment = createShipment(
    {
      studyId,
      originOrgId,
      readyAt,
      kitNumbers: ["KIT-1"],
      subject: { pseudonym: "DE-001-0001" },
      source: "manual",
    },
    [],
    NOW,
    "control",
  );
  return { ...shipment, route: planInitial(shipment) };
}

function disrupt(shipment: Shipment, preset: DisruptionPreset): Shipment {
  const disruption = createDisruption(planOf(shipment)!, preset, shipment.disruptions ?? [], NOW);
  if (!disruption) throw new Error("Kein Ziel für die Störung");
  return { ...shipment, disruptions: [...(shipment.disruptions ?? []), disruption] };
}

const boston = () => booked("study-hlx-onc-301", "org-charite", "2026-12-10T00:00:00Z");
const singapore = () => booked("study-nvr-imm-207", "org-ukf", "2026-12-10T15:00:00Z");
const princeton = () => booked("study-nvr-api-112", "org-hq", "2026-12-10T02:00:00Z");
const minutes = (from: string, to: string) =>
  (new Date(to).getTime() - new Date(from).getTime()) / 60000;

describe("Zeitzonen", () => {
  it("rechnet Ortszeit mit Winter- und Sommerzeit in UTC um", () => {
    expect(new Date(zonedToUtc("Europe/Berlin", 2026, 12, 10, 6, 45)).toISOString()).toBe(
      "2026-12-10T05:45:00.000Z",
    );
    expect(new Date(zonedToUtc("Europe/Berlin", 2026, 7, 10, 6, 45)).toISOString()).toBe(
      "2026-07-10T04:45:00.000Z",
    );
    expect(tzOffsetMin("America/New_York", Date.UTC(2026, 11, 10, 12))).toBe(-300);
    expect(tzOffsetMin("Asia/Singapore", Date.UTC(2026, 11, 10, 12))).toBe(480);
    expect(localTime("Asia/Dubai", Date.UTC(2026, 11, 10, 23, 15))).toMatchObject({
      day: 11,
      hour: 3,
      minute: 15,
    });
  });

  it("legt eine Ankunft außerhalb der Warenannahme auf die nächste Öffnung", () => {
    const tz = "America/New_York";
    const at = (hour: number) => zonedToUtc(tz, 2026, 12, 10, hour, 30);
    expect(nextWithinWindow(tz, at(12), "07:00", "19:00")).toBe(at(12));
    expect(nextWithinWindow(tz, at(5), "07:00", "19:00")).toBe(zonedToUtc(tz, 2026, 12, 10, 7, 0));
    expect(nextWithinWindow(tz, at(21), "07:00", "19:00")).toBe(zonedToUtc(tz, 2026, 12, 11, 7, 0));
  });
});

describe("Erstplanung", () => {
  it("plant Berlin → Boston als Kette aus First Mile, Main Leg und Last Mile", () => {
    const shipment = boston();
    const plan = planOf(shipment)!;
    expect(plan.steps.map((step) => step.kind)).toEqual([
      "road",
      "export",
      "flight",
      "transfer",
      "flight",
      "import",
      "road",
    ]);
    expect(plan.steps.map((step) => step.stage)).toEqual([
      "first_mile",
      "main_leg",
      "main_leg",
      "main_leg",
      "main_leg",
      "main_leg",
      "last_mile",
    ]);
    expect(routeSummary(shipment, plan.itinerary, "Re-Icing")).toBe(
      "Berlin → BER → FRA → BOS → Cambridge, MA",
    );
    expect(plan.risk).toBe("ok");
    expect(plan.issues).toEqual([]);
  });

  it("verkettet die Schritte lückenlos und hält Abfertigungszeiten ein", () => {
    for (const shipment of [boston(), singapore(), princeton()]) {
      const plan = planOf(shipment)!;
      plan.steps.forEach((step, index) => {
        const next = plan.steps[index + 1];
        if (next) expect(next.plannedStart).toBe(step.plannedEnd);
        expect(minutes(step.plannedStart, step.plannedEnd)).toBeGreaterThanOrEqual(
          step.requiredMin,
        );
      });
      expect(plan.pickupAt >= shipment.readyAt).toBe(true);
      expect(plan.eta).toBe(plan.plannedEta);
    }
  });

  it("legt die Abholung passend zum Flug, damit keine Haltezeit am Boden verstreicht", () => {
    const plan = planOf(boston())!;
    const exportStep = plan.steps.find((step) => step.kind === "export")!;
    // Puffer am Flughafen = Abholreserve, nicht mehr
    expect(exportStep.slackMin).toBe(30);
  });

  it("rechnet die Haltezeit ab Abholung und prüft sie gegen den Sicherheitspuffer", () => {
    const shipment = boston();
    const plan = planOf(shipment)!;
    const segment = plan.holdSegments[0]!;
    expect(plan.holdSegments).toHaveLength(1);
    expect(segment.from).toBe(plan.pickupAt);
    expect(segment.usedMin + segment.marginMin).toBe(shipment.holdTimeH * 60);
    expect(plan.holdMarginMin).toBe(segment.marginMin);
    expect(plan.safetyBufferMin).toBe(288);
    expect(safetyBufferMin(24)).toBe(240);
    expect(safetyBufferMin(120)).toBe(720);
  });

  it("stellt nur innerhalb der Warenannahme des Labors zu", () => {
    const plan = planOf(singapore())!;
    const local = localTime("Asia/Singapore", new Date(plan.eta!).getTime());
    expect(local.hour * 60 + local.minute).toBeGreaterThanOrEqual(7 * 60);
    expect(local.hour * 60 + local.minute).toBeLessThanOrEqual(19 * 60);
    expect(plan.deliveryWaitMin).toBeGreaterThan(0);
  });

  it("nutzt ab der Zentrale die vermessene Straßenroute", () => {
    const plan = planOf(princeton())!;
    const first = plan.steps[0]!;
    expect(first.roadRouteId).toBe("hq-fra-sued-a3");
    expect(first.distanceKm).toBe(22.8);
    // 24 min ohne Verkehr × 1,25 + 10 min Übergabe
    expect(first.requiredMin).toBe(40);
    // Stadtroute: 31 min × 1,25, gerundet, + 10 min Übergabe
    expect(roadLeg("hq-frankfurt", "fra-ccs", "hq-fra-sued-stadt").durationMin).toBe(49);
  });

  it("ist deterministisch", () => {
    expect(planOf(boston())).toEqual(planOf(boston()));
  });
});

describe("Störungen", () => {
  it("meldet einen verpassten Anschluss, wenn der Stau den Puffer übersteigt", () => {
    const plan = planOf(disrupt(boston(), "traffic"))!;
    expect(plan.risk).toBe("missed");
    expect(plan.eta).toBeNull();
    expect(plan.issues).toEqual([
      { type: "missed_connection", stepId: plan.steps[2]!.id, shortByMin: 60 },
    ]);
    expect(plan.steps.map((step) => step.status)).toEqual([
      "delayed",
      "delayed",
      "missed",
      "unreachable",
      "unreachable",
      "unreachable",
      "unreachable",
    ]);
  });

  it("fängt eine Flugverspätung auf, solange die Haltezeit reicht", () => {
    const plan = planOf(disrupt(princeton(), "flight_delay_main"))!;
    expect(plan.risk).toBe("ok");
    expect(plan.steps.find((step) => step.kind === "flight")!.delayMin).toBe(180);
    expect(proposeOptions(disrupt(princeton(), "flight_delay_main"))).toEqual([]);
  });

  it("stuft die Kette bei 24 h Zollbeschau als gefährdet ein (48-h-Box)", () => {
    const shipment = disrupt(boston(), "customs_import");
    const plan = planOf(shipment)!;
    expect(plan.risk).toBe("at_risk");
    expect(plan.holdMarginMin).toBeGreaterThanOrEqual(0);
    expect(plan.holdMarginMin).toBeLessThan(plan.safetyBufferMin);
    expect(plan.issues[0]).toMatchObject({ type: "hold_below_buffer" });
  });

  it("lässt die Trockeneis-Sendung mit 120 h Haltezeit dieselbe Zollbeschau überstehen", () => {
    expect(planOf(disrupt(singapore(), "customs_import"))!.risk).toBe("ok");
  });

  it("wertet einen gestrichenen Flug als fehlenden Anschluss", () => {
    const plan = planOf(disrupt(singapore(), "flight_cancelled"))!;
    expect(plan.risk).toBe("missed");
    expect(plan.issues[0]).toMatchObject({ type: "flight_cancelled" });
  });

  it("ignoriert aufgehobene Störungen", () => {
    const shipment = disrupt(boston(), "traffic");
    const cleared = {
      ...shipment,
      disruptions: shipment.disruptions!.map((item) => ({ ...item, clearedAt: NOW.toISOString() })),
    };
    expect(planOf(cleared)!.risk).toBe("ok");
  });
});

describe("Umplanung", () => {
  it("schlägt ohne Gefährdung nichts vor", () => {
    expect(proposeOptions(boston())).toEqual([]);
  });

  it("bietet nach dem Stau den Weg über den Re-Icing-Hub Frankfurt an", () => {
    const shipment = disrupt(boston(), "traffic");
    const options = proposeOptions(shipment);
    expect(options.length).toBeGreaterThanOrEqual(2);
    const hub = options.find((option) => option.tags.includes("reicing"))!;
    expect(hub.itinerary.reicingAt).toEqual(["fra-ccs"]);
    expect(routeSummary(shipment, hub.itinerary, "Re-Icing")).toBe(
      "Berlin → BER → FRA (Re-Icing) → BOS → Cambridge, MA",
    );
    expect(hub.plan.risk).toBe("ok");
    // Abholung ist geschehen und bleibt, das Re-Icing setzt die Haltezeit neu
    expect(hub.pickupAt).toBe(shipment.route!.pickupAt);
    expect(hub.plan.holdSegments).toHaveLength(2);
    expect(hub.plan.holdSegments[0]).toMatchObject({ endsWith: "reicing", nodeId: "fra-ccs" });
    // Ohne Re-Icing reicht die Reserve auf demselben Weg nicht
    const plain = options.find((option) => option.tags.join() === "next_flight")!;
    expect(plain.plan.risk).toBe("at_risk");
  });

  it("bietet einen Ausweichflughafen mit Straßenzustellung an", () => {
    const options = proposeOptions(disrupt(boston(), "traffic"));
    const alternative = options.find((option) => option.tags.includes("alt_airport"))!;
    expect(alternative.itinerary.destAirportId).toBe("jfk");
    expect(alternative.plan.steps.at(-1)).toMatchObject({ fromNodeId: "jfk", kind: "road" });
    expect(alternative.plan.risk).toBe("ok");
  });

  it("ordnet sichere Optionen vor riskante und frühe vor späte", () => {
    const options = proposeOptions(disrupt(boston(), "traffic"));
    const rank = { ok: 0, at_risk: 1, breach: 2, missed: 3 };
    for (let i = 1; i < options.length; i++) {
      const a = options[i - 1]!;
      const b = options[i]!;
      expect(rank[a.plan.risk]).toBeLessThanOrEqual(rank[b.plan.risk]);
      if (a.plan.risk === b.plan.risk) expect(a.plan.eta! <= b.plan.eta!).toBe(true);
    }
    expect(new Set(options.map((option) => option.id)).size).toBe(options.length);
  });

  it("schlägt ab der Zentrale die Ausweichroute durch die Stadt vor und hält den Flug", () => {
    const shipment = disrupt(princeton(), "traffic");
    const original = planOf(princeton())!;
    const options = proposeOptions(shipment);
    const road = options[0]!;
    expect(road.tags).toEqual(["alt_road"]);
    expect(road.itinerary.firstMileRouteId).toBe("hq-fra-sued-stadt");
    expect(road.itinerary.flights).toEqual(original.itinerary.flights);
    expect(road.plan.eta).toBe(original.eta);
    expect(options.some((option) => option.tags.join() === "next_flight")).toBe(true);
  });

  it("lässt bei Zollbeschau am Ziel die Flüge unverändert und setzt auf Re-Icing vor Ort", () => {
    const shipment = disrupt(boston(), "customs_import");
    const options = proposeOptions(shipment);
    expect(options).toHaveLength(1);
    const option = options[0]!;
    expect(option.tags).toEqual(["reicing"]);
    expect(option.itinerary.flights).toEqual(shipment.route!.itinerary.flights);
    expect(option.itinerary.reicingAt).toEqual(["bos"]);
    expect(option.plan.risk).toBe("ok");
    // Re-Icing läuft parallel zur Verwahrung und verzögert die Zustellung nicht
    expect(option.plan.eta).toBe(planOf(shipment)!.eta);
  });

  it("verschiebt bei gestrichenem Flug die Abholung, statt die Box warten zu lassen", () => {
    const shipment = disrupt(singapore(), "flight_cancelled");
    const options = proposeOptions(shipment);
    expect(options.length).toBeGreaterThanOrEqual(2);
    for (const option of options) {
      expect(option.tags).toContain("later_pickup");
      expect(option.pickupAt > shipment.route!.pickupAt).toBe(true);
      expect(option.itinerary.flights.map((flight) => flight.dep)).not.toContain(
        shipment.route!.itinerary.flights[0]!.dep,
      );
    }
    const viaDubai = options.find((option) => option.tags.includes("reroute"))!;
    expect(routeSummary(shipment, viaDubai.itinerary, "Re-Icing")).toBe(
      "Frankfurt am Main → FRA → DXB → SIN → Singapore",
    );
  });

  it("liefert nach Übernahme einer Option wieder eine sichere Kette", () => {
    const shipment = disrupt(boston(), "traffic");
    const option = proposeOptions(shipment)[0]!;
    const rerouted: Shipment = {
      ...shipment,
      route: {
        ...shipment.route!,
        version: 2,
        itinerary: option.itinerary,
        pickupAt: option.pickupAt,
      },
    };
    const plan = planOf(rerouted)!;
    expect(plan.risk).toBe("ok");
    expect(plan.eta).toBe(option.plan.eta);
    expect(proposeOptions(rerouted)).toEqual([]);
    // Der Stau bleibt in der neuen Kette sichtbar
    expect(plan.steps[0]!.delayMin).toBe(90);
  });

  it("bewertet eine Kette ohne Störungen gleich in Soll und Prognose", () => {
    const shipment = boston();
    const plan = evaluate(shipment, shipment.route!.itinerary, shipment.route!.pickupAt);
    expect(plan.steps.every((step) => step.status === "on_time")).toBe(true);
    expect(getNode(plan.itinerary.destAirportId).iata).toBe("BOS");
  });
});
