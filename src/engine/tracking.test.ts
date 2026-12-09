import { describe, expect, it } from "vitest";

import { createShipment } from "./booking";
import { createDisruption } from "./disruptions";
import { planInitial, planOf } from "./routing";
import { advance } from "./simulation";
import { telemetryAt } from "./telemetry";
import { MAX_PATH_POINTS, normalizeBookingNumber, trackingView, trackingViews } from "./tracking";
import type { Shipment } from "./types";

const NOW = new Date("2026-12-09T20:00:00Z");
const HOUR = 3600_000;

function boston(): Shipment {
  const shipment = createShipment(
    {
      studyId: "study-hlx-onc-301",
      originOrgId: "org-charite",
      readyAt: "2026-12-10T00:00:00Z",
      kitNumbers: ["KIT-301-04101"],
      subject: { pseudonym: "DE-001-0142", name: "Erika Mustermann" },
      remarks: "Bitte an der Stationsapotheke abgeben",
      source: "manual",
    },
    [],
    NOW,
    "site",
  );
  return { ...shipment, route: planInitial(shipment) };
}

function viewAt(shipment: Shipment, until: number) {
  const [after] = advance([shipment], until).shipments;
  const plan = planOf(after!)!;
  return trackingView(after!, plan, telemetryAt(after!, plan, until), until);
}

describe("Buchungsnummer", () => {
  it("bringt übliche Schreibweisen in die Normalform", () => {
    expect(normalizeBookingNumber("TP-2026-00003")).toBe("TP-2026-00003");
    expect(normalizeBookingNumber("  tp 2026 00003 ")).toBe("TP-2026-00003");
    expect(normalizeBookingNumber("tp202600003")).toBe("TP-2026-00003");
  });

  it("weist alles andere ab", () => {
    for (const input of ["", "00003", "TP-2026-3", "TP-2026-000031", "XX-2026-00003", "../x"]) {
      expect(normalizeBookingNumber(input)).toBeNull();
    }
  });
});

describe("Sicht der Sendungsverfolgung", () => {
  it("enthält weder Patient noch Studie, Kits, Organisation, Preis oder Logger", () => {
    const shipment = boston();
    const pickup = new Date(planOf(shipment)!.pickupAt).getTime();
    const text = JSON.stringify(viewAt(shipment, pickup + 3 * HOUR));
    for (const secret of [
      "Mustermann",
      "DE-001-0142",
      "KIT-301-04101",
      "HLX-ONC-301",
      "study-hlx-onc-301",
      "org-charite",
      "Charité",
      "Stationsapotheke",
      shipment.loggerDeviceId,
    ]) {
      expect(text).not.toContain(secret);
    }
    const view = JSON.parse(text) as Record<string, unknown>;
    expect(Object.keys(view).sort()).toEqual([
      "asOf",
      "bookingNumber",
      "delayMin",
      "deliveredAt",
      "destination",
      "eta",
      "milestones",
      "origin",
      "pickupAt",
      "plannedEta",
      "position",
      "status",
      "steps",
      "temperature",
    ]);
  });

  it("zeigt vor der Abholung den Abholort und noch keine Messwerte", () => {
    const shipment = boston();
    const view = viewAt(shipment, NOW.getTime() + HOUR);
    expect(view.bookingNumber).toBe(shipment.id);
    expect(view.position.phase).toBe("before_pickup");
    expect(view.origin.city).toBe("Berlin");
    expect(view.destination.city).toBe("Cambridge, MA");
    expect(view.temperature.state).toBe("pending");
    expect(view.temperature.lastC).toBeNull();
    expect(view.milestones[0]).toMatchObject({ kind: "booked", state: "done" });
    expect(view.delayMin).toBe(0);
  });

  it("meldet unterwegs Position, laufenden Schritt und den letzten Messwert", () => {
    const shipment = boston();
    const plan = planOf(shipment)!;
    const flight = plan.steps.find((step) => step.kind === "flight")!;
    const mid = (new Date(flight.start!).getTime() + new Date(flight.end!).getTime()) / 2;
    const view = viewAt(shipment, mid);
    expect(view.status).toBe("in_transit");
    expect(view.position.phase).toBe("moving");
    expect(view.steps[view.position.stepIndex]).toMatchObject({
      kind: "flight",
      state: "active",
      flightNo: flight.flightNo,
    });
    expect(view.temperature.state).toBe("ok");
    expect(view.temperature.lastC).toBeGreaterThanOrEqual(2);
    expect(view.temperature.lastC).toBeLessThanOrEqual(8);
    expect(view.temperature.flightMode).toBe(true);
  });

  it("dünnt Linienzüge aus und behält Anfang und Ende", () => {
    const shipment = boston();
    const view = viewAt(shipment, NOW.getTime());
    const legs = view.steps.filter((step) => step.path);
    expect(legs.length).toBeGreaterThan(0);
    for (const step of legs) {
      expect(step.path!.length).toBeGreaterThan(1);
      expect(step.path!.length).toBeLessThanOrEqual(MAX_PATH_POINTS);
    }
    const first = legs[0]!.path![0]!;
    expect(first[0]).toBeCloseTo(view.origin.lat, 3);
    expect(first[1]).toBeCloseTo(view.origin.lng, 3);
    const lastLeg = legs[legs.length - 1]!.path!;
    expect(lastLeg[lastLeg.length - 1]![0]).toBeCloseTo(view.destination.lat, 3);
  });

  it("zeigt nach der Zustellung Zielort, Ist-Zeit und volle Meilensteine", () => {
    const shipment = boston();
    const eta = new Date(planOf(shipment)!.eta!).getTime();
    const view = viewAt(shipment, eta + HOUR);
    expect(view.status).toBe("delivered");
    expect(view.position.phase).toBe("delivered");
    expect(view.deliveredAt).not.toBeNull();
    expect(view.milestones.every((item) => item.state === "done")).toBe(true);
  });

  it("weist nach einer Zollbeschau Verspätung und Temperaturabweichung aus", () => {
    const base = boston();
    const disruption = createDisruption(planOf(base)!, "customs_import", [], NOW)!;
    const shipment = { ...base, disruptions: [disruption] };
    const eta = new Date(planOf(shipment)!.eta!).getTime();
    const view = viewAt(shipment, eta + 60_000);
    expect(view.delayMin).toBeGreaterThanOrEqual(24 * 60 - 1);
    expect(new Date(view.eta!).getTime()).toBeGreaterThan(new Date(view.plannedEta).getTime());
    expect(view.temperature.state).toBe("excursion");
  });

  it("liefert Sichten für alle Sendungen, neueste zuerst", () => {
    const first = boston();
    const second = { ...boston(), id: "TP-2026-00002", createdAt: "2026-12-09T21:00:00.000Z" };
    const views = trackingViews([first, second], NOW.getTime() + 2 * HOUR);
    expect(views.map((view) => view.bookingNumber)).toEqual(["TP-2026-00002", first.id]);
  });
});
