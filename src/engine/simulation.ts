/**
 * Fortschreiben der Sendungen auf die Simulationszeit: Statuswechsel (abgeholt, zugestellt,
 * unbestätigt verfallen) und Warnungen. Die Funktion ist rein; der Store schreibt aus den gelieferten Ereignissen
 * den Audit Trail.
 */
import { planAlerts, telemetryAlerts } from "./alerts";
import { exposureEnd } from "./disruptions";
import { planOf } from "./routing";
import { telemetryAt } from "./telemetry";
import { MIN } from "./time";
import type { Alert, Disruption, Iso, RoutePlan, Shipment } from "./types";

export type SimEvent =
  | { kind: "lapse"; at: Iso; shipment: Shipment; plan: RoutePlan }
  | { kind: "pickup"; at: Iso; shipment: Shipment; plan: RoutePlan }
  | {
      kind: "deliver";
      at: Iso;
      shipment: Shipment;
      plan: RoutePlan;
      summary: DeliverySummary;
    }
  | { kind: "alert"; at: Iso; shipment: Shipment; alert: Alert };

export interface DeliverySummary {
  readings: number;
  minC: number | null;
  maxC: number | null;
  excursions: number;
  /** Abweichung von der zuerst zugesagten Zustellzeit in Minuten */
  delayMin: number;
}

export interface AdvanceResult {
  shipments: Shipment[];
  events: SimEvent[];
  changed: boolean;
}

const ms = (value: Iso) => new Date(value).getTime();
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const PLAN_PREFIX = "plan:";
const baseId = (id: string) => id.split("#")[0]!;

/** Führt erkannte Warnungen mit dem gespeicherten Stand zusammen; Quittierungen bleiben. */
function mergeAlerts(
  existing: readonly Alert[],
  detected: readonly Alert[],
  planned: readonly Alert[],
  now: Iso,
): { alerts: Alert[]; raised: Alert[] } {
  const alerts = existing.map((alert) => ({ ...alert }));
  const raised: Alert[] = [];

  for (const alert of detected) {
    const known = alerts.find((item) => item.id === alert.id);
    if (!known) {
      alerts.push(alert);
      raised.push(alert);
    } else {
      known.data = alert.data;
      known.endedAt = alert.endedAt;
    }
  }

  // Prozesswarnungen können enden und später erneut auftreten; jede Wiederkehr zählt neu
  for (const alert of planned) {
    const history = alerts.filter((item) => baseId(item.id) === alert.id);
    const open = history.find((item) => item.endedAt === undefined);
    if (open) open.data = alert.data;
    else {
      const next = {
        ...alert,
        id: history.length > 0 ? `${alert.id}#${history.length + 1}` : alert.id,
      };
      alerts.push(next);
      raised.push(next);
    }
  }
  for (const alert of alerts) {
    if (!alert.id.startsWith(PLAN_PREFIX) || alert.endedAt !== undefined) continue;
    if (!planned.some((item) => item.id === baseId(alert.id))) alert.endedAt = now;
  }
  return { alerts, raised };
}

/** Bringt alle offenen Sendungen auf den Stand `now`. */
export function advance(shipments: readonly Shipment[], now: number): AdvanceResult {
  const events: SimEvent[] = [];
  let changed = false;
  const nowIso = new Date(now).toISOString();

  const next = shipments.map((shipment) => {
    if (shipment.status === "unconfirmed") {
      // Ohne Bestätigung startet nichts; mit dem Abholtermin verfällt die Buchung
      const plan = planOf(shipment);
      if (!plan || now < ms(plan.pickupAt)) return shipment;
      const lapsed: Shipment = { ...shipment, status: "cancelled" };
      events.push({ kind: "lapse", at: plan.pickupAt, shipment: lapsed, plan });
      changed = true;
      return lapsed;
    }
    if (shipment.status !== "booked" && shipment.status !== "in_transit") return shipment;
    const plan = planOf(shipment);
    if (!plan) return shipment;
    let updated = shipment;
    const pickup = ms(plan.pickupAt);
    const eta = plan.eta === null ? null : ms(plan.eta);

    if (updated.status === "booked" && now >= pickup) {
      updated = { ...updated, status: "in_transit", pickedUpAt: plan.pickupAt };
      events.push({ kind: "pickup", at: plan.pickupAt, shipment: updated, plan });
    }
    const delivered = updated.status === "in_transit" && eta !== null && now >= eta;

    const telemetry = now >= pickup ? telemetryAt(updated, plan, now) : undefined;
    const detected = telemetry ? telemetryAlerts(updated, plan, telemetry.readings) : [];
    const merged = mergeAlerts(
      updated.alerts ?? [],
      detected,
      delivered ? [] : planAlerts(plan, now),
      nowIso,
    );
    if (delivered) {
      for (const alert of merged.alerts) alert.endedAt ??= plan.eta!;
    }
    if (!same(merged.alerts, updated.alerts ?? [])) {
      updated = { ...updated, alerts: merged.alerts };
    }
    for (const alert of merged.raised) {
      events.push({ kind: "alert", at: alert.at, shipment: updated, alert });
    }

    if (delivered) {
      updated = { ...updated, status: "delivered", deliveredAt: plan.eta! };
      const values = (telemetry?.readings ?? []).map((reading) => reading.temperatureC);
      events.push({
        kind: "deliver",
        at: plan.eta!,
        shipment: updated,
        plan,
        summary: {
          readings: values.length,
          minC: values.length > 0 ? Math.min(...values) : null,
          maxC: values.length > 0 ? Math.max(...values) : null,
          excursions: merged.alerts.filter((alert) => alert.type === "excursion").length,
          delayMin: updated.route ? Math.round((eta! - ms(updated.route.originalEta)) / MIN) : 0,
        },
      });
    }
    if (updated !== shipment) changed = true;
    return updated;
  });

  const rank = { lapse: 0, pickup: 0, alert: 1, deliver: 2 } as const;
  events.sort((a, b) => a.at.localeCompare(b.at) || rank[a.kind] - rank[b.kind]);
  return { shipments: changed ? next : [...shipments], events, changed };
}

/** Darf die Störung noch aufgehoben werden, ohne Vergangenes zu ändern? */
export function clearable(shipment: Shipment, disruption: Disruption, now: number): boolean {
  if (disruption.clearedAt) return false;
  if (disruption.kind === "tarmac_heat") return exposureEnd(disruption) > now;
  const without: Shipment = {
    ...shipment,
    disruptions: shipment.disruptions?.filter((item) => item.id !== disruption.id),
  };
  const step = planOf(without)?.steps.find((item) => item.id === disruption.stepId);
  // Ohne die Störung dürfte der Schritt nicht schon in der Vergangenheit enden
  return !step || step.end === null || new Date(step.end).getTime() >= now;
}
