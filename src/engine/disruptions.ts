/**
 * Störungen der Transportkette. Eine Störung hängt an einem Schritt (z. B. import:bos) und
 * verlängert ihn oder streicht einen Flug. Die Voreinstellungen entsprechen den typischen
 * Fällen der Leitstelle.
 */
import type { Disruption, DisruptionKind, RoutePlan } from "./types";

export type DisruptionPreset =
  "traffic_first_mile" | "flight_delay_main" | "flight_cancelled_first" | "customs_import";

export const PRESETS: Record<DisruptionPreset, { kind: DisruptionKind; delayMin: number }> = {
  traffic_first_mile: { kind: "traffic", delayMin: 90 },
  flight_delay_main: { kind: "flight_delay", delayMin: 180 },
  flight_cancelled_first: { kind: "flight_cancelled", delayMin: 0 },
  customs_import: { kind: "customs_hold", delayMin: 24 * 60 },
};

export const PRESET_ORDER: DisruptionPreset[] = [
  "traffic_first_mile",
  "flight_delay_main",
  "flight_cancelled_first",
  "customs_import",
];

/** Schritt des aktuellen Plans, auf den die Voreinstellung wirkt. */
export function presetTarget(plan: RoutePlan, preset: DisruptionPreset): string | undefined {
  const flights = plan.steps.filter((step) => step.kind === "flight");
  switch (preset) {
    case "traffic_first_mile":
      return plan.steps.find((step) => step.kind === "road" && step.stage === "first_mile")?.id;
    case "flight_cancelled_first":
      return flights[0]?.id;
    case "flight_delay_main":
      // Hauptlauf = längster Flug der Kette
      return [...flights].sort((a, b) => b.requiredMin - a.requiredMin)[0]?.id;
    case "customs_import":
      return plan.steps.find((step) => step.kind === "import")?.id;
  }
}

export function createDisruption(
  plan: RoutePlan,
  preset: DisruptionPreset,
  existing: readonly Disruption[],
  now: Date,
): Disruption | undefined {
  const stepId = presetTarget(plan, preset);
  if (!stepId) return undefined;
  const { kind, delayMin } = PRESETS[preset];
  return {
    id: `D${String(existing.length + 1).padStart(2, "0")}`,
    kind,
    stepId,
    delayMin,
    reportedAt: now.toISOString(),
  };
}
