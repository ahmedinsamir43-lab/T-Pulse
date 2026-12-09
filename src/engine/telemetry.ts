/**
 * Simulierter Datenlogger. Aus Zeitplan, Störungen und einem einfachen Wärmemodell der
 * Verpackung entstehen die Messungen, die ein echter Logger über die Schnittstelle
 * (integrations/logger) liefern würde.
 *
 * Wärmemodell: Das Kühlmittel hält den Nutzraum nahe seiner Phasenwechseltemperatur und
 * verbraucht sich umso schneller, je wärmer die Umgebung ist. Bei der Referenzumgebung der
 * Qualifizierung reicht es für die Haltezeit; ist die Reserve fast aufgebraucht, folgt der
 * Nutzraum zunehmend der Umgebung. Ein Re-Icing stellt die Reserve wieder her.
 *
 * Die Messreihe ist eine reine Funktion ihrer Eingaben (kein Zufall zur Laufzeit) und
 * kausal: Eine Störung oder Umplanung ändert nur Werte nach ihrem Zeitpunkt. Deshalb wird
 * nichts gespeichert; die Reihe lässt sich jederzeit identisch neu berechnen.
 */
import { getLoggerType, getPackaging } from "@/data/equipment";

import { whereabouts } from "./progress";
import { MIN } from "./time";
import type { Iso, PlanStep, RoutePlan, Shipment, TelemetryReading } from "./types";

/** Umgebungstemperaturen der Abschnitte in °C */
export const AMBIENT = {
  /** Temperaturgeführtes Fahrzeug */
  vehicle: 19,
  /** Luftfrachtlager und Cool-Chain-Center */
  warehouse: 21,
  /** Frachtraum im Flug */
  aircraft: 17,
  /** Zollverschluss ohne Temperaturführung */
  customsHold: 26,
} as const;

/** Nach der Landung bucht sich der Logger mit Verzögerung wieder ins Netz ein */
export const RECONNECT_MIN = 10;
/** Re-Icing: Minuten bis zum Öffnen der Box und Dauer des Kühlmitteltauschs */
export const REICING_LEAD_MIN = 20;
export const REICING_OPEN_MIN = 12;
export const LIGHT_ALARM_LUX = 50;
export const SHOCK_ALARM_G = 6;
export const BATTERY_ALARM_PCT = 20;

export interface ThermalModel {
  /** Phasenwechsel- bzw. Sublimationstemperatur des Kühlmittels */
  coreC: number;
  /** Umgebung, bei der die Reserve genau für die Haltezeit reicht */
  refC: number;
  /** Anteil der Differenz zur Umgebung, der bei voller Reserve im Nutzraum ankommt */
  leak: number;
  /** Reserve, unterhalb der die Pufferwirkung nachlässt */
  fadeAt: number;
  /** Zeitkonstante des Nutzraums in Minuten */
  tauMin: number;
  /** Zusätzlicher Wärmeeintrag bei geöffneter Box */
  openGain: number;
  /** Rauschen des Fühlers (Standardabweichung) */
  noiseC: number;
}

export function thermalModel(shipment: Shipment): ThermalModel {
  const dryIce = getPackaging(shipment.packagingId).coolant === "dry_ice";
  return {
    coreC: dryIce ? -78.5 : (shipment.minC + shipment.maxC) / 2,
    refC: 23,
    leak: dryIce ? 0.03 : 0.055,
    fadeAt: 0.15,
    tauMin: 20,
    openGain: dryIce ? 0.05 : 0.15,
    noiseC: dryIce ? 0.2 : 0.04,
  };
}

// ---------------------------------------------------------------------------------------------
// Deterministische Streuung
// ---------------------------------------------------------------------------------------------

function hash(text: string): number {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) {
    value ^= text.charCodeAt(index);
    value = Math.imul(value, 16777619);
  }
  return value >>> 0;
}

/** Gleichverteilter Wert in [0, 1) aus Gerät, laufender Nummer und Kanal. */
function unit(seed: number, index: number, channel: number): number {
  let value = (seed ^ Math.imul(index + 1, 0x9e3779b1) ^ Math.imul(channel + 1, 0x85ebca6b)) >>> 0;
  value = Math.imul(value ^ (value >>> 15), 0x2c1b3c6d);
  value = Math.imul(value ^ (value >>> 12), 0x297a2d39);
  return ((value ^ (value >>> 15)) >>> 0) / 4294967296;
}

/** Näherung einer Normalverteilung mit Standardabweichung 1. */
function gauss(seed: number, index: number, channel: number): number {
  return (
    (unit(seed, index, channel) +
      unit(seed, index, channel + 31) +
      unit(seed, index, channel + 62)) *
      2 -
    3
  );
}

// ---------------------------------------------------------------------------------------------
// Ereignisse entlang des Zeitplans
// ---------------------------------------------------------------------------------------------

const ms = (value: Iso) => new Date(value).getTime();
const GROUND = new Set<PlanStep["kind"]>(["export", "transfer", "reicing", "import"]);

interface Span {
  from: number;
  to: number;
}

interface Timed extends Span {
  step: PlanStep;
}

interface Scene {
  pickup: number;
  steps: Timed[];
  flights: Span[];
  /** Box geöffnet */
  openings: (Span & { planned: boolean })[];
  unplanned: Span[];
  heat: (Span & { ambientC: number })[];
  customsHold: Span[];
  reiced: number[];
  shocks: { at: number; g: number }[];
}

function scene(shipment: Shipment, plan: RoutePlan): Scene {
  const seed = hash(shipment.loggerDeviceId);
  const steps: Timed[] = [];
  for (const step of plan.steps) {
    if (step.start !== null && step.end !== null) {
      steps.push({ step, from: ms(step.start), to: ms(step.end) });
    }
  }
  const flights = steps.filter((item) => item.step.kind === "flight");
  const openings: Scene["openings"] = [];
  const reiced: number[] = [];
  const shocks: Scene["shocks"] = [];

  steps.forEach((item, index) => {
    const { step, from, to } = item;
    if (step.kind === "reicing") {
      // Der Kühlmitteltausch steht am Anfang des Aufenthalts und findet im Kühlraum statt: die
      // frischen Akkus wirken ab dem Öffnen, der Lichtsensor schlägt an, Wärme dringt nicht
      // ein. Die Haltezeit im Plan beginnt vorsichtshalber erst mit dem Ende des Schritts.
      const at = from + Math.min(REICING_LEAD_MIN * MIN, (to - from) * 0.25);
      openings.push({ from: at, to: Math.min(at + REICING_OPEN_MIN * MIN, to), planned: true });
      reiced.push(at);
    }
    // Umschlag: Entladen nach der Straße, Verladen vor und Entladen nach dem Flug
    if (step.kind === "road")
      shocks.push({ at: to - 4 * MIN, g: 1.2 + unit(seed, index, 7) * 1.6 });
    if (step.kind === "flight") {
      shocks.push({ at: from - 25 * MIN, g: 1.4 + unit(seed, index, 8) * 1.8 });
      shocks.push({ at: to + 18 * MIN, g: 1.4 + unit(seed, index, 9) * 1.8 });
    }
  });
  // Bei einem Teil der Geräte fällt die Verladung auf den ersten Flug grob aus
  const firstFlight = flights[0];
  if (firstFlight && seed % 4 === 0) {
    shocks.push({ at: firstFlight.from - 32 * MIN, g: 6.6 + unit(seed, 0, 10) * 1.8 });
  }

  const heat: Scene["heat"] = [];
  const customsHold: Span[] = [];
  for (const disruption of shipment.disruptions ?? []) {
    const reported = ms(disruption.reportedAt);
    const cleared = disruption.clearedAt ? ms(disruption.clearedAt) : Number.POSITIVE_INFINITY;
    if (disruption.kind === "tarmac_heat") {
      heat.push({
        from: reported,
        to: Math.min(reported + (disruption.durationMin ?? 0) * MIN, cleared),
        ambientC: disruption.ambientC ?? 45,
      });
    }
    if (disruption.kind === "customs_hold") {
      const target = steps.find((item) => item.step.id === disruption.stepId);
      if (!target) continue;
      // Reguläre Abfertigung im Lager, danach Zollverschluss; Beschau mit geöffneter Box
      const from = Math.max(reported, target.from + target.step.requiredMin * MIN);
      const to = Math.min(target.to, cleared);
      if (to > from) customsHold.push({ from, to });
      const inspection = Math.max(reported, target.from) + 90 * MIN;
      if (inspection < cleared && inspection + 8 * MIN <= Math.max(target.to, cleared)) {
        openings.push({ from: inspection, to: inspection + 8 * MIN, planned: false });
      }
    }
  }
  return {
    pickup: ms(plan.pickupAt),
    steps,
    flights,
    openings,
    unplanned: openings.filter((item) => !item.planned),
    heat,
    customsHold,
    reiced,
    shocks,
  };
}

const within = (spans: readonly Span[], time: number) =>
  spans.some((span) => span.from <= time && time < span.to);

function stepAt(current: Scene, time: number): PlanStep | undefined {
  return current.steps.find((item) => item.from <= time && time < item.to)?.step;
}

/** Umgebungstemperatur der Sendung zu einem Zeitpunkt. */
function ambientAt(current: Scene, time: number): number {
  const step = stepAt(current, time);
  // Flugfeld-Hitze wirkt nur am Boden, nicht im Fahrzeug oder im Flug
  if (!step || GROUND.has(step.kind)) {
    const exposure = current.heat.find((span) => span.from <= time && time < span.to);
    if (exposure) return exposure.ambientC;
  }
  if (!step) return AMBIENT.warehouse;
  if (step.kind === "road") return AMBIENT.vehicle;
  if (step.kind === "flight") return AMBIENT.aircraft;
  return within(current.customsHold, time) ? AMBIENT.customsHold : AMBIENT.warehouse;
}

// ---------------------------------------------------------------------------------------------
// Messreihe
// ---------------------------------------------------------------------------------------------

export interface Trace {
  readings: TelemetryReading[];
  /** Kühlmittelreserve des Modells je Messung (1 = frisch konditioniert) */
  reserve: number[];
}

const round = (value: number, digits: number) => {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
};

/** Messungen des Loggers von der Abholung bis `until`, im Messintervall des Geräts. */
export function simulateLogger(shipment: Shipment, plan: RoutePlan, until: number): Trace {
  const type = getLoggerType(shipment.loggerTypeId);
  const model = thermalModel(shipment);
  const current = scene(shipment, plan);
  const seed = hash(shipment.loggerDeviceId);
  const holdMin = shipment.holdTimeH * 60;
  const interval = type.measureIntervalMin;
  const has = (kind: string) => type.sensors.some((sensor) => sensor.kind === kind);
  const blend = 1 - Math.exp(-1 / model.tauMin);
  const drainPerMin = (100 / (type.batteryDays * 24 * 60)) * 2.5;

  const readings: TelemetryReading[] = [];
  const reserve: number[] = [];
  let level = 1;
  let inside = model.coreC + model.leak * (ambientAt(current, current.pickup) - model.coreC);
  let battery = 100 - (seed % 6);
  let light = 0;
  let shock = 0;
  let pendingReice = [...current.reiced].sort((a, b) => a - b);

  const total = Math.floor((until - current.pickup) / MIN);
  for (let minute = 0; minute <= total; minute += 1) {
    const time = current.pickup + minute * MIN;
    const ambient = ambientAt(current, time);
    const open = within(current.openings, time);
    // Nur ungeplantes Öffnen (z. B. Zollbeschau) setzt die Ware der Umgebung aus
    const exposed = within(current.unplanned, time);

    if (minute > 0) {
      while (pendingReice.length > 0 && pendingReice[0]! <= time) {
        level = 1;
        pendingReice = pendingReice.slice(1);
      }
      const load = Math.max(0.1, (ambient - model.coreC) / (model.refC - model.coreC));
      level = Math.max(0, level - load / holdMin);
      const fade = level >= model.fadeAt ? 0 : (1 - level / model.fadeAt) ** 2;
      const coupling = model.leak + (1 - model.leak) * fade + (exposed ? model.openGain : 0);
      const target = model.coreC + Math.min(1, coupling) * (ambient - model.coreC);
      inside += (target - inside) * blend;
      battery = Math.max(0, battery - drainPerMin);
    }

    // Höchstwerte seit der letzten Messung
    if (open) light = Math.max(light, 350 + unit(seed, minute, 3) * 500);
    for (const event of current.shocks) {
      if (event.at > time - MIN && event.at <= time) shock = Math.max(shock, event.g);
    }

    if (minute % interval !== 0) continue;
    const seq = minute / interval;
    const step = stepAt(current, time);
    const flying = step?.kind === "flight";
    const moving = step?.kind === "road";
    const base = moving
      ? 0.15 + unit(seed, seq, 4) * 0.45
      : flying
        ? 0.08 + unit(seed, seq, 4) * 0.3
        : 0.02 + unit(seed, seq, 4) * 0.06;
    const lightLux = Math.round(light);
    const shockG = round(Math.max(shock, base), 2);
    const reading: TelemetryReading = {
      seq,
      recordedAt: new Date(time).toISOString(),
      temperatureC: round(inside + gauss(seed, seq, 1) * model.noiseC, 2),
      ambientC: round(ambient + Math.sin(minute / 47) * 0.5 + gauss(seed, seq, 2) * 0.2, 1),
      batteryPct: Math.round(battery),
    };
    if (has("light")) reading.lightLux = lightLux;
    if (has("shock")) reading.shockG = shockG;
    if (has("humidity")) reading.humidityPct = Math.round(42 + Math.sin(minute / 190) * 4);
    if (has("location") && !flying) {
      const place = whereabouts(plan, time);
      reading.location = {
        lat: round(place.lat, 5),
        lng: round(place.lng, 5),
        accuracyM: moving ? 12 : 600,
        source: moving ? "gnss" : "cell",
      };
    }
    const flags: NonNullable<TelemetryReading["flags"]> = {};
    if (flying) flags.flightMode = true;
    if (lightLux > LIGHT_ALARM_LUX) flags.lightAlarm = true;
    if (shockG >= SHOCK_ALARM_G) flags.shockAlarm = true;
    if (Object.keys(flags).length > 0) reading.flags = flags;
    readings.push(reading);
    reserve.push(round(level, 4));
    light = 0;
    shock = 0;
  }
  return { readings, reserve };
}

// ---------------------------------------------------------------------------------------------
// Übertragung
// ---------------------------------------------------------------------------------------------

/** Messung mit dem Zeitpunkt, zu dem sie in der Leitstelle vorlag. */
export interface LoggedReading extends TelemetryReading {
  receivedAt: Iso;
}

export interface Telemetry {
  /** Bis `now` übertragene Messungen */
  readings: LoggedReading[];
  /** Aufgezeichnet, aber noch nicht übertragen (Flugmodus, Sendeintervall) */
  buffered: number;
  lastSyncAt: Iso | null;
  flightMode: boolean;
  /** Logger ohne Funk: Daten liegen erst nach dem Auslesen am Ziel vor */
  offline: boolean;
}

interface Cached {
  key: string;
  horizon: number;
  logged: LoggedReading[];
}

const cache = new Map<string, Cached>();
const BLOCK = 6 * 60 * MIN;

function compute(shipment: Shipment, plan: RoutePlan, horizon: number): LoggedReading[] {
  const type = getLoggerType(shipment.loggerTypeId);
  const pickup = ms(plan.pickupAt);
  const eta = plan.eta === null ? null : ms(plan.eta);
  const transmit = type.transmitIntervalMin === undefined ? null : type.transmitIntervalMin * MIN;
  const flights = plan.steps
    .filter((step) => step.kind === "flight" && step.start !== null && step.end !== null)
    .map((step) => ({ from: ms(step.start!), to: ms(step.end!) + RECONNECT_MIN * MIN }));

  const receivedAt = (recorded: number): number => {
    // Am Ziel wird der Logger gestoppt und vollständig ausgelesen
    if (transmit === null) return eta ?? Number.POSITIVE_INFINITY;
    let tick = pickup + Math.ceil((recorded - pickup) / transmit) * transmit;
    for (const flight of flights) {
      if (tick >= flight.from && tick < flight.to) {
        tick = pickup + Math.ceil((flight.to - pickup) / transmit) * transmit;
      }
    }
    return eta !== null && tick > eta ? eta : tick;
  };

  return simulateLogger(shipment, plan, horizon).readings.map((reading) => {
    const at = receivedAt(ms(reading.recordedAt));
    return {
      ...reading,
      receivedAt: Number.isFinite(at) ? new Date(at).toISOString() : "9999-12-31T00:00:00.000Z",
    };
  });
}

/**
 * Stand der Telemetrie zur Zeit `now`: was der Logger bis dahin übertragen hat. Im Flug
 * zeichnet er weiter auf und liefert die Werte nach der Landung nach.
 */
export function telemetryAt(shipment: Shipment, plan: RoutePlan, now: number): Telemetry {
  const type = getLoggerType(shipment.loggerTypeId);
  const pickup = ms(plan.pickupAt);
  const eta = plan.eta === null ? null : ms(plan.eta);
  const offline = type.transmitIntervalMin === undefined;
  if (now < pickup) {
    return { readings: [], buffered: 0, lastSyncAt: null, flightMode: false, offline };
  }
  const horizon = eta ?? Math.ceil((now + 1) / BLOCK) * BLOCK;
  const key = JSON.stringify([
    shipment.loggerDeviceId,
    plan.pickupAt,
    plan.steps.map((step) => [step.id, step.start, step.end]),
    shipment.disruptions ?? [],
  ]);
  let entry = cache.get(shipment.id);
  if (!entry || entry.key !== key || entry.horizon !== horizon) {
    entry = { key, horizon, logged: compute(shipment, plan, horizon) };
    cache.set(shipment.id, entry);
  }
  const nowIso = new Date(now).toISOString();
  const recorded = entry.logged.filter((reading) => reading.recordedAt <= nowIso);
  const readings = recorded.filter((reading) => reading.receivedAt <= nowIso);
  const last = readings[readings.length - 1];
  const flightMode = plan.steps.some(
    (step) =>
      step.kind === "flight" &&
      step.start !== null &&
      step.end !== null &&
      ms(step.start) <= now &&
      now < ms(step.end),
  );
  return {
    readings,
    buffered: recorded.length - readings.length,
    lastSyncAt: last?.receivedAt ?? null,
    flightMode,
    offline,
  };
}
