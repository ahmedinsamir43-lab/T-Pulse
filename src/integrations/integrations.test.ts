import { describe, expect, it } from "vitest";

import { addReadings, clearReadings, getReadings } from "@/server/telemetryBuffer";

import { bookingRef, parseBookingOrder } from "./booking";
import { parseTelemetryMessage } from "./logger";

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
