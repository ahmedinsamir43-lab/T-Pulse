import { describe, expect, it } from "vitest";

import { createShipment } from "./booking";
import { createDisruption } from "./disruptions";
import {
  buildGdpReport,
  dispositionOptions,
  findExcursions,
  hasArrived,
  meanKineticTemperature,
} from "./report";
import { planInitial, planOf } from "./routing";
import { advance } from "./simulation";
import { telemetryAt } from "./telemetry";
import type { Shipment } from "./types";

const NOW = new Date("2026-12-09T20:00:00Z");
const DAY = 24 * 3600_000;

function boston(): Shipment {
  const shipment = createShipment(
    {
      studyId: "study-hlx-onc-301",
      originOrgId: "org-charite",
      readyAt: "2026-12-10T00:00:00Z",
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

/** Spielt die Sendung bis `until` durch und liefert Stand und Bericht. */
function run(shipment: Shipment, until: number) {
  const [after] = advance([shipment], until).shipments;
  const plan = planOf(after!)!;
  const readings = telemetryAt(after!, plan, until).readings;
  return { shipment: after!, plan, readings, report: buildGdpReport(after!, plan, readings) };
}

const series = (values: number[]) =>
  values.map((temperatureC, index) => ({
    recordedAt: new Date(NOW.getTime() + index * 5 * 60_000).toISOString(),
    temperatureC,
  }));

describe("Auswertung der Messreihe", () => {
  it("findet Exkursionen mit Dauer, Grenze und Extremwert", () => {
    const found = findExcursions(series([5, 6, 8.4, 9.1, 8.6, 7.9, 5, 1.5, 1.2, 4, 8.2]), 2, 8);
    expect(found).toEqual([
      expect.objectContaining({
        side: "high",
        peakC: 9.1,
        durationMin: 15,
        limitC: 8,
        ongoing: false,
      }),
      expect.objectContaining({
        side: "low",
        peakC: 1.2,
        durationMin: 10,
        limitC: 2,
        ongoing: false,
      }),
      expect.objectContaining({ side: "high", peakC: 8.2, durationMin: 0, ongoing: true }),
    ]);
    expect(findExcursions(series([2, 5, 8]), 2, 8)).toEqual([]);
  });

  it("gewichtet in der mittleren kinetischen Temperatur warme Phasen stärker", () => {
    expect(meanKineticTemperature([5, 5, 5])).toBeCloseTo(5, 6);
    const values = [2, 2, 2, 20];
    const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
    expect(meanKineticTemperature(values)).toBeGreaterThan(mean);
    expect(meanKineticTemperature(values)).toBeLessThan(20);
  });
});

describe("GDP-Bericht", () => {
  it("ist vor der Zustellung ein Zwischenbericht ohne Empfehlung", () => {
    const shipment = boston();
    const pickup = new Date(shipment.route!.pickupAt).getTime();
    const { report } = run(shipment, pickup + 4 * 3600_000);
    expect(report).toMatchObject({
      kind: "interim",
      assessment: "pending",
      recommendation: "pending",
      status: "in_transit",
    });
    expect(report.timing.deliveryActual).toBeNull();
    expect(report.temperature!.readings).toBeGreaterThan(10);
  });

  it("bestätigt im Normalverlauf die Kühlkette und empfiehlt die Freigabe", () => {
    const shipment = boston();
    const { report, shipment: after } = run(
      shipment,
      new Date(planOf(shipment)!.eta!).getTime() + 60_000,
    );
    expect(hasArrived(after.status)).toBe(true);
    expect(report).toMatchObject({
      kind: "final",
      assessment: "compliant",
      recommendation: "release",
      excursions: [],
      excursionTotalMin: 0,
      unacknowledged: 0,
    });
    expect(report.temperature).toMatchObject({ inRangePct: 100, aboveMin: 0, belowMin: 0 });
    expect(report.temperature!.minC).toBeGreaterThanOrEqual(2);
    expect(report.temperature!.maxC).toBeLessThanOrEqual(8);
    expect(report.temperature!.mktC).toBeGreaterThanOrEqual(report.temperature!.meanC - 0.1);
    expect(report.timing.delayMin).toBe(0);
    expect(report.timing.transitMin).toBeGreaterThan(600);
    expect(report.hold.marginMin).toBeGreaterThan(0);
    expect(report.checksum).toMatch(/^[0-9a-f]{64}$/);
  });

  it("weist nach 24 h Zollbeschau ohne Eingriff die Exkursion aus und empfiehlt Quarantäne", () => {
    const base = boston();
    const disruption = createDisruption(planOf(base)!, "customs_import", [], NOW)!;
    const shipment = { ...base, disruptions: [disruption] };
    const eta = new Date(planOf(shipment)!.eta!).getTime();
    const { report } = run(shipment, eta + 60_000);
    expect(report.assessment).toBe("excursion");
    expect(report.recommendation).toBe("quarantine");
    expect(report.excursions.length).toBeGreaterThan(0);
    expect(report.excursions[0]).toMatchObject({ side: "high", limitC: 8 });
    expect(report.excursionTotalMin).toBeGreaterThan(0);
    expect(report.temperature!.maxC).toBeGreaterThan(8);
    expect(report.temperature!.inRangePct).toBeLessThan(100);
    expect(report.timing.delayMin).toBeGreaterThanOrEqual(DAY / 60_000 - 1);
    expect(report.alerts.map((alert) => alert.type)).toContain("excursion");
    expect(report.unacknowledged).toBeGreaterThan(0);
  });

  it("liefert für denselben Stand dieselbe Prüfsumme und für jede Änderung eine neue", () => {
    const shipment = boston();
    const until = new Date(planOf(shipment)!.eta!).getTime() + 60_000;
    const first = run(shipment, until);
    const second = run(shipment, until);
    expect(second.report.checksum).toBe(first.report.checksum);

    const decided: Shipment = {
      ...first.shipment,
      status: "released",
      dispositions: [
        { decision: "released", at: NOW.toISOString(), by: "QA", role: "sponsor", reason: "ok" },
      ],
    };
    const after = buildGdpReport(decided, first.plan, first.readings);
    expect(after.checksum).not.toBe(first.report.checksum);
    expect(after.kind).toBe("final");
  });
});

describe("Wer entscheidet", () => {
  it("lässt den Sponsor freigeben oder sperren, die Leitstelle nur sperren", () => {
    expect(dispositionOptions("sponsor", "delivered")).toEqual(["released", "quarantined"]);
    expect(dispositionOptions("control", "delivered")).toEqual(["quarantined"]);
    expect(dispositionOptions("site", "delivered")).toEqual([]);
  });

  it("lässt nur den Sponsor eine Sperre aufheben und nichts nach der Freigabe", () => {
    expect(dispositionOptions("sponsor", "quarantined")).toEqual(["released"]);
    expect(dispositionOptions("control", "quarantined")).toEqual([]);
    expect(dispositionOptions("sponsor", "released")).toEqual([]);
    expect(dispositionOptions("sponsor", "in_transit")).toEqual([]);
  });
});
