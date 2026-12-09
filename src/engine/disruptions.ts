/**
 * Störungen der Transportkette. Eine Störung hängt an einem Schritt (z. B. import:bos) und
 * verlängert ihn oder streicht einen Flug; Flugfeld-Hitze verlängert nichts, sondern setzt
 * die Sendung für eine begrenzte Zeit hoher Umgebungstemperatur aus. Die Voreinstellungen
 * entsprechen den typischen Fällen der Leitstelle und wirken immer auf den Teil der Kette,
 * der zur aktuellen Zeit noch bevorsteht oder gerade läuft.
 */
import type { Disruption, DisruptionKind, PlanStep, RoutePlan } from "./types";

export type DisruptionPreset =
  "traffic" | "tarmac_heat" | "customs_import" | "flight_delay_main" | "flight_cancelled";

export const PRESETS: Record<
  DisruptionPreset,
  { kind: DisruptionKind; delayMin: number; durationMin?: number; ambientC?: number }
> = {
  traffic: { kind: "traffic", delayMin: 90 },
  tarmac_heat: { kind: "tarmac_heat", delayMin: 0, durationMin: 45, ambientC: 45 },
  customs_import: { kind: "customs_hold", delayMin: 24 * 60 },
  flight_delay_main: { kind: "flight_delay", delayMin: 180 },
  flight_cancelled: { kind: "flight_cancelled", delayMin: 0 },
};

/** Die drei Demo-Trigger zuerst, danach weitere Störungen. */
export const PRESET_ORDER: DisruptionPreset[] = [
  "traffic",
  "tarmac_heat",
  "customs_import",
  "flight_delay_main",
  "flight_cancelled",
];

const GROUND = new Set<PlanStep["kind"]>(["export", "transfer", "reicing", "import"]);

const time = (value: string | null) => (value === null ? null : new Date(value).getTime());
const unfinished = (step: PlanStep, now: number) => {
  const end = time(step.end);
  return end === null || end > now;
};
const notDeparted = (step: PlanStep, now: number) => {
  const start = time(step.start);
  return start === null || start > now;
};

/** Schritt des aktuellen Plans, auf den die Voreinstellung zur Zeit `now` wirkt. */
export function presetTarget(
  plan: RoutePlan,
  preset: DisruptionPreset,
  now: number,
): string | undefined {
  const flights = plan.steps.filter((step) => step.kind === "flight");
  switch (preset) {
    case "traffic":
      // Nächster Straßenabschnitt, der noch nicht abgeschlossen ist
      return plan.steps.find(
        (step) => step.kind === "road" && step.end !== null && unfinished(step, now),
      )?.id;
    case "tarmac_heat":
      // Nur während eines Bodenaufenthalts am Flughafen
      return plan.steps.find((step) => {
        const start = time(step.start);
        const end = time(step.end);
        return GROUND.has(step.kind) && start !== null && end !== null && start <= now && now < end;
      })?.id;
    case "flight_cancelled":
      return flights.find((step) => notDeparted(step, now))?.id;
    case "flight_delay_main": {
      // Hauptlauf = längster Flug der Kette
      const main = [...flights].sort((a, b) => b.requiredMin - a.requiredMin)[0];
      return main && notDeparted(main, now) ? main.id : undefined;
    }
    case "customs_import":
      return plan.steps.find((step) => step.kind === "import" && unfinished(step, now))?.id;
  }
}

/** Ende der Wirkung einer Flugfeld-Hitze; andere Störungen wirken über ihren Schritt. */
export function exposureEnd(disruption: Disruption): number {
  return new Date(disruption.reportedAt).getTime() + (disruption.durationMin ?? 0) * 60000;
}

export function createDisruption(
  plan: RoutePlan,
  preset: DisruptionPreset,
  existing: readonly Disruption[],
  now: Date,
): Disruption | undefined {
  const stepId = presetTarget(plan, preset, now.getTime());
  if (!stepId) return undefined;
  const { kind, delayMin, durationMin, ambientC } = PRESETS[preset];
  return {
    id: `D${String(existing.length + 1).padStart(2, "0")}`,
    kind,
    stepId,
    delayMin,
    reportedAt: now.toISOString(),
    ...(durationMin !== undefined ? { durationMin, ambientC } : {}),
  };
}
