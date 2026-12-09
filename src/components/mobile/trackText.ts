import type { LiveTone } from "@/components/map/leaflet";
import type { Tone } from "@/components/ui/Pill";
import type { TemperatureState, TrackingStep, TrackingView } from "@/engine/tracking";
import type { Lang } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";
import { formatDuration } from "@/lib/format";

type T = (key: TKey, vars?: TVars) => string;

const minutesUntil = (iso: string, from: string) =>
  (new Date(iso).getTime() - new Date(from).getTime()) / 60000;

/** Titel eines Schritts, z. B. „Flug TPX 753 · SIN → SYD“. */
export function trackStepTitle(step: TrackingStep, t: T): string {
  switch (step.kind) {
    case "road": {
      const key: TKey =
        step.stage === "first_mile"
          ? "route.step.roadFirst"
          : step.longHaul
            ? "route.step.roadFeeder"
            : "route.step.roadLast";
      return `${t(key)} · ${step.from} → ${step.to}`;
    }
    case "flight":
      return `${t("route.step.flight", { flightNo: step.flightNo ?? "" })} · ${step.from} → ${step.to}`;
    case "export":
      return `${t("route.step.export")} ${step.from}`;
    case "transfer":
      return `${t("route.step.transfer")} ${step.from}`;
    case "reicing":
      return `${t("route.step.reicing")} ${step.from}`;
    case "import":
      return `${t("route.step.import")} ${step.from}`;
  }
}

/** Wo die Sendung gerade ist, in einem Satz. */
export function positionText(view: TrackingView, t: T, lang: Lang): string {
  const { position } = view;
  const step = view.steps[position.stepIndex];
  switch (position.phase) {
    case "before_pickup":
      return t("live.beforePickup", {
        duration: formatDuration(minutesUntil(view.pickupAt, view.asOf), lang),
      });
    case "delivered":
      return t("live.delivered", { node: view.destination.city });
    case "waiting":
      return view.eta === null
        ? t("live.waitingNoConnection", { node: position.place ?? "" })
        : t("live.waitingReceiving", { node: position.place ?? "" });
    case "moving":
    case "ground":
      return step ? trackStepTitle(step, t) : (position.place ?? "");
  }
}

/** Restzeit des laufenden Schritts bzw. bis zur Zustellung. */
export function remainingText(view: TrackingView, t: T, lang: Lang): string | undefined {
  const { position } = view;
  const step = view.steps[position.stepIndex];
  if (step?.end && (position.phase === "moving" || position.phase === "ground")) {
    return t("live.stepEnds", {
      duration: formatDuration(minutesUntil(step.end, view.asOf), lang),
    });
  }
  if (position.phase === "waiting" && view.eta !== null) {
    return t("live.etaIn", { duration: formatDuration(minutesUntil(view.eta, view.asOf), lang) });
  }
  return undefined;
}

/** Anteil der Laufzeit zwischen Abholung und Zustellung, 0 bis 1. */
export function progressOf(view: TrackingView): number {
  if (view.position.phase === "delivered") return 1;
  if (view.position.phase === "before_pickup") return 0;
  const end = view.eta ?? view.plannedEta;
  const total = minutesUntil(end, view.pickupAt);
  if (total <= 0) return 0;
  return Math.min(0.97, Math.max(0.03, minutesUntil(view.asOf, view.pickupAt) / total));
}

export const TEMPERATURE_KEY: Record<TemperatureState, TKey> = {
  pending: "track.temp.pending",
  ok: "track.temp.ok",
  warning: "track.temp.warning",
  excursion: "track.temp.excursion",
};

export const TEMPERATURE_TONE: Record<TemperatureState, Tone> = {
  pending: "idle",
  ok: "good",
  warning: "warn",
  excursion: "bad",
};

/** Farbe des Positionsmarkers aus Kühlkette und Zeitplan. */
export function markerTone(view: TrackingView): LiveTone {
  if (view.temperature.state === "excursion" || view.eta === null) return "bad";
  if (view.temperature.state === "warning" || (view.delayMin ?? 0) > 0) return "warn";
  return "ok";
}
