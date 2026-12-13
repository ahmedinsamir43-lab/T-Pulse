/**
 * Puffer eingehender Logger-Messungen im Arbeitsspeicher des Servers.
 *
 * Ausgelegt auf eine Instanz (Cloud Run mit höchstens einer Instanz); nach einem Neustart
 * ist der Puffer leer. Für den Produktivbetrieb gehört an diese Stelle eine Datenbank.
 */
import type { Iso, TelemetryReading } from "@/engine/types";

const MAX_PER_DEVICE = 5000;

type Store = Map<string, TelemetryReading[]>;

// Next.js lädt Module im Entwicklungsmodus mehrfach; der Puffer hängt deshalb an globalThis.
const holder = globalThis as typeof globalThis & { __coldchainTelemetry?: Store };
const store: Store = (holder.__coldchainTelemetry ??= new Map());

export function addReadings(
  deviceId: string,
  readings: readonly TelemetryReading[],
): { accepted: number; duplicates: number } {
  const existing = store.get(deviceId) ?? [];
  const known = new Set(existing.map((reading) => reading.seq));
  let accepted = 0;
  let duplicates = 0;
  for (const reading of readings) {
    if (known.has(reading.seq)) {
      duplicates += 1;
      continue;
    }
    known.add(reading.seq);
    existing.push(reading);
    accepted += 1;
  }
  existing.sort((a, b) => a.seq - b.seq);
  store.set(deviceId, existing.slice(-MAX_PER_DEVICE));
  return { accepted, duplicates };
}

export function getReadings(deviceId: string, since?: Iso): TelemetryReading[] {
  const readings = store.get(deviceId) ?? [];
  if (!since) return readings;
  const threshold = new Date(since).getTime();
  if (Number.isNaN(threshold)) return readings;
  return readings.filter((reading) => new Date(reading.recordedAt).getTime() > threshold);
}

export function clearReadings(): void {
  store.clear();
}
