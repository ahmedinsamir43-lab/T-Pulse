import { describe, expect, it } from "vitest";

import { addReadings, clearReadings, getReadings } from "@/server/telemetryBuffer";

import { createShipment } from "@/engine/booking";
import { planInitial, planOf } from "@/engine/routing";
import { telemetryAt } from "@/engine/telemetry";
import type { Shipment } from "@/engine/types";

import { bookingRef, DEMO_CLOCK_HEADER, parseBookingOrder, requestClock } from "./booking";
import { parseTelemetryMessage } from "./logger";
import { lastMessage, SimulatedLoggerProvider } from "./simulatedLogger";

const NOW = new Date("2026-12-09T10:00:00Z");
const order = {
  sourceSystem: "IWRS",
  externalOrderId: "IWRS-2026-118205",
  protocol: "HLX-ONC-301",
  originCode: "DE-001",
  subjectId: "DE-001-0142",
  kitNumbers: ["KIT-301-04101"],
  readyAt: "2026-12-09T14:00:00Z",
};

describe("Buchungsschnittstelle", () => {
  it("normalisiert einen gültigen IWRS-Auftrag", () => {
    const result = parseBookingOrder(order, NOW);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ack.order).toMatchObject({
      studyId: "study-hlx-onc-301",
      originOrgId: "org-charite",
      source: "api_iwrs",
      subjectPseudonym: "DE-001-0142",
    });
    expect(result.ack.bookingRef).toBe(bookingRef("IWRS", "IWRS-2026-118205"));
    expect(result.ack.bookingRef).toMatch(/^BK-[0-9A-F]{10}$/);
  });

  it("ordnet SAP-Aufträge dem Depot zu", () => {
    const result = parseBookingOrder(
      {
        ...order,
        sourceSystem: "SAP",
        protocol: "NVR-API-112",
        originCode: "DE-DEPOT-01",
        subjectId: undefined,
      },
      NOW,
    );
    expect(result.ok && result.ack.order).toMatchObject({
      originOrgId: "org-tsafe",
      source: "api_sap",
      references: { sapDeliveryNo: "IWRS-2026-118205" },
    });
  });

  it("lehnt fehlerhafte Aufträge mit Feldfehlern ab", () => {
    const result = parseBookingOrder(
      {
        ...order,
        protocol: "X",
        originCode: "DE-014",
        subjectId: "",
        kitNumbers: [],
        readyAt: "gestern",
      },
      NOW,
    );
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.problem.status).toBe(422);
    expect(result.problem.errors.map((error) => error.field).sort()).toEqual(
      ["kitNumbers", "protocol", "readyAt"].sort(),
    );
    const foreign = parseBookingOrder({ ...order, originCode: "DE-DEPOT-01" }, NOW);
    expect(!foreign.ok && foreign.problem.errors[0]).toMatchObject({ code: "not_in_study" });
    expect(parseBookingOrder(null, NOW).ok).toBe(false);
  });
});

describe("Logger-Schnittstelle", () => {
  const message = {
    deviceId: "RTC-240117",
    messageId: "m-1",
    sentAt: "2026-12-09T10:00:00Z",
    readings: [
      { seq: 1, recordedAt: "2026-12-09T09:50:00Z", temperatureC: 5.1, batteryPct: 97 },
      {
        seq: 2,
        recordedAt: "2026-12-09T09:55:00Z",
        temperatureC: 5.3,
        location: { lat: 50.16, lng: 8.54, source: "gnss" },
      },
    ],
  };

  it("nimmt gültige Messungen an", () => {
    const result = parseTelemetryMessage(message);
    expect(result.ok && result.message.readings).toHaveLength(2);
  });

  it("lehnt unbekannte Geräte und unplausible Werte ab", () => {
    const unknown = parseTelemetryMessage({ ...message, deviceId: "XYZ" });
    expect(!unknown.ok && unknown.errors[0]).toMatchObject({ field: "deviceId", code: "unknown" });
    const bad = parseTelemetryMessage({
      ...message,
      readings: [{ seq: -1, recordedAt: "x", temperatureC: 500, batteryPct: 140 }],
    });
    expect(!bad.ok && bad.errors.map((error) => error.field)).toEqual([
      "readings[0].seq",
      "readings[0].recordedAt",
      "readings[0].temperatureC",
      "readings[0].batteryPct",
    ]);
    expect(parseTelemetryMessage({ ...message, readings: [] }).ok).toBe(false);
  });

  it("puffert ohne Duplikate und filtert nach Zeitpunkt", () => {
    clearReadings();
    const parsed = parseTelemetryMessage(message);
    if (!parsed.ok) throw new Error("ungültig");
    expect(addReadings("RTC-240117", parsed.message.readings)).toEqual({
      accepted: 2,
      duplicates: 0,
    });
    expect(addReadings("RTC-240117", parsed.message.readings)).toEqual({
      accepted: 0,
      duplicates: 2,
    });
    expect(getReadings("RTC-240117")).toHaveLength(2);
    expect(getReadings("RTC-240117", "2026-12-09T09:52:00Z").map((r) => r.seq)).toEqual([2]);
  });
});

describe("Demo-Uhr der Buchungsschnittstelle", () => {
  const headers = (value?: string) =>
    new Headers(value === undefined ? {} : { [DEMO_CLOCK_HEADER]: value });

  it("übernimmt die Simulationszeit aus dem Kopf", () => {
    expect(requestClock(headers("2026-12-10T01:00:00.000Z"), undefined).toISOString()).toBe(
      "2026-12-10T01:00:00.000Z",
    );
  });

  it("fällt ohne oder mit ungültigem Kopf auf die Serverzeit zurück", () => {
    const before = Date.now();
    expect(requestClock(headers(), undefined).getTime()).toBeGreaterThanOrEqual(before);
    expect(requestClock(headers("gestern"), undefined).getTime()).toBeGreaterThanOrEqual(before);
  });

  it("lässt sich für den Produktivbetrieb abschalten", () => {
    const before = Date.now();
    expect(requestClock(headers("2020-01-01T00:00:00Z"), "off").getTime()).toBeGreaterThanOrEqual(
      before,
    );
  });
});

describe("Simulierter Logger hinter der Anbieter-Schnittstelle", () => {
  const bookedAt = new Date("2026-12-09T20:00:00Z");
  const base = createShipment(
    {
      studyId: "study-hlx-onc-301",
      originOrgId: "org-charite",
      readyAt: "2026-12-10T01:00:00Z",
      kitNumbers: ["KIT-301-04101"],
      subject: { pseudonym: "DE-001-0142" },
      source: "manual",
    },
    [],
    bookedAt,
    "site",
  );
  const shipment: Shipment = { ...base, route: planInitial(base) };
  const plan = planOf(shipment)!;
  const pickup = new Date(plan.pickupAt).getTime();
  let now = pickup + 2 * 3600_000;
  const provider = new SimulatedLoggerProvider(() => ({ shipments: [shipment], now }));

  it("liefert nur, was bis zur Simulationszeit übertragen wurde", async () => {
    const early = await provider.fetchReadings(shipment.loggerDeviceId);
    expect(early.length).toBeGreaterThan(5);
    expect(early.every((reading) => new Date(reading.recordedAt).getTime() <= now)).toBe(true);
    expect(early[0]).not.toHaveProperty("receivedAt");
    // Messungen bestehen die Prüfung der Webhook-Schnittstelle
    const message = lastMessage(shipment, telemetryAt(shipment, plan, now));
    expect(message?.deviceId).toBe(shipment.loggerDeviceId);
    expect(parseTelemetryMessage(message).ok).toBe(true);

    const since = early[early.length - 1]!.recordedAt;
    now += 3600_000;
    const later = await provider.fetchReadings(shipment.loggerDeviceId, since);
    expect(later.length).toBeGreaterThan(0);
    expect(later.every((reading) => reading.recordedAt > since)).toBe(true);
  });

  it("kennt keine Messungen fremder Geräte", async () => {
    expect(await provider.fetchReadings("RTC-0000-XX")).toEqual([]);
  });
});
