/**
 * Simulierter Datenlogger hinter derselben Schnittstelle wie ein echter Anbieter
 * (LoggerProvider). Die Messungen stammen aus dem Wärmemodell in engine/telemetry; geliefert
 * wird nur, was der Logger zur Simulationszeit bereits übertragen hat.
 */
import { planOf } from "@/engine/routing";
import { type Telemetry, telemetryAt } from "@/engine/telemetry";
import type { Iso, Shipment, TelemetryReading } from "@/engine/types";

import type { LoggerProvider, TelemetryMessage } from "./logger";

export interface SimulationSource {
  shipments: readonly Shipment[];
  now: number;
}

function strip(reading: TelemetryReading & { receivedAt?: Iso }): TelemetryReading {
  const rest = { ...reading };
  delete rest.receivedAt;
  return rest;
}

export class SimulatedLoggerProvider implements LoggerProvider {
  readonly id = "simulation";
  readonly label = "ColdChain Control Simulation";

  constructor(private readonly source: () => SimulationSource) {}

  async fetchReadings(deviceId: string, since?: Iso): Promise<TelemetryReading[]> {
    const { shipments, now } = this.source();
    // Ein Gerät kann nacheinander mehrere Sendungen begleiten; maßgeblich ist die jüngste
    const shipment = [...shipments]
      .reverse()
      .find(
        (item) => item.loggerDeviceId === deviceId && item.route && item.status !== "cancelled",
      );
    const plan = shipment && planOf(shipment);
    if (!shipment || !plan) return [];
    return telemetryAt(shipment, plan, now)
      .readings.filter((reading) => !since || reading.recordedAt > since)
      .map(strip);
  }
}

/**
 * Letzte Übertragung als Nachricht, wie sie der Webhook POST /api/v1/telemetry erhält.
 * Nach einem Flug enthält sie alle im Flugmodus gepufferten Messungen.
 */
export function lastMessage(
  shipment: Shipment,
  telemetry: Telemetry,
): TelemetryMessage | undefined {
  const { lastSyncAt } = telemetry;
  if (lastSyncAt === null) return undefined;
  const batch = telemetry.readings.filter((reading) => reading.receivedAt === lastSyncAt);
  const last = batch[batch.length - 1];
  if (!last) return undefined;
  return {
    deviceId: shipment.loggerDeviceId,
    messageId: `${shipment.loggerDeviceId}-${String(last.seq).padStart(6, "0")}`,
    sentAt: lastSyncAt,
    readings: batch.map(strip),
  };
}
