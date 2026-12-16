/**
 * Anfragen und Preisvereinbarungen: Kunden buchen ohne Rückfrage nur auf Relationen mit
 * Preisvereinbarung; sonst kalkuliert die Leitstelle und gibt ein Angebot frei. Auf beiden
 * Wegen entsteht keine Buchung unter dem Ziel-Deckungsbeitrag.
 */
import { beforeEach, describe, expect, it } from "vitest";

import { STUDIES } from "@/data/studies";
import { verifyChain } from "@/engine/audit";
import { useApp } from "@/store";
import { simMs, useSim } from "@/store/clock";
import { jumpBy } from "@/store/driver";

import { draftShipment, type BookingInput } from "./booking";
import { shipmentEconomics } from "./costing";
import { offersFor } from "./offers";
import {
  customerStats,
  directBooking,
  minReleasePrice,
  needsConfirmation,
  relationStats,
  releasedQuote,
  suggestedPrice,
  tariffCheck,
  visibleRequests,
} from "./requests";
import type { Quote } from "./types";

const app = () => useApp.getState();
const readyAt = (hours = 6) => new Date(simMs() + hours * 3600_000).toISOString();
const NOTE = "Kalkulation geprüft, Kette mit ausreichender Haltezeit-Reserve";

/** São Paulo → Miami: Relation ohne Preisvereinbarung, Sponsor Helix */
const onRequest = (changes: Partial<BookingInput> = {}): BookingInput => ({
  studyId: "study-hlx-vac-118",
  originOrgId: "org-hcsp",
  readyAt: readyAt(),
  kitNumbers: ["KIT-118-09001"],
  subject: { pseudonym: "BR-031-0301" },
  source: "manual",
  ...changes,
});
/** Berlin → Boston: Relation mit Preisvereinbarung */
const agreed = (changes: Partial<BookingInput> = {}): BookingInput => ({
  studyId: "study-hlx-onc-301",
  originOrgId: "org-charite",
  readyAt: readyAt(),
  kitNumbers: ["KIT-301-09001"],
  subject: { pseudonym: "DE-001-0142" },
  source: "manual",
  ...changes,
});
const offersOf = (input: BookingInput) =>
  offersFor(
    draftShipment(input.studyId, input.originOrgId, input.readyAt, new Date(simMs())),
    simMs(),
  );
const asSponsor = (orgId = "org-helix") => {
  app().setRole("sponsor");
  app().setIdentity(orgId);
};
/** Sponsor stellt eine Anfrage; zurück in der Rolle Leitstelle. */
const submitted = (input = onRequest()) => {
  asSponsor();
  const result = app().requestTransport(input, "Außerplanmäßiger Versand");
  if (!result.ok) throw new Error(result.errors.join(","));
  app().setRole("control");
  return { id: result.request.id, input, offer: offersOf(input)[0]! };
};

beforeEach(() => {
  app().resetDemo();
});

describe("Regeln", () => {
  const quote: Quote = {
    tariffId: "T",
    currency: "EUR",
    chargeableKg: 10,
    total: 1000,
    cost: 750,
    lines: [{ key: "a", code: "air", group: "air", amount: 1000, cost: 750 }],
  };

  it("lässt die Leitstelle immer, Kunden nur mit Preisvereinbarung direkt buchen", () => {
    const relation = { studyId: "s", originOrgId: "o" };
    const agreement = [{ ...relation, since: "2026-01-01T00:00:00.000Z", by: "x" }];
    expect(directBooking("control", [], relation)).toBe(true);
    expect(directBooking("sponsor", [], relation)).toBe(false);
    expect(directBooking("site", agreement, relation)).toBe(true);
    expect(directBooking("site", agreement, { ...relation, originOrgId: "p" })).toBe(false);
  });

  it("schlägt den Tarifpreis vor, mindestens aber den Zielpreis", () => {
    // 750 € Einstand: bei 20 % Ziel 937,50 €, bei 30 % Ziel 1.071,43 €
    expect(minReleasePrice(quote, 20)).toBe(937.5);
    expect(suggestedPrice(quote, 20)).toBe(1000);
    expect(suggestedPrice(quote, 30)).toBe(1071.43);
  });

  it("führt eine Abweichung vom Tarif als eigene Position ohne Einstand", () => {
    expect(releasedQuote(quote, 1000)).toBe(quote);
    const raised = releasedQuote(quote, 1071.43);
    expect(raised.total).toBe(1071.43);
    expect(raised.cost).toBe(750);
    expect(raised.lines.at(-1)).toMatchObject({ code: "adjustment", amount: 71.43, cost: 0 });
    expect(raised.lines.reduce((sum, line) => sum + line.amount, 0)).toBeCloseTo(1071.43, 2);
  });
});

describe("Demodaten", () => {
  it("beginnen mit zwei Preisvereinbarungen und einer offenen Anfrage", () => {
    expect(app().agreements).toHaveLength(2);
    expect(app().requests).toHaveLength(1);
    expect(app().requests[0]).toMatchObject({
      status: "open",
      studyId: "study-hlx-cgt-220",
      requestedByRole: "sponsor",
    });
    expect(app().requests[0]!.id).toMatch(/^AN-\d{4}-00001$/);
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("kennen jede Relation mit Buchungen und Stand der Vereinbarung", () => {
    const stats = relationStats(STUDIES, app().shipments, app().agreements);
    expect(stats).toHaveLength(4);
    expect(stats.filter((item) => item.agreed)).toHaveLength(2);
    expect(stats.reduce((sum, item) => sum + item.bookings, 0)).toBe(4);
    expect(stats.every((item) => !item.recommended)).toBe(true);
  });
});

describe("Buchungsweg der Kunden", () => {
  it("bucht mit Preisvereinbarung direkt und sonst nur über eine Anfrage", () => {
    asSponsor();
    const direct = app().book(agreed({ offerId: offersOf(agreed())[0]!.id }), "Planmäßig");
    expect(direct.ok).toBe(true);
    const before = app().shipments.length;
    expect(app().book(onRequest(), "Planmäßig")).toEqual({
      ok: false,
      errors: ["price_on_request"],
    });
    expect(app().shipments).toHaveLength(before);
  });

  it("lässt die Leitstelle auch ohne Preisvereinbarung direkt buchen", () => {
    expect(app().book(onRequest(), "Im Auftrag des Kunden").ok).toBe(true);
  });

  it("lehnt Handy-Buchungen auf Relationen ohne Preisvereinbarung ab", () => {
    const input = onRequest();
    const offer = offersOf(input)[0]!;
    expect(
      app().bookRemote({
        orderId: "app-3f0c2a9e-0002",
        actor: { role: "sponsor", orgId: "org-helix" },
        studyId: input.studyId,
        originOrgId: input.originOrgId,
        readyAt: input.readyAt,
        kitNumbers: input.kitNumbers,
        subjectPseudonym: "BR-031-0301",
        offerId: offer.id,
        quotedTotal: offer.quote.total,
        reason: "Planmäßig",
      }),
    ).toEqual({ ok: false, errors: ["price_on_request"] });
  });

  it("bucht nichts direkt, was den Ziel-Deckungsbeitrag nicht erreicht", () => {
    expect(app().setTargetMargin(60)).toBe(true);
    const before = app().shipments.length;
    expect(app().book(agreed(), "Im Auftrag")).toEqual({ ok: false, errors: ["below_target"] });
    app().setRole("site");
    expect(app().book(agreed(), "Planmäßig")).toEqual({ ok: false, errors: ["below_target"] });
    expect(app().shipments).toHaveLength(before);
  });
});

describe("Anfrage", () => {
  it("nimmt die Anfrage eines Kunden auf und prüft die Angaben", () => {
    asSponsor();
    const result = app().requestTransport(onRequest(), "Außerplanmäßiger Versand");
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.request).toMatchObject({ status: "open", requestedByRole: "sponsor" });
    expect(result.request.id).toMatch(/^AN-\d{4}-00002$/);
    expect(result.request.requestedBy).toContain("Helix");
    const entry = app().audit.at(-1)!;
    expect(entry).toMatchObject({ action: "request.create", entityId: result.request.id });
    // Kein Datenlogger belegt, keine Sendung entstanden
    expect(app().shipments).toHaveLength(4);

    expect(app().requestTransport(onRequest({ kitNumbers: [] }), "x")).toEqual({
      ok: false,
      errors: ["kits_required"],
    });
    expect(app().requestTransport(onRequest({ readyAt: readyAt(-2) }), "x")).toEqual({
      ok: false,
      errors: ["ready_in_past"],
    });
  });

  it("lässt die Leitstelle keine Anfrage stellen und fremde Sponsoren nicht für andere", () => {
    expect(app().requestTransport(onRequest(), "x")).toEqual({ ok: false, errors: ["forbidden"] });
    asSponsor("org-aurora");
    expect(app().requestTransport(onRequest(), "x")).toEqual({ ok: false, errors: ["forbidden"] });
  });

  it("zeigt Kunden nur die eigenen Anfragen, ohne Einstandskosten", () => {
    const { id, offer } = submitted();
    expect(app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false)).toEqual({
      ok: true,
    });
    const helix = visibleRequests({ ...app().session, role: "sponsor" }, app().requests);
    expect(helix.map((item) => item.id)).toContain(id);
    const view = helix.find((item) => item.id === id)!;
    expect(view.offer?.quote.cost).toBeUndefined();
    expect(view.offer?.quote.lines.every((line) => line.cost === undefined)).toBe(true);
    // Die Leitstelle behält die Einstandskosten
    expect(app().requests.find((item) => item.id === id)?.offer?.quote.cost).toBeGreaterThan(0);

    const other = visibleRequests(
      { role: "sponsor", siteOrgId: "org-charite", sponsorOrgId: "org-aurora" },
      app().requests,
    );
    expect(other).toHaveLength(0);
    const site = visibleRequests(
      { role: "site", siteOrgId: "org-charite", sponsorOrgId: "org-helix" },
      app().requests,
    );
    expect(site).toHaveLength(0);
  });
});

describe("Freigabe durch die Leitstelle", () => {
  it("gibt ohne Pflichttext frei; der Hinweis an den Kunden ist freiwillig", () => {
    const { id, offer } = submitted();
    expect(app().releaseRequest(id, offer.id, offer.quote.total, "", false)).toEqual({ ok: true });
    const request = app().requests.find((item) => item.id === id)!;
    expect(request.status).toBe("offered");
    expect(request.offer?.note).toBe("");
    // Der Audit Trail nennt trotzdem einen Grund und belegt die Preise
    const entry = app().audit.at(-1)!;
    expect(entry).toMatchObject({ action: "request.release", entityId: id });
    expect(entry.reason.length).toBeGreaterThan(10);
    expect(entry.details).toMatchObject({ priceNet: offer.quote.total });
    expect(verifyChain(app().audit).ok).toBe(true);

    // Ein eingegebener Hinweis steht am Angebot und im Audit Trail
    const second = submitted(onRequest({ kitNumbers: ["KIT-118-09002"] }));
    expect(
      app().releaseRequest(second.id, second.offer.id, second.offer.quote.total, NOTE, false),
    ).toEqual({ ok: true });
    expect(app().requests.find((item) => item.id === second.id)?.offer?.note).toBe(NOTE);
    expect(app().audit.at(-1)?.reason).toBe(NOTE);
  });

  it("gibt nur die Leitstelle frei", () => {
    const { id, offer } = submitted();
    expect(app().releaseRequest(id, "OF-00000000", offer.quote.total, NOTE, false)).toEqual({
      ok: false,
      error: "offer_unavailable",
    });
    asSponsor();
    expect(app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false)).toEqual({
      ok: false,
      error: "forbidden",
    });
    expect(app().requests.find((item) => item.id === id)?.status).toBe("open");
  });

  it("gibt kein Angebot unter dem Ziel-Deckungsbeitrag frei", () => {
    const { id, offer } = submitted();
    const floor = minReleasePrice(offer.quote, app().targetMarginPct);
    expect(floor).toBeLessThan(offer.quote.total);
    expect(app().releaseRequest(id, offer.id, floor - 1, NOTE, false)).toEqual({
      ok: false,
      error: "below_target",
    });
    expect(app().releaseRequest(id, offer.id, Number.NaN, NOTE, false)).toEqual({
      ok: false,
      error: "below_target",
    });
    // Genau der Zielpreis ist zulässig
    expect(app().releaseRequest(id, offer.id, floor, NOTE, false)).toEqual({ ok: true });
    const request = app().requests.find((item) => item.id === id)!;
    expect(request.status).toBe("offered");
    expect(request.offer?.quote.total).toBe(floor);
    expect(request.offer?.quote.lines.at(-1)?.code).toBe("adjustment");
    // Ein zweites Mal lässt sich dieselbe Anfrage nicht freigeben
    expect(app().releaseRequest(id, offer.id, floor, NOTE, false)).toEqual({
      ok: false,
      error: "not_open",
    });
  });

  it("hebt den Preis an, wenn das Ziel über dem Tarif liegt", () => {
    const { id, offer } = submitted();
    app().setTargetMargin(40);
    const price = suggestedPrice(offer.quote, 40);
    expect(price).toBeGreaterThan(offer.quote.total);
    expect(app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false)).toEqual({
      ok: false,
      error: "below_target",
    });
    expect(app().releaseRequest(id, offer.id, price, NOTE, false)).toEqual({ ok: true });
    asSponsor();
    const booked = app().acceptRequest(id);
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;
    const stored = app().shipments.find((item) => item.id === booked.shipment.id)!;
    expect(shipmentEconomics(stored, 40)?.meetsTarget).toBe(true);
    expect(stored.price?.total).toBe(price);
  });

  it("rechnet den Vorlauf ab Eingang der Anfrage, nicht ab Bearbeitung", () => {
    const lead = (quote: Quote) =>
      quote.lines.filter((line) => line.code === "short_notice" || line.code === "express");
    // Angefragt mit mehr als 24 Stunden Vorlauf: kein Zuschlag
    const { id, offer, input } = submitted(onRequest({ readyAt: readyAt(40) }));
    expect(lead(offer.quote)).toHaveLength(0);
    // Die Leitstelle bearbeitet die Anfrage erst zehn Stunden vor der Abholung
    const pickup = new Date(offer.pickupAt).getTime();
    jumpBy(Math.floor((pickup - simMs()) / 60_000) - 600);
    const late = offersOf(input).find((item) => item.id === offer.id)!;
    expect(lead(late.quote).map((line) => line.code)).toEqual(["express"]);

    expect(app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false)).toEqual({
      ok: true,
    });
    const released = app().requests.find((item) => item.id === id)!.offer!;
    expect(lead(released.quote)).toHaveLength(0);
    expect(released.quote.total).toBe(offer.quote.total);
  });

  it("erteilt auf Wunsch mit der Freigabe eine Preisvereinbarung", () => {
    const { id, offer, input } = submitted();
    expect(app().releaseRequest(id, offer.id, offer.quote.total, NOTE, true)).toEqual({ ok: true });
    expect(app().agreements).toHaveLength(3);
    expect(app().audit.at(-1)).toMatchObject({ action: "agreement.grant" });
    expect(app().audit.at(-2)).toMatchObject({ action: "request.release", entityId: id });
    // Die nächste Buchung dieser Relation braucht keine Anfrage mehr
    asSponsor();
    expect(app().book({ ...input, kitNumbers: ["KIT-118-09002"] }, "Planmäßig").ok).toBe(true);
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("lehnt eine Anfrage mit Begründung ab", () => {
    const { id } = submitted();
    expect(app().rejectRequest(id, "kurz")).toBe(false);
    expect(app().rejectRequest(id, "Keine Flugverbindung mit ausreichender Haltezeit")).toBe(true);
    expect(app().requests.find((item) => item.id === id)).toMatchObject({ status: "rejected" });
    expect(app().audit.at(-1)).toMatchObject({ action: "request.reject", entityId: id });
  });
});

describe("Buchung des freigegebenen Angebots", () => {
  it("bucht zum freigegebenen Preis und verweist auf die Anfrage", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    // Die Leitstelle nimmt das Angebot nicht selbst an: gebucht wird im Namen des Kunden
    asSponsor("org-aurora");
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["forbidden"] });
    asSponsor();
    const booked = app().acceptRequest(id);
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;
    expect(booked.shipment.price?.total).toBe(offer.quote.total);
    expect(booked.shipment.price?.offerId).toBe(offer.id);
    expect(booked.shipment.references.requestId).toBe(id);
    expect(booked.shipment.route?.itinerary).toEqual(offer.itinerary);
    expect(app().requests.find((item) => item.id === id)).toMatchObject({
      status: "booked",
      shipmentId: booked.shipment.id,
    });
    const entry = app().audit.find(
      (item) => item.action === "shipment.book" && item.entityId === booked.shipment.id,
    )!;
    expect(entry.reason).toContain(id);
    // Ein Angebot lässt sich nur einmal buchen
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["offer_unavailable"] });
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("lässt den Kunden ein Angebot mit Begründung ablehnen", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    expect(app().declineRequest(id, "Versand wird auf nächste Woche verschoben")).toBe(false);
    asSponsor();
    expect(app().declineRequest(id, "Versand wird auf nächste Woche verschoben")).toBe(true);
    expect(app().requests.find((item) => item.id === id)?.status).toBe("declined");
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["offer_unavailable"] });
  });

  it("lässt ein Angebot nach Ablauf der Gültigkeit verfallen", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    const valid = Date.parse(app().requests.find((item) => item.id === id)!.offer!.validUntil);
    expect(valid).toBeLessThanOrEqual(Date.parse(offer.pickupAt));
    jumpBy(Math.ceil((valid - simMs()) / 60_000) + 5);
    expect(app().requests.find((item) => item.id === id)?.status).toBe("expired");
    expect(
      app().audit.some((item) => item.action === "request.expire" && item.entityId === id),
    ).toBe(true);
    asSponsor();
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["offer_unavailable"] });
    expect(verifyChain(app().audit).ok).toBe(true);
  });
});

describe("Bestätigung der Buchung", () => {
  const status = (shipmentId: string) =>
    app().shipments.find((item) => item.id === shipmentId)!.status;
  /** Kunde bucht das freigegebene Angebot; zurück in der Rolle Leitstelle. */
  const accepted = (grant = false) => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, grant);
    asSponsor();
    const booked = app().acceptRequest(id);
    if (!booked.ok) throw new Error(booked.errors.join(","));
    app().setRole("control");
    return { shipmentId: booked.shipment.id, pickup: Date.parse(offer.pickupAt) };
  };
  const minutesTo = (time: number) => Math.floor((time - simMs()) / 60_000);

  it("verlangt die Bestätigung nur ohne Preisvereinbarung und nicht von der Leitstelle", () => {
    const { agreements } = app();
    expect(needsConfirmation("sponsor", agreements, onRequest())).toBe(true);
    expect(needsConfirmation("site", agreements, onRequest())).toBe(true);
    expect(needsConfirmation("sponsor", agreements, agreed())).toBe(false);
    expect(needsConfirmation("control", agreements, onRequest())).toBe(false);
  });

  it("lässt den Transport erst nach der Bestätigung der Leitstelle starten", () => {
    const { shipmentId, pickup } = accepted();
    expect(status(shipmentId)).toBe("unconfirmed");
    const booking = app().audit.find(
      (item) => item.action === "shipment.book" && item.entityId === shipmentId,
    )!;
    expect(booking.details.awaitingConfirmation).toBe(true);

    // Der Kunde bestätigt seine Buchung nicht selbst
    asSponsor();
    expect(app().confirmBooking(shipmentId)).toEqual({ ok: false, error: "forbidden" });
    app().setRole("control");
    jumpBy(minutesTo(pickup) - 5);
    expect(status(shipmentId)).toBe("unconfirmed");

    expect(app().confirmBooking(shipmentId)).toEqual({ ok: true });
    const confirmed = app().shipments.find((item) => item.id === shipmentId)!;
    expect(confirmed.status).toBe("booked");
    expect(confirmed.confirmation?.confirmedBy).toContain("Control Tower");
    expect(app().audit.at(-1)).toMatchObject({ action: "shipment.confirm", entityId: shipmentId });
    expect(app().confirmBooking(shipmentId)).toEqual({ ok: false, error: "not_pending" });

    jumpBy(10);
    expect(status(shipmentId)).toBe("in_transit");
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("lässt die Buchung ohne Bestätigung mit dem Abholtermin verfallen", () => {
    const { shipmentId, pickup } = accepted();
    const logger = app().shipments.find((item) => item.id === shipmentId)!.loggerDeviceId;
    jumpBy(minutesTo(pickup) + 5);
    const lapsed = app().shipments.find((item) => item.id === shipmentId)!;
    expect(lapsed.status).toBe("cancelled");
    expect(lapsed.pickedUpAt).toBeUndefined();
    expect(lapsed.cancelReason).toBeTruthy();
    expect(
      app().audit.some((item) => item.action === "shipment.lapse" && item.entityId === shipmentId),
    ).toBe(true);
    expect(app().confirmBooking(shipmentId)).toEqual({ ok: false, error: "not_pending" });
    // Der Datenlogger ist wieder frei
    const next = app().book(agreed(), "Planmäßiger Versand");
    expect(next.ok && next.shipment.loggerDeviceId).toBe(logger);
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("bestätigt nicht mehr, sobald der Abholtermin verstrichen ist", () => {
    const { shipmentId, pickup } = accepted();
    // Die Uhr steht bereits hinter dem Termin, die Sendungen sind noch nicht fortgeschrieben
    useSim.setState({ now: pickup + 1_000 });
    expect(app().confirmBooking(shipmentId)).toEqual({ ok: false, error: "pickup_passed" });
    expect(status(shipmentId)).toBe("cancelled");
  });

  it("lässt die Leitstelle eine unbestätigte Buchung mit Begründung ablehnen", () => {
    const { shipmentId } = accepted();
    expect(app().cancel(shipmentId, "")).toBe(false);
    expect(app().cancel(shipmentId, "Frachtraum auf dem Flug nicht mehr verfügbar")).toBe(true);
    expect(status(shipmentId)).toBe("cancelled");
    expect(app().confirmBooking(shipmentId)).toEqual({ ok: false, error: "not_pending" });
  });

  it("bucht mit Preisvereinbarung ohne Bestätigung", () => {
    // Mit der Freigabe erteilt: schon diese Buchung startet ohne weitere Bestätigung
    expect(status(accepted(true).shipmentId)).toBe("booked");
    asSponsor();
    const direct = app().book(agreed(), "Planmäßiger Versand");
    expect(direct.ok && direct.shipment.status).toBe("booked");
    app().setRole("control");
    const own = app().book(
      onRequest({ kitNumbers: ["KIT-118-09005"] }),
      "Buchung durch die Leitstelle",
    );
    expect(own.ok && own.shipment.status).toBe("booked");
  });
});

describe("Wirtschaftlichkeit auf jedem Buchungsweg", () => {
  const relation = { studyId: "study-hlx-vac-118", originOrgId: "org-hcsp" };
  const HIGH = 45;
  const reasonText = "Relation wird regelmäßig gebucht";

  it("prüft den Tarif einer Relation gegen das eingestellte Ziel", () => {
    const base = tariffCheck(relation, simMs(), 30);
    expect(base.state).toBe("ok");
    expect(base.meeting).toBe(base.offers);
    expect(base.minMarginPct).toBeGreaterThanOrEqual(30);
    expect(tariffCheck(relation, simMs(), HIGH)).toMatchObject({ state: "below", meeting: 0 });
    // Ein Ziel zwischen dem schwächsten und dem stärksten Angebot trifft nur einen Teil
    if (base.maxMarginPct - base.minMarginPct > 0.2) {
      const between = (base.minMarginPct + base.maxMarginPct) / 2;
      expect(tariffCheck(relation, simMs(), between).state).toBe("partial");
    }
  });

  it("erteilt keine Preisvereinbarung, wenn der Tarif das Ziel nicht erreicht", () => {
    app().setTargetMargin(HIGH);
    expect(app().setAgreement(relation.studyId, relation.originOrgId, true, reasonText)).toBe(
      false,
    );
    expect(app().agreements).toHaveLength(2);
    // Auch nicht zusammen mit einer Freigabe; ohne Vereinbarung bleibt die Freigabe möglich
    const { id, offer } = submitted();
    const price = suggestedPrice(offer.quote, HIGH);
    expect(app().releaseRequest(id, offer.id, price, NOTE, true)).toEqual({
      ok: false,
      error: "agreement_below_target",
    });
    expect(app().requests.find((item) => item.id === id)?.status).toBe("open");
    expect(app().releaseRequest(id, offer.id, price, NOTE, false)).toEqual({ ok: true });
    expect(app().agreements).toHaveLength(2);

    app().setTargetMargin(30);
    expect(app().setAgreement(relation.studyId, relation.originOrgId, true, reasonText)).toBe(true);
  });

  it("zieht freigegebene Angebote zurück, wenn das Ziel angehoben wird", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    app().setTargetMargin(HIGH);
    const request = app().requests.find((item) => item.id === id)!;
    expect(request.status).toBe("open");
    expect(request.offer).toBeUndefined();
    expect(app().audit.at(-1)).toMatchObject({ action: "request.withdraw", entityId: id });
    asSponsor();
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["offer_unavailable"] });
    // Die Leitstelle kalkuliert neu, zum Zielpreis
    app().setRole("control");
    const price = suggestedPrice(offer.quote, HIGH);
    expect(app().releaseRequest(id, offer.id, price, NOTE, false)).toEqual({ ok: true });
    expect(verifyChain(app().audit).ok).toBe(true);
  });

  it("bucht auch ein freigegebenes Angebot nie unter dem geltenden Ziel", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    // Das Ziel ändert sich, ohne dass das Angebot zurückgezogen wurde
    useApp.setState({ targetMarginPct: HIGH });
    asSponsor();
    const count = app().shipments.length;
    expect(app().acceptRequest(id)).toEqual({ ok: false, errors: ["below_target"] });
    expect(app().shipments).toHaveLength(count);
    expect(app().requests.find((item) => item.id === id)?.status).toBe("open");
  });

  it("bestätigt keine Buchung unter dem geltenden Ziel", () => {
    const { id, offer } = submitted();
    app().releaseRequest(id, offer.id, offer.quote.total, NOTE, false);
    asSponsor();
    const booked = app().acceptRequest(id);
    if (!booked.ok) throw new Error(booked.errors.join(","));
    app().setRole("control");
    app().setTargetMargin(HIGH);
    expect(app().confirmBooking(booked.shipment.id)).toEqual({ ok: false, error: "below_target" });
    expect(app().shipments.find((item) => item.id === booked.shipment.id)?.status).toBe(
      "unconfirmed",
    );
    app().setTargetMargin(30);
    expect(app().confirmBooking(booked.shipment.id)).toEqual({ ok: true });
  });

  it("lässt auch mit Preisvereinbarung nichts unter dem Ziel direkt buchen", () => {
    app().setTargetMargin(HIGH);
    asSponsor();
    expect(app().book(agreed(), "Planmäßiger Versand")).toEqual({
      ok: false,
      errors: ["below_target"],
    });
    app().setRole("control");
    expect(app().book(agreed(), "Buchung durch die Leitstelle")).toEqual({
      ok: false,
      errors: ["below_target"],
    });
  });
});

describe("Preisvereinbarungen", () => {
  it("erteilt und widerruft nur die Leitstelle, mit Begründung", () => {
    const relation = ["study-hlx-vac-118", "org-hcsp"] as const;
    expect(app().setAgreement(...relation, true, "kurz")).toBe(false);
    expect(app().setAgreement(...relation, true, "Regelmäßige Tour, Preise bestätigt")).toBe(true);
    expect(app().setAgreement(...relation, true, "Regelmäßige Tour, Preise bestätigt")).toBe(false);
    expect(
      app().setAgreement("study-hlx-vac-118", "org-charite", true, "Unbekannte Relation"),
    ).toBe(false);
    expect(app().agreements).toHaveLength(3);
    asSponsor();
    expect(app().book(onRequest(), "Planmäßig").ok).toBe(true);
    expect(app().setAgreement(...relation, false, "Kunde will es so haben")).toBe(false);

    app().setRole("control");
    expect(app().setAgreement(...relation, false, "Tarif wird neu verhandelt")).toBe(true);
    expect(app().audit.at(-1)).toMatchObject({ action: "agreement.revoke" });
    asSponsor();
    expect(app().book(onRequest({ kitNumbers: ["KIT-118-09003"] }), "Planmäßig")).toEqual({
      ok: false,
      errors: ["price_on_request"],
    });
  });

  it("zählt, wie oft jeder Kunde gebucht hat, je Relation und gesamt", () => {
    const stats = () => customerStats(STUDIES, app().shipments, app().requests, app().agreements);
    const helix = () => stats().find((item) => item.sponsorId === "org-helix")!;
    const before = helix();
    // Alle Sendungen des Demobestands sind genau einem Kunden zugeordnet
    expect(stats().reduce((sum, item) => sum + item.bookings, 0)).toBe(app().shipments.length);
    expect(before.bookings).toBe(before.relations.reduce((sum, item) => sum + item.bookings, 0));
    expect(before.openRequests).toBe(1);
    expect(before.lastBookedAt).toBeDefined();

    // Eine weitere Buchung zählt beim Kunden und auf der Relation
    const booked = app().book(onRequest(), "Im Auftrag des Kunden");
    expect(booked.ok).toBe(true);
    if (!booked.ok) return;
    const after = helix();
    expect(after.bookings).toBe(before.bookings + 1);
    expect(after.revenue).toBeGreaterThan(before.revenue);
    expect(after.relations.find((item) => item.studyId === "study-hlx-vac-118")?.bookings).toBe(2);
    expect(after.lastBookedAt).toBe(booked.shipment.createdAt);
    // Der Kunde mit den meisten Buchungen steht oben
    expect(stats().map((item) => item.bookings)).toEqual(
      [...stats().map((item) => item.bookings)].sort((a, b) => b - a),
    );

    // Ein Storno zählt nicht als Buchung, wird aber ausgewiesen
    expect(app().cancel(booked.shipment.id, "Versand vom Kunden abgesagt")).toBe(true);
    expect(helix()).toMatchObject({ bookings: before.bookings, cancelled: before.cancelled + 1 });
  });

  it("empfiehlt die Vereinbarung für häufig gebuchte Relationen", () => {
    // Zweite Buchung São Paulo → Miami durch die Leitstelle
    expect(app().book(onRequest(), "Im Auftrag des Kunden").ok).toBe(true);
    const stat = relationStats(STUDIES, app().shipments, app().agreements).find(
      (item) => item.studyId === "study-hlx-vac-118",
    )!;
    expect(stat).toMatchObject({ bookings: 2, agreed: false, recommended: true });
    expect(stat.marginPct).toBeGreaterThan(30);
  });
});
