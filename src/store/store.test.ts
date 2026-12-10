/**
 * Demodatenbestand und Simulationslauf über den Store, wie ihn die Oberfläche benutzt.
 * In der Testumgebung gibt es keinen localStorage; der Zustand lebt nur im Speicher.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { getNode, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { verifyChain } from "@/engine/audit";
import { draftShipment } from "@/engine/booking";
import { offersFor, proposalCharge } from "@/engine/offers";
import { currentTotal } from "@/engine/pricing";
import { whereabouts } from "@/engine/progress";
import { visibleShipments } from "@/engine/rbac";
import { planOf, proposeOptions } from "@/engine/routing";
import type { Shipment } from "@/engine/types";
import type { MobileOrder } from "@/integrations/mobileOrders";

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

  // Der Test spielt rund 44 Stunden Minute für Minute durch (über 2 600 Schritte) und braucht
  // dafür mehrere Sekunden; auf einem langsamen Rechner reicht die Vorgabe von 5 s nicht.
  it(
    "hält bei einer Warnung an und lässt nur die Leitstelle quittieren",
    { timeout: 30_000 },
    () => {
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
        app().acknowledgeAlert(
          boston.id,
          raised!.id,
          "Re-Icing in Boston beauftragt, QA informiert",
        ),
      ).toBe(true);
      const acked = byProtocol("HLX-ONC-301").alerts?.find((alert) => alert.id === raised!.id);
      expect(acked?.ackBy).toContain("Control Tower");
      expect(app().audit[app().audit.length - 1]).toMatchObject({ action: "alert.ack" });
      expect(verifyChain(app().audit).ok).toBe(true);
    },
  );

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

describe("Preise, Angebote und Buchung", () => {
  const READY_IN_H = 6;
  const readyAt = () => new Date(simMs() + READY_IN_H * 3600_000).toISOString();
  const draftFor = (studyId: string, originOrgId: string) =>
    draftShipment(studyId, originOrgId, readyAt(), new Date(simMs()));
  const input = (offerId?: string) => ({
    studyId: "study-hlx-onc-301",
    originOrgId: "org-charite",
    readyAt: readyAt(),
    kitNumbers: ["KIT-301-09001"],
    subject: { pseudonym: "DE-001-0142" },
    source: "manual" as const,
    offerId,
  });

  it("weist für jede Sendung des Bestands einen Preis aus", () => {
    for (const shipment of app().shipments) {
      expect(shipment.price?.total).toBeGreaterThan(500);
      expect(shipment.price?.cost).toBeLessThan(shipment.price!.total);
      expect(shipment.price?.offerId).toMatch(/^OF-/);
    }
  });

  it("zeigt Kunden den Preis, die Einstandskosten aber nur der Leitstelle", () => {
    const { shipments } = app();
    const helix = visibleShipments(
      { role: "sponsor", siteOrgId: "org-charite", sponsorOrgId: "org-helix" },
      shipments,
    );
    const site = visibleShipments(
      { role: "site", siteOrgId: "org-charite", sponsorOrgId: "org-helix" },
      shipments,
    );
    expect(helix.length).toBeGreaterThan(0);
    expect(site.length).toBeGreaterThan(0);
    for (const shipment of [...helix, ...site]) {
      expect(shipment.price?.total).toBeGreaterThan(0);
      expect(JSON.stringify(shipment.price)).not.toContain('"cost"');
    }
    const control = visibleShipments(
      { role: "control", siteOrgId: "org-charite", sponsorOrgId: "org-helix" },
      shipments,
    );
    expect(control.every((shipment) => shipment.price?.cost !== undefined)).toBe(true);
  });

  it("bucht genau das gewählte Angebot zum angezeigten Preis", () => {
    app().setRole("site");
    const offers = offersFor(draftFor("study-hlx-onc-301", "org-charite"), simMs());
    const chosen = offers[offers.length - 1]!;
    expect(offers.length).toBeGreaterThan(1);

    const result = app().book(input(chosen.id), "Planmäßiger Versand gemäß Prüfplan");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.shipment.price).toMatchObject({
      offerId: chosen.id,
      total: chosen.quote.total,
      tariffId: "DEMO-2026-1",
    });
    expect(result.shipment.route).toMatchObject({
      pickupAt: chosen.pickupAt,
      itinerary: chosen.itinerary,
    });
    const entry = app().audit.find(
      (item) => item.action === "shipment.book" && item.entityId === result.shipment.id,
    );
    expect(entry?.details).toMatchObject({ offer: chosen.id, priceNet: chosen.quote.total });
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("bucht ohne Auswahl die Empfehlung und lehnt unbekannte Angebote ab", () => {
    app().setRole("site");
    const recommended = offersFor(draftFor("study-hlx-onc-301", "org-charite"), simMs())[0]!;
    const count = app().shipments.length;
    expect(app().book(input("OF-00000000"), "Planmäßiger Versand")).toEqual({
      ok: false,
      errors: ["offer_unavailable"],
    });
    expect(app().shipments).toHaveLength(count);

    const result = app().book(input(), "Planmäßiger Versand");
    expect(result.ok && result.shipment.price?.offerId).toBe(recommended.id);
  });

  it("lässt den Sponsor für eigene Studien buchen, aber nicht eingreifen", () => {
    app().setRole("sponsor");
    const own = app().book(input(), "Buchung durch den Sponsor");
    expect(own.ok).toBe(true);
    if (!own.ok) return;
    // Der Sponsor kennt nur das Pseudonym
    expect(own.shipment.subject).toEqual({ pseudonym: "DE-001-0142" });

    expect(
      app().book(
        { ...input(), studyId: "study-nvr-imm-207", originOrgId: "org-ukf" },
        "Fremde Studie",
      ),
    ).toEqual({ ok: false, errors: ["forbidden"] });
    expect(app().reportDisruption(own.shipment.id, "traffic")).toBe(false);
    expect(app().cancel(own.shipment.id, "Sponsor darf nicht stornieren")).toBe(false);
  });

  it("weist die Mehrkosten einer Umplanung am Auftrag und im Audit Trail aus", () => {
    const boston = byProtocol("HLX-ONC-301");
    expect(app().reportDisruption(boston.id, "customs_import")).toBe(true);
    const disrupted = byProtocol("HLX-ONC-301");
    const proposal = proposeOptions(disrupted, simMs())[0]!;
    const expected = proposalCharge(disrupted, proposal, new Date(simMs()).toISOString())!;
    expect(expected.total).toBeGreaterThan(0);

    expect(
      app().acceptProposal(boston.id, proposal.id, "Re-Icing in Boston, Kunde ist informiert"),
    ).toBe(true);
    const after = byProtocol("HLX-ONC-301");
    expect(after.price?.changes).toHaveLength(1);
    expect(after.price?.changes?.[0]).toMatchObject({ version: 2, total: expected.total });
    expect(after.price?.total).toBe(boston.price?.total);
    expect(currentTotal(after.price!).total).toBeCloseTo(boston.price!.total + expected.total, 2);
    const entry = [...app().audit].reverse().find((item) => item.action === "route.reroute");
    expect(entry?.details).toMatchObject({ priceDelta: expected.total });
  });
});

describe("Freigabe und Quarantäne nach der Zustellung", () => {
  const sydney = () => byProtocol("APT-RSP-055");

  it("lässt die Leitstelle sperren, aber nicht freigeben", () => {
    expect(sydney().status).toBe("delivered");
    expect(app().decideDisposition(sydney().id, "released", "Leitstelle gibt nicht frei")).toBe(
      false,
    );
    expect(app().decideDisposition(sydney().id, "quarantined", "zu kurz")).toBe(false);
    expect(
      app().decideDisposition(sydney().id, "quarantined", "Schockereignis beim Umschlag, QA prüft"),
    ).toBe(true);
    expect(sydney()).toMatchObject({
      status: "quarantined",
      dispositions: [{ decision: "quarantined", role: "control" }],
    });
    expect(app().audit[app().audit.length - 1]).toMatchObject({
      action: "shipment.quarantine",
      details: { previousStatus: "delivered", excursions: 0 },
    });
    // Eine gesperrte Sendung kann die Leitstelle nicht erneut entscheiden
    expect(app().decideDisposition(sydney().id, "quarantined", "noch einmal sperren")).toBe(false);
  });

  it("lässt nur den Sponsor der Studie freigeben und vermerkt die Empfehlung", () => {
    app().setRole("sponsor");
    // Helix ist nicht der Sponsor der Studie
    expect(app().decideDisposition(sydney().id, "released", "fremde Studie freigeben")).toBe(false);
    app().setIdentity("org-aurora");
    expect(
      app().decideDisposition(
        sydney().id,
        "released",
        "Schock ohne Befund, Sichtprüfung beim Empfänger in Ordnung",
      ),
    ).toBe(true);
    expect(sydney().status).toBe("released");
    const entry = app().audit[app().audit.length - 1]!;
    expect(entry).toMatchObject({ action: "shipment.release", actorRole: "sponsor" });
    // Die Schockwarnung ist nicht quittiert: Freigabe weicht von der Empfehlung ab
    expect(entry.details).toMatchObject({
      recommendation: "review",
      againstRecommendation: true,
      unacknowledgedAlerts: 1,
    });
    expect(entry.details.reportChecksum).toMatch(/^[0-9a-f]{64}$/);
    // Freigabe ist endgültig
    expect(app().decideDisposition(sydney().id, "quarantined", "nachträglich sperren")).toBe(false);
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("entscheidet erst nach der Zustellung und vermerkt den Berichtsdruck", () => {
    app().setRole("sponsor");
    const boston = byProtocol("HLX-ONC-301");
    expect(app().decideDisposition(boston.id, "released", "noch gar nicht zugestellt")).toBe(false);

    const before = app().audit.length;
    expect(app().logReportExport(boston.id)).toBe(true);
    expect(app().audit).toHaveLength(before + 1);
    expect(app().audit[before]).toMatchObject({
      action: "report.export",
      entityId: boston.id,
      details: { report: "interim" },
    });
    // Fremde Sendung: kein Bericht, kein Eintrag
    expect(app().logReportExport(sydney().id)).toBe(false);
  });
});

describe("Buchung aus der Handy-App", () => {
  const readyAt = () => new Date(simMs() + 6 * 3600_000).toISOString();
  const order = (changes: Partial<MobileOrder> = {}): MobileOrder => {
    const [offer] = offersFor(
      draftShipment("study-hlx-onc-301", "org-charite", readyAt(), new Date(simMs())),
      simMs(),
    );
    return {
      orderId: "app-3f0c2a9e-0001",
      actor: { role: "site", orgId: "org-charite" },
      studyId: "study-hlx-onc-301",
      originOrgId: "org-charite",
      readyAt: readyAt(),
      kitNumbers: ["KIT-301-09001"],
      subjectPseudonym: "DE-001-0142",
      offerId: offer!.id,
      quotedTotal: offer!.quote.total,
      reason: "Planmäßige Visite",
      ...changes,
    };
  };

  it("bucht im Namen des Kunden zum angezeigten Preis, auch wenn die Leitstelle angemeldet ist", () => {
    expect(app().session.role).toBe("control");
    const request = order();
    const result = app().bookRemote(request);
    expect(result).toMatchObject({ ok: true, total: request.quotedTotal });
    if (!result.ok) return;
    const shipment = app().shipments.find((item) => item.id === result.bookingNumber)!;
    expect(shipment.createdByRole).toBe("site");
    expect(shipment.subject).toEqual({ pseudonym: "DE-001-0142" });
    expect(shipment.price?.offerId).toBe(request.offerId);
    const entry = app().audit.find(
      (item) => item.action === "shipment.book" && item.entityId === shipment.id,
    )!;
    expect(entry.actorRole).toBe("site");
    expect(entry.actor).toContain("Charité");
    expect(entry.reason).toContain("Handy-App");
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("lehnt ab, wenn der Preis nicht mehr dem angezeigten entspricht", () => {
    const before = app().shipments.length;
    expect(app().bookRemote(order({ quotedTotal: 1 }))).toEqual({
      ok: false,
      errors: ["offer_unavailable"],
    });
    expect(app().bookRemote(order({ offerId: "OF-00000000" }))).toEqual({
      ok: false,
      errors: ["offer_unavailable"],
    });
    expect(app().shipments).toHaveLength(before);
  });

  it("lehnt fremde Abgänge, fremde Studien und unbekannte Organisationen ab", () => {
    const forbidden = { ok: false, errors: ["forbidden"] };
    // Ein Zentrum bucht nur eigene Abgänge
    expect(app().bookRemote(order({ actor: { role: "site", orgId: "org-ukf" } }))).toEqual(
      forbidden,
    );
    // Ein Sponsor bucht nur für eigene Studien
    expect(app().bookRemote(order({ actor: { role: "sponsor", orgId: "org-aurora" } }))).toEqual(
      forbidden,
    );
    // Rolle und Organisation müssen zusammenpassen
    expect(app().bookRemote(order({ actor: { role: "sponsor", orgId: "org-charite" } }))).toEqual(
      forbidden,
    );
    expect(
      app().bookRemote(order({ actor: { role: "site", orgId: "org-gibt-es-nicht" } })),
    ).toEqual(forbidden);
    expect(app().bookRemote(order({ studyId: "study-unbekannt" }))).toEqual(forbidden);
  });

  it("lässt einen Sponsor für die Versender seiner Studien buchen", () => {
    const result = app().bookRemote(order({ actor: { role: "sponsor", orgId: "org-helix" } }));
    expect(result.ok).toBe(true);
  });

  it("meldet fachliche Fehler wie eine fehlende Kit-Nummer", () => {
    expect(app().bookRemote(order({ kitNumbers: [] }))).toEqual({
      ok: false,
      errors: ["kits_required"],
    });
  });
});
