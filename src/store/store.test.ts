/**
 * Demodatenbestand und Simulationslauf über den Store, wie ihn die Oberfläche benutzt.
 * In der Testumgebung gibt es keinen localStorage; der Zustand lebt nur im Speicher.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { getNode, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { verifyChain } from "@/engine/audit";
import { whereabouts } from "@/engine/progress";
import { planOf } from "@/engine/routing";
import type { Shipment } from "@/engine/types";

import { simMs, useSim } from "./clock";
import { jumpBy, jumpToNextEvent, stepTo } from "./driver";
import { useApp } from "./index";

const app = () => useApp.getState();
const byProtocol = (protocol: string): Shipment => {
  const found = app().shipments.find((item) => getStudy(item.studyId).protocol === protocol);
  if (!found) throw new Error(`keine Sendung zu ${protocol}`);
  return found;
};
const phase = (protocol: string) => {
  const shipment = byProtocol(protocol);
  return whereabouts(planOf(shipment)!, simMs());
};

beforeEach(() => {
  app().resetDemo();
});

describe("Demodaten zum Simulationsbeginn", () => {
  it("beginnen um 02:00 Uhr Berliner Zeit mit sieben Sendungen", () => {
    const start = new Date(simMs());
    expect(
      new Intl.DateTimeFormat("de-DE", {
        timeZone: "Europe/Berlin",
        hour: "2-digit",
        minute: "2-digit",
      }).format(start),
    ).toBe("02:00");
    expect(app().shipments).toHaveLength(7);
    expect(app().simNow).toBe(start.toISOString());
  });

  it("zeigen jede Sendung in einer anderen Phase", () => {
    expect(phase("NVR-IMM-207")).toMatchObject({ phase: "moving" });
    expect(phase("HLX-CGT-220")).toMatchObject({ phase: "ground", nodeId: "nrt" });
    expect(phase("APT-RSP-055")).toMatchObject({ phase: "delivered", nodeId: "site-rpa" });
    expect(phase("NVR-INF-409")).toMatchObject({ phase: "moving" });
    expect(phase("NVR-API-112")).toMatchObject({ phase: "moving" });
    expect(phase("HLX-VAC-118")).toMatchObject({ phase: "ground", nodeId: "gru" });
    expect(phase("HLX-ONC-301")).toMatchObject({ phase: "before_pickup" });

    expect(
      app()
        .shipments.map((item) => item.status)
        .sort(),
    ).toEqual([
      "booked",
      "delivered",
      "in_transit",
      "in_transit",
      "in_transit",
      "in_transit",
      "in_transit",
    ]);
  });

  it("verbinden alle Kontinente, auch ohne Umweg über Europa", () => {
    const continents = (shipment: Shipment) =>
      [orgNode(shipment.originOrgId), orgNode(shipment.destOrgId)].map((node) => node?.country);
    expect(app().shipments.map(continents)).toEqual(
      expect.arrayContaining([
        ["BR", "US"],
        ["ZA", "SG"],
        ["SG", "AU"],
        ["DE", "JP"],
        ["DE", "US"],
        ["DE", "SG"],
      ]),
    );
    const viaDubai = planOf(byProtocol("NVR-INF-409"))!;
    expect(viaDubai.steps.some((step) => getNode(step.fromNodeId).iata === "DXB")).toBe(true);
  });

  it("starten mit lückenloser Hashkette und einer einzigen offenen Warnung", () => {
    // Die zugestellte Sendung nach Sydney wurde in Singapur grob verladen (Schocksensor)
    const alerts = app().shipments.flatMap((item) =>
      (item.alerts ?? []).map((alert) => ({ shipment: item.id, type: alert.type })),
    );
    expect(alerts).toEqual([{ shipment: byProtocol("APT-RSP-055").id, type: "shock" }]);
    expect(verifyChain(app().audit).ok).toBe(true);
    const actions = app().audit.map((entry) => entry.action);
    expect(actions.filter((action) => action === "shipment.pickup")).toHaveLength(6);
    expect(actions.filter((action) => action === "shipment.deliver")).toHaveLength(1);
    // Der Audit Trail liegt in zeitlicher Reihenfolge vor
    const times = app().audit.map((entry) => entry.at);
    expect([...times].sort()).toEqual(times);
  });
});

describe("Simulationslauf", () => {
  it("springt zum nächsten Ereignis und schreibt es in den Audit Trail", () => {
    const before = app().audit.length;
    const start = simMs();
    jumpToNextEvent();
    expect(simMs()).toBeGreaterThan(start);
    // Als Nächstes landet der Wirkstoff in New York
    expect(simMs() - start).toBeLessThan(15 * 60_000);
    jumpBy(60);
    expect(byProtocol("HLX-ONC-301").status).toBe("in_transit");
    expect(app().audit.length).toBeGreaterThan(before);
    expect(app().simNow).toBe(new Date(simMs()).toISOString());
  });

  it("stellt im Normalverlauf alle Sendungen ohne Exkursion zu", () => {
    for (let hour = 0; hour < 40; hour++) stepTo(simMs() + 3600_000);
    expect(app().shipments.every((item) => item.status === "delivered")).toBe(true);
    const types = new Set(
      app().shipments.flatMap((item) => (item.alerts ?? []).map((alert) => alert.type)),
    );
    for (const type of ["predictive_temp", "excursion", "hold_time", "missed_connection"]) {
      expect(types.has(type as never), type).toBe(false);
    }
    expect(verifyChain(app().audit).ok).toBe(true);
    expect(useSim.getState().running).toBe(false);
  });

  it("hält bei einer Warnung an und lässt nur die Leitstelle quittieren", () => {
    const boston = byProtocol("HLX-ONC-301");
    useSim.setState({ running: true });
    expect(app().reportDisruption(boston.id, "customs_import")).toBe(true);
    const open = byProtocol("HLX-ONC-301").alerts ?? [];
    expect(open.map((alert) => alert.type)).toEqual(["hold_time"]);

    // Die Uhr hält bei jeder neuen Warnung an: erst die Beschau mit geöffneter Box, dann der
    // Temperaturtrend, bevor ein Grenzwert verletzt ist
    const stops: string[] = [];
    for (let guard = 0; guard < 8 && !stops.includes("predictive_temp"); guard++) {
      useSim.setState({ running: true, notice: null });
      for (let step = 0; step < 60 * 48 && useSim.getState().running; step++) {
        stepTo(simMs() + 60_000);
      }
      const notice = useSim.getState().notice;
      if (!notice) break;
      expect(notice.shipmentId).toBe(boston.id);
      const alert = byProtocol("HLX-ONC-301").alerts?.find((item) => item.id === notice.alertId);
      stops.push(alert?.type ?? "?");
    }
    expect(stops[stops.length - 1]).toBe("predictive_temp");
    expect(stops).toContain("box_opened");
    const raised = byProtocol("HLX-ONC-301").alerts?.find(
      (alert) => alert.type === "predictive_temp",
    );
    expect(byProtocol("HLX-ONC-301").alerts?.some((alert) => alert.type === "excursion")).toBe(
      false,
    );

    app().setRole("sponsor");
    expect(app().acknowledgeAlert(boston.id, raised!.id, "Sponsor darf nicht quittieren")).toBe(
      false,
    );
    app().setRole("control");
    expect(app().acknowledgeAlert(boston.id, raised!.id, "zu kurz")).toBe(false);
    expect(
      app().acknowledgeAlert(boston.id, raised!.id, "Re-Icing in Boston beauftragt, QA informiert"),
    ).toBe(true);
    const acked = byProtocol("HLX-ONC-301").alerts?.find((alert) => alert.id === raised!.id);
    expect(acked?.ackBy).toContain("Control Tower");
    expect(app().audit[app().audit.length - 1]).toMatchObject({ action: "alert.ack" });
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("wendet Störungen nur an, wo sie zur Phase passen", () => {
    // Hitze auf dem Vorfeld: nur für Sendungen, die gerade am Flughafen stehen
    expect(app().reportDisruption(byProtocol("HLX-VAC-118").id, "tarmac_heat")).toBe(true);
    expect(app().reportDisruption(byProtocol("HLX-VAC-118").id, "tarmac_heat")).toBe(false);
    expect(app().reportDisruption(byProtocol("NVR-IMM-207").id, "tarmac_heat")).toBe(false);
    expect(app().reportDisruption(byProtocol("APT-RSP-055").id, "traffic")).toBe(false);
    app().setRole("site");
    expect(app().reportDisruption(byProtocol("HLX-ONC-301").id, "traffic")).toBe(false);
  });
});
