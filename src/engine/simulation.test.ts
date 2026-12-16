/**
 * Live-Simulation: Fortschritt, Telemetrie, Warnungen und zeitabhängige Umplanung.
 * Bezugszeit ist ein fester Tag, damit Flugplan und Zeitzonen reproduzierbar sind.
 */
import { describe, expect, it, vi } from "vitest";

import { getNode } from "@/data/network";
import { STUDIES } from "@/data/studies";

import { planAlerts, telemetryAlerts } from "./alerts";
import { createShipment } from "./booking";
import { createDisruption, presetTarget, type DisruptionPreset } from "./disruptions";
import { milestones, nextEventAfter, stepState, whereabouts } from "./progress";
import { projectShipment } from "./rbac";
import { planInitial, planOf, proposeOptions } from "./routing";
import { advance, clearable } from "./simulation";
import { RECONNECT_MIN, simulateLogger, telemetryAt } from "./telemetry";
import type { PlanStep, RoutePlan, Session, Shipment } from "./types";

vi.mock("@/data/network", async (original) =>
  (await import("@/test/world")).extendNetwork(await original()),
);
vi.mock("@/data/studies", async (original) =>
  (await import("@/test/world")).extendStudies(await original()),
);

const T0 = new Date("2026-12-10T01:00:00Z").getTime();
const H = 3600_000;
const MIN = 60_000;
const at = (value: string | null) => new Date(value ?? Number.NaN).getTime();

function booked(studyId: string, originOrgId: string, bookH = -6, readyH = 0): Shipment {
  const shipment = createShipment(
    {
      studyId,
      originOrgId,
      readyAt: new Date(T0 + readyH * H).toISOString(),
      kitNumbers: ["KIT-1"],
      subject: { pseudonym: "XX-001-0001", name: "Test Person" },
      source: "manual",
    },
    [],
    new Date(T0 + bookH * H),
    "control",
  );
  return { ...shipment, route: planInitial(shipment) };
}

const berlinBoston = () => booked("study-hlx-onc-301", "org-charite");
const plan = (shipment: Shipment): RoutePlan => {
  const result = planOf(shipment);
  if (!result) throw new Error("kein Plan");
  return result;
};
const step = (route: RoutePlan, kind: PlanStep["kind"], index = 0): PlanStep => {
  const found = route.steps.filter((item) => item.kind === kind)[index];
  if (!found) throw new Error(`kein Schritt ${kind}`);
  return found;
};
const mid = (item: PlanStep) => (at(item.start) + at(item.end)) / 2;

function disrupt(shipment: Shipment, preset: DisruptionPreset, now: number): Shipment {
  const disruption = createDisruption(
    plan(shipment),
    preset,
    shipment.disruptions ?? [],
    new Date(now),
  );
  if (!disruption) throw new Error(`Störung ${preset} nicht anwendbar`);
  return { ...shipment, disruptions: [...(shipment.disruptions ?? []), disruption] };
}

/** Alle Warnungen, die der Logger bis `until` ausgelöst hätte. */
function alertsUntil(shipment: Shipment, until: number) {
  const route = plan(shipment);
  return telemetryAlerts(shipment, route, telemetryAt(shipment, route, until).readings);
}

describe("Fortschritt entlang der Kette", () => {
  const shipment = berlinBoston();
  const route = plan(shipment);
  const pickup = at(route.pickupAt);
  const eta = at(route.eta);

  it("ordnet Schritte der Zeit zu", () => {
    const flight = step(route, "flight");
    expect(stepState(flight, at(flight.start) - MIN)).toBe("pending");
    expect(stepState(flight, mid(flight))).toBe("active");
    expect(stepState(flight, at(flight.end) + MIN)).toBe("done");
  });

  it("kennt den Aufenthaltsort vor der Abholung, im Flug und nach der Zustellung", () => {
    expect(whereabouts(route, pickup - MIN).phase).toBe("before_pickup");
    const longHaul = step(route, "flight", 1);
    const inFlight = whereabouts(route, mid(longHaul));
    expect(inFlight.phase).toBe("moving");
    // Über dem Atlantik: zwischen Frankfurt und Boston
    expect(inFlight.lng).toBeLessThan(getNode("fra-ccs").lng);
    expect(inFlight.lng).toBeGreaterThan(getNode("bos").lng);
    const customs = step(route, "import");
    expect(whereabouts(route, mid(customs))).toMatchObject({ phase: "ground", nodeId: "bos" });
    expect(whereabouts(route, eta + MIN)).toMatchObject({
      phase: "delivered",
      nodeId: "lab-boston",
    });
  });

  it("liefert Meilensteine von der Buchung bis zur Zustellung", () => {
    const before = milestones(shipment, route, pickup - MIN);
    expect(before[0]).toMatchObject({ kind: "booked", state: "done" });
    expect(before[1]).toMatchObject({ kind: "pickup", state: "next" });
    expect(before.map((item) => item.kind)).toContain("hub");
    expect(before[before.length - 1]).toMatchObject({ kind: "delivered", state: "pending" });
    const after = milestones(shipment, route, eta + MIN);
    expect(after.every((item) => item.state === "done")).toBe(true);
  });

  it("zeigt Verspätungen am Meilenstein", () => {
    const late = plan(disrupt(shipment, "customs_import", pickup + H));
    const cleared = milestones(shipment, late, pickup + H).find((item) => item.kind === "cleared");
    expect(cleared?.delayMin).toBe(1440);
  });

  it("findet das nächste Ereignis", () => {
    expect(nextEventAfter([route], pickup - H)).toBe(pickup);
    expect(nextEventAfter([route], pickup)).toBe(at(route.steps[0]!.end));
    expect(nextEventAfter([route], eta)).toBeUndefined();
  });
});

describe("Telemetrie des Datenloggers", () => {
  const shipment = berlinBoston();
  const route = plan(shipment);
  const pickup = at(route.pickupAt);
  const eta = at(route.eta);

  it("ist deterministisch und kausal", () => {
    const early = simulateLogger(shipment, route, pickup + 6 * H).readings;
    const again = simulateLogger(shipment, route, pickup + 6 * H).readings;
    const late = simulateLogger(shipment, route, eta).readings;
    expect(again).toEqual(early);
    expect(early.length).toBeGreaterThan(50);
    // Spätere Ereignisse ändern keine früheren Messwerte
    expect(late.slice(0, early.length)).toEqual(early);
  });

  it("bleibt im Normalverlauf im Sollbereich", () => {
    const values = simulateLogger(shipment, route, eta).readings.map((r) => r.temperatureC);
    expect(Math.min(...values)).toBeGreaterThan(shipment.minC + 1);
    expect(Math.max(...values)).toBeLessThan(shipment.maxC - 1);
    expect(alertsUntil(shipment, eta + H)).toEqual([]);
  });

  it("hält Trockeneis-Sendungen bei rund −75 °C", () => {
    const frozen = booked("study-nvr-inf-409", "org-cmjah", -20, -12);
    const frozenPlan = plan(frozen);
    const values = simulateLogger(frozen, frozenPlan, at(frozenPlan.eta)).readings.map(
      (r) => r.temperatureC,
    );
    expect(Math.max(...values)).toBeLessThan(-70);
    expect(Math.min(...values)).toBeGreaterThan(-80);
  });

  it("puffert im Flugmodus und überträgt nach der Landung", () => {
    const flight = step(route, "flight", 1);
    const during = telemetryAt(shipment, route, mid(flight));
    expect(during.flightMode).toBe(true);
    expect(during.buffered).toBeGreaterThan(10);
    // Empfangen ist nur, was vor dem Abflug gesendet wurde
    expect(during.readings.every((r) => at(r.recordedAt) <= at(flight.start))).toBe(true);
    expect(during.readings.every((r) => at(r.receivedAt) <= mid(flight))).toBe(true);

    const landed = telemetryAt(shipment, route, at(flight.end) + (RECONNECT_MIN + 20) * MIN);
    expect(landed.flightMode).toBe(false);
    expect(landed.buffered).toBeLessThan(5);
    const inFlight = landed.readings.filter(
      (r) => at(r.recordedAt) > at(flight.start) && at(r.recordedAt) < at(flight.end),
    );
    expect(inFlight.length).toBeGreaterThan(10);
    expect(inFlight.every((r) => at(r.receivedAt) >= at(flight.end))).toBe(true);
  });

  it("liest bei der Zustellung alles aus", () => {
    const final = telemetryAt(shipment, route, eta + H);
    expect(final.buffered).toBe(0);
    expect(final.readings.length).toBe(simulateLogger(shipment, route, eta).readings.length);
  });
});

describe("Warnungen", () => {
  it("warnt bei Hitze auf dem Vorfeld, bevor ein Grenzwert verletzt ist", () => {
    const shipment = berlinBoston();
    const ground = step(plan(shipment), "export");
    const hot = disrupt(shipment, "tarmac_heat", at(ground.start) + 20 * MIN);
    // Die Hitze verzögert nichts
    expect(plan(hot).eta).toBe(plan(shipment).eta);
    const alerts = alertsUntil(hot, at(plan(hot).eta) + H);
    const predictive = alerts.find((alert) => alert.type === "predictive_temp");
    expect(predictive).toMatchObject({ severity: "warning" });
    expect(predictive?.data.side).toBe("high");
    expect(at(predictive!.at)).toBeLessThan(at(ground.start) + 20 * MIN + 45 * MIN);
    expect(alerts.some((alert) => alert.type === "excursion")).toBe(false);
  });

  it("sagt die Exkursion nach 24 h Zollbeschau voraus und meldet sie dann", () => {
    const shipment = berlinBoston();
    const reportedAt = at(plan(shipment).pickupAt) + 2 * H;
    const held = disrupt(shipment, "customs_import", reportedAt);
    const heldPlan = plan(held);
    expect(heldPlan.risk).toBe("at_risk");
    expect(planAlerts(heldPlan, reportedAt).map((alert) => alert.id)).toEqual([
      "plan:hold:at_risk",
    ]);

    const alerts = alertsUntil(held, at(heldPlan.eta) + H);
    const predictive = alerts.find((alert) => alert.type === "predictive_temp");
    const excursion = alerts.find((alert) => alert.type === "excursion");
    expect(predictive).toBeDefined();
    expect(excursion).toMatchObject({ severity: "critical" });
    expect(Number(excursion?.data.peakC)).toBeGreaterThan(held.maxC);
    // Die Vorwarnung kommt mindestens eine halbe Stunde vor der Exkursion
    expect(at(excursion!.at) - at(predictive!.at)).toBeGreaterThanOrEqual(30 * MIN);
  });

  it("verhindert die Exkursion mit Re-Icing am Zielflughafen", () => {
    const shipment = berlinBoston();
    const reportedAt = at(plan(shipment).pickupAt) + 2 * H;
    const held = disrupt(shipment, "customs_import", reportedAt);
    const option = proposeOptions(held, reportedAt).find((item) => item.tags.includes("reicing"));
    expect(option?.plan.risk).toBe("ok");
    const rescued: Shipment = {
      ...held,
      route: { ...held.route!, itinerary: option!.itinerary, pickupAt: option!.pickupAt },
    };
    const alerts = alertsUntil(rescued, at(plan(rescued).eta) + H);
    expect(alerts.filter((alert) => alert.severity === "critical")).toEqual([]);
    // Das Öffnen der Box an der Station ist ein Hinweis, keine Warnung
    expect(alerts.find((alert) => alert.type === "box_opened")).toMatchObject({
      severity: "info",
    });
  });
});

describe("Fortschreiben der Sendungen", () => {
  it("wechselt den Status mit Abholung und Zustellung", () => {
    const shipment = berlinBoston();
    const route = plan(shipment);
    const pickup = at(route.pickupAt);
    const eta = at(route.eta);

    const idle = advance([shipment], pickup - MIN);
    expect(idle.changed).toBe(false);
    expect(idle.events).toEqual([]);

    const moving = advance([shipment], pickup + MIN);
    expect(moving.shipments[0]).toMatchObject({ status: "in_transit", pickedUpAt: route.pickupAt });
    expect(moving.events.map((event) => event.kind)).toEqual(["pickup"]);
    // Erneutes Fortschreiben auf dieselbe Zeit erzeugt nichts Neues
    expect(advance(moving.shipments, pickup + MIN).events).toEqual([]);

    const done = advance(moving.shipments, eta);
    expect(done.shipments[0]).toMatchObject({ status: "delivered", deliveredAt: route.eta });
    const delivery = done.events.find((event) => event.kind === "deliver");
    expect(delivery?.kind === "deliver" && delivery.summary).toMatchObject({
      excursions: 0,
      delayMin: 0,
    });
    expect(advance(done.shipments, eta + H).changed).toBe(false);
  });

  it("holt in einem Sprung alles in zeitlicher Reihenfolge nach", () => {
    const shipment = berlinBoston();
    const held = disrupt(shipment, "customs_import", T0);
    // Die Meldung der Störung schreibt sofort fort; die Haltezeit-Warnung entsteht dabei
    const reported = advance([held], T0);
    expect(reported.events.map((event) => event.kind === "alert" && event.alert.type)).toEqual([
      "hold_time",
    ]);
    const result = advance(reported.shipments, at(plan(held).eta) + H);
    const kinds = result.events.map((event) => event.kind);
    expect(kinds[0]).toBe("pickup");
    expect(kinds[kinds.length - 1]).toBe("deliver");
    const times = result.events.map((event) => event.at);
    expect([...times].sort()).toEqual(times);
    const types = (result.shipments[0]?.alerts ?? []).map((alert) => alert.type);
    expect(types).toContain("hold_time");
    expect(types).toContain("predictive_temp");
    expect(types).toContain("excursion");
    // Mit der Zustellung ist jede Warnung beendet
    expect(result.shipments[0]?.alerts?.every((alert) => alert.endedAt !== undefined)).toBe(true);
  });
});

describe("Störungen und Umplanung in laufender Kette", () => {
  const shipment = berlinBoston();
  const route = plan(shipment);
  const pickup = at(route.pickupAt);

  it("richtet Störfälle auf den Abschnitt, der gerade ansteht", () => {
    const firstMile = step(route, "road", 0);
    const lastMile = step(route, "road", 1);
    expect(presetTarget(route, "traffic", pickup - H)).toBe(firstMile.id);
    expect(presetTarget(route, "traffic", at(firstMile.end) + MIN)).toBe(lastMile.id);

    const ground = step(route, "export");
    expect(presetTarget(route, "tarmac_heat", pickup - H)).toBeUndefined();
    expect(presetTarget(route, "tarmac_heat", mid(ground))).toBe(ground.id);
    expect(presetTarget(route, "tarmac_heat", mid(step(route, "flight")))).toBeUndefined();

    const [feeder, longHaul] = [step(route, "flight", 0), step(route, "flight", 1)];
    expect(presetTarget(route, "flight_cancelled", pickup)).toBe(feeder.id);
    expect(presetTarget(route, "flight_cancelled", mid(feeder))).toBe(longHaul.id);
    expect(presetTarget(route, "flight_cancelled", mid(longHaul))).toBeUndefined();
  });

  it("ändert bei der Umplanung nichts, was schon geschehen ist", () => {
    const feeder = step(route, "flight", 0);
    const now = mid(feeder);
    const cancelled = disrupt(shipment, "flight_cancelled", now);
    expect(plan(cancelled).risk).toBe("missed");
    const options = proposeOptions(cancelled, now);
    expect(options.length).toBeGreaterThan(0);
    for (const option of options) {
      // Abholung und der bereits fliegende Zubringer bleiben, wie sie waren
      expect(option.pickupAt).toBe(route.pickupAt);
      expect(option.itinerary.flights[0]).toEqual(route.itinerary.flights[0]);
      const onward = option.itinerary.flights[1];
      expect(at(onward!.dep)).toBeGreaterThan(now);
      expect(option.plan.risk).not.toBe("missed");
    }
  });

  it("hebt Störungen nur auf, solange das die Vergangenheit nicht ändert", () => {
    const firstMile = step(route, "road", 0);
    const jammed = disrupt(shipment, "traffic", pickup - H);
    const jam = jammed.disruptions![0]!;
    expect(clearable(jammed, jam, pickup)).toBe(true);
    // Ohne Stau wäre der Abschnitt bereits beendet: Aufheben schriebe Geschichte um
    expect(clearable(jammed, jam, at(firstMile.end) + 30 * MIN)).toBe(false);

    const ground = step(route, "export");
    const hot = disrupt(shipment, "tarmac_heat", at(ground.start));
    const heat = hot.disruptions![0]!;
    expect(clearable(hot, heat, at(ground.start) + 10 * MIN)).toBe(true);
    expect(clearable(hot, heat, at(ground.start) + 60 * MIN)).toBe(false);
  });
});

describe("Weltweite Relationen", () => {
  it("plant jede Studie von jedem Versender sicher", () => {
    for (const study of STUDIES) {
      for (const origin of study.originOrgIds) {
        const route = plan(booked(study.id, origin));
        expect(route.risk, `${study.protocol} ab ${origin}`).toBe("ok");
        expect(route.eta).not.toBeNull();
      }
    }
  });

  it("führt São Paulo → Miami ohne Umweg über Europa", () => {
    const route = plan(booked("study-hlx-vac-118", "org-hcsp"));
    const countries = new Set(
      route.steps
        .flatMap((item) => [item.fromNodeId, item.toNodeId])
        .map((id) => getNode(id).country),
    );
    expect([...countries].sort()).toEqual(["BR", "US"]);
    expect(route.itinerary.flights).toHaveLength(1);
  });

  it("bietet bei gestrichenem Direktflug den Weg über Bogotá oder den nächsten Flug an", () => {
    const shipment = booked("study-hlx-vac-118", "org-hcsp");
    const now = at(plan(shipment).pickupAt) - 6 * H;
    const options = proposeOptions(disrupt(shipment, "flight_cancelled", now), now);
    expect(options.length).toBeGreaterThan(0);
    expect(options.every((option) => option.plan.risk !== "missed")).toBe(true);
  });

  it("lädt Johannesburg → Singapur in Dubai um oder fliegt direkt", () => {
    const route = plan(booked("study-nvr-inf-409", "org-cmjah", -20, -12));
    expect(route.itinerary.flights).toHaveLength(2);
    expect(route.steps.some((item) => item.kind === "transfer" && item.fromNodeId === "dxb")).toBe(
      true,
    );
  });
});

describe("Sicht der Kunden auf das Live-Tracking", () => {
  const inbound = booked("study-apt-rsp-055", "org-depot-sin");
  const samples = berlinBoston();
  const session = (patch: Partial<Session>): Session => ({
    role: "site",
    siteOrgId: "org-charite",
    sponsorOrgId: "org-helix",
    ...patch,
  });

  it("zeigt dem empfangenden Zentrum seine Zugänge", () => {
    expect(projectShipment(session({ siteOrgId: "org-rpa" }), inbound)?.id).toBe(inbound.id);
    expect(projectShipment(session({ siteOrgId: "org-charite" }), inbound)).toBeUndefined();
  });

  it("zeigt dem Sponsor nur eigene Studien und nie den Klartextnamen", () => {
    const own = projectShipment(session({ role: "sponsor" }), samples);
    expect(own?.subject).toEqual({ pseudonym: "XX-001-0001" });
    expect(
      projectShipment(session({ role: "sponsor", sponsorOrgId: "org-aurora" }), samples),
    ).toBeUndefined();
    expect(projectShipment(session({ siteOrgId: "org-charite" }), samples)?.subject?.name).toBe(
      "Test Person",
    );
  });
});

describe("Eingriff nach der Vorwarnung", () => {
  it("fängt die Kette mit sofortigem Re-Icing noch ab", () => {
    const shipment = berlinBoston();
    const reportedAt = at(plan(shipment).pickupAt) + 2 * H;
    const held = disrupt(shipment, "customs_import", reportedAt);
    const warning = alertsUntil(held, at(plan(held).eta)).find(
      (alert) => alert.type === "predictive_temp",
    );
    // Die Leitstelle reagiert fünf Minuten nach der Vorwarnung
    const now = at(warning!.at) + 5 * MIN;
    const option = proposeOptions(held, now).find((item) => item.tags.includes("reicing"));
    expect(option).toBeDefined();
    const rescued: Shipment = {
      ...held,
      route: { ...held.route!, itinerary: option!.itinerary, pickupAt: option!.pickupAt },
    };
    const alerts = alertsUntil(rescued, at(plan(rescued).eta) + H);
    expect(alerts.some((alert) => alert.type === "excursion")).toBe(false);
    // Bis zum Eingriff bleibt die Vorwarnung dieselbe: die Vergangenheit ändert sich nicht
    expect(alerts.find((alert) => alert.type === "predictive_temp")?.at).toBe(warning!.at);
    const values = telemetryAt(rescued, plan(rescued), at(plan(rescued).eta)).readings.map(
      (reading) => reading.temperatureC,
    );
    expect(Math.max(...values)).toBeLessThan(rescued.maxC);
  });
});
