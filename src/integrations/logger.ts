/**
 * Datenlogger-Schnittstelle.
 *
 * Push: Der Logger-Anbieter (bzw. dessen Cloud) sendet Messungen als Webhook an
 *   POST /api/v1/telemetry, signiert mit HMAC-SHA256 (Header X-TPulse-Signature).
 * Pull: GET /api/v1/telemetry/{deviceId}?since=… liefert die gepufferten Messungen.
 *
 * Anbieter mit eigenem Datenformat werden über einen Adapter angebunden, der auf
 * TelemetryMessage abbildet (siehe LoggerProvider). Die Simulation aus Meilenstein 3
 * implementiert dieselbe Schnittstelle.
 */
import { findDevice } from "@/data/equipment";
import type { Iso, TelemetryReading } from "@/engine/types";

import type { FieldError } from "./booking";

export const SIGNATURE_HEADER = "x-tpulse-signature";
export const MAX_READINGS_PER_MESSAGE = 500;

export interface TelemetryMessage {
  /** Seriennummer des Geräts */
  deviceId: string;
  /** Eindeutige Nachrichten-ID des Absenders (für Wiederholungen) */
  messageId: string;
  sentAt: Iso;
  readings: TelemetryReading[];
}

export interface TelemetryAck {
  deviceId: string;
  messageId: string;
  accepted: number;
  /** Bereits bekannte Messungen (gleiche laufende Nummer) */
  duplicates: number;
  signature: "verified" | "not_configured";
}

/** Quelle von Messungen; Adapter je Anbieter implementieren diese Schnittstelle. */
export interface LoggerProvider {
  readonly id: string;
  readonly label: string;
  /** Messungen eines Geräts, optional ab einem Zeitpunkt (exklusiv). */
  fetchReadings(deviceId: string, since?: Iso): Promise<TelemetryReading[]>;
}

/** Liest die von der Webhook-Schnittstelle gepufferten Messungen. */
export class HttpLoggerProvider implements LoggerProvider {
  readonly id = "http";
  readonly label = "T°Pulse Telemetry API";

  constructor(private readonly baseUrl = "") {}

  async fetchReadings(deviceId: string, since?: Iso): Promise<TelemetryReading[]> {
    const query = since ? `?since=${encodeURIComponent(since)}` : "";
    const response = await fetch(
      `${this.baseUrl}/api/v1/telemetry/${encodeURIComponent(deviceId)}${query}`,
      { cache: "no-store" },
    );
    if (!response.ok) throw new Error(`Telemetry API: HTTP ${response.status}`);
    const body = (await response.json()) as { readings: TelemetryReading[] };
    return body.readings;
  }
}

const inRange = (value: unknown, min: number, max: number): value is number =>
  typeof value === "number" && Number.isFinite(value) && value >= min && value <= max;

function optional(
  reading: Record<string, unknown>,
  key: string,
  min: number,
  max: number,
  path: string,
  errors: FieldError[],
): number | undefined {
  const value = reading[key];
  if (value === undefined || value === null) return undefined;
  if (!inRange(value, min, max)) {
    errors.push({ field: `${path}.${key}`, code: "out_of_range", message: `${min} … ${max}` });
    return undefined;
  }
  return value;
}

function parseReading(raw: unknown, path: string, errors: FieldError[]): TelemetryReading | null {
  if (!raw || typeof raw !== "object") {
    errors.push({ field: path, code: "invalid", message: "Object expected" });
    return null;
  }
  const reading = raw as Record<string, unknown>;
  const before = errors.length;

  if (!Number.isInteger(reading.seq) || (reading.seq as number) < 0) {
    errors.push({ field: `${path}.seq`, code: "invalid", message: "Non-negative integer" });
  }
  const recordedAt = typeof reading.recordedAt === "string" ? new Date(reading.recordedAt) : null;
  if (!recordedAt || Number.isNaN(recordedAt.getTime())) {
    errors.push({ field: `${path}.recordedAt`, code: "invalid", message: "ISO 8601 timestamp" });
  }
  if (!inRange(reading.temperatureC, -200, 100)) {
    errors.push({ field: `${path}.temperatureC`, code: "out_of_range", message: "-200 … 100" });
  }

  const parsed: TelemetryReading = {
    seq: reading.seq as number,
    recordedAt: recordedAt && !Number.isNaN(recordedAt.getTime()) ? recordedAt.toISOString() : "",
    temperatureC: reading.temperatureC as number,
    ambientC: optional(reading, "ambientC", -90, 100, path, errors),
    lightLux: optional(reading, "lightLux", 0, 200000, path, errors),
    shockG: optional(reading, "shockG", 0, 100, path, errors),
    batteryPct: optional(reading, "batteryPct", 0, 100, path, errors),
    humidityPct: optional(reading, "humidityPct", 0, 100, path, errors),
  };

  if (reading.location !== undefined && reading.location !== null) {
    const location = reading.location as Record<string, unknown>;
    const source = location.source;
    if (
      inRange(location.lat, -90, 90) &&
      inRange(location.lng, -180, 180) &&
      (source === "gnss" || source === "cell" || source === "wifi")
    ) {
      parsed.location = {
        lat: location.lat,
        lng: location.lng,
        source,
        accuracyM: inRange(location.accuracyM, 0, 100000) ? location.accuracyM : undefined,
      };
    } else {
      errors.push({ field: `${path}.location`, code: "invalid", message: "lat, lng, source" });
    }
  }

  if (reading.flags && typeof reading.flags === "object") {
    const flags = reading.flags as Record<string, unknown>;
    parsed.flags = {
      flightMode: flags.flightMode === true || undefined,
      lightAlarm: flags.lightAlarm === true || undefined,
      shockAlarm: flags.shockAlarm === true || undefined,
    };
  }
  return errors.length === before ? parsed : null;
}

export function parseTelemetryMessage(
  body: unknown,
): { ok: true; message: TelemetryMessage } | { ok: false; errors: FieldError[] } {
  const errors: FieldError[] = [];
  const input = (body && typeof body === "object" ? body : {}) as Record<string, unknown>;

  const deviceId = typeof input.deviceId === "string" ? input.deviceId.trim() : "";
  if (!deviceId) {
    errors.push({ field: "deviceId", code: "required", message: "Device serial is required" });
  } else if (!findDevice(deviceId)) {
    errors.push({ field: "deviceId", code: "unknown", message: "Device is not registered" });
  }
  const messageId = typeof input.messageId === "string" ? input.messageId.trim() : "";
  if (!messageId) {
    errors.push({ field: "messageId", code: "required", message: "Message id is required" });
  }
  const sentAt = typeof input.sentAt === "string" ? new Date(input.sentAt) : null;
  if (!sentAt || Number.isNaN(sentAt.getTime())) {
    errors.push({ field: "sentAt", code: "invalid", message: "ISO 8601 timestamp" });
  }

  const rawReadings = Array.isArray(input.readings) ? input.readings : [];
  if (rawReadings.length === 0) {
    errors.push({ field: "readings", code: "required", message: "At least one reading" });
  } else if (rawReadings.length > MAX_READINGS_PER_MESSAGE) {
    errors.push({
      field: "readings",
      code: "too_many",
      message: `At most ${MAX_READINGS_PER_MESSAGE} readings per message`,
    });
  }
  const readings: TelemetryReading[] = [];
  rawReadings.slice(0, MAX_READINGS_PER_MESSAGE).forEach((raw, index) => {
    const reading = parseReading(raw, `readings[${index}]`, errors);
    if (reading) readings.push(reading);
  });

  if (errors.length > 0 || !sentAt) return { ok: false, errors };
  return { ok: true, message: { deviceId, messageId, sentAt: sentAt.toISOString(), readings } };
}
