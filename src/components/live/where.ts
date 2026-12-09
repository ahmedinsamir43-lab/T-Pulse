import { code, stepTitle } from "@/components/route/describe";
import { getNode } from "@/data/network";
import type { Whereabouts } from "@/engine/progress";
import type { LiveTone } from "@/components/map/leaflet";
import type { Lang, RoutePlan, Shipment } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";
import { formatDuration } from "@/lib/format";

type T = (key: TKey, vars?: TVars) => string;

/** Aufenthaltsort in Worten, z. B. „Im Flug TPX401 · FRA → BOS“. */
export function whereText(plan: RoutePlan, place: Whereabouts, now: number, t: T, lang: Lang) {
  const step = plan.steps[place.stepIndex];
  const node = place.nodeId ? code(getNode(place.nodeId)) : "";
  switch (place.phase) {
    case "before_pickup":
      return t("live.beforePickup", {
        duration: formatDuration((new Date(plan.pickupAt).getTime() - now) / 60000, lang),
      });
    case "delivered":
      return t("live.delivered", { node: getNode(place.nodeId ?? "").name });
    case "waiting":
      return plan.eta === null
        ? t("live.waitingNoConnection", { node })
        : t("live.waitingReceiving", { node });
    case "moving":
    case "ground":
      return step ? stepTitle(step, t) : node;
  }
}

/** Restzeit des laufenden Schritts bzw. bis zur Zustellung. */
export function remainingText(plan: RoutePlan, place: Whereabouts, now: number, t: T, lang: Lang) {
  const step = plan.steps[place.stepIndex];
  if (step?.end && (place.phase === "moving" || place.phase === "ground")) {
    return t("live.stepEnds", {
      duration: formatDuration((new Date(step.end).getTime() - now) / 60000, lang),
    });
  }
  if (place.phase === "waiting" && plan.eta !== null) {
    return t("live.etaIn", {
      duration: formatDuration((new Date(plan.eta).getTime() - now) / 60000, lang),
    });
  }
  return undefined;
}

/** Ampel einer Sendung aus Zeitplan und unquittierten Warnungen. */
export function liveTone(shipment: Shipment, plan: RoutePlan): LiveTone {
  const pending = (shipment.alerts ?? []).filter((alert) => !alert.ackAt && !alert.endedAt);
  if (plan.risk === "breach" || plan.risk === "missed") return "bad";
  if (pending.some((alert) => alert.severity === "critical")) return "bad";
  if (plan.risk === "at_risk" || pending.some((alert) => alert.severity === "warning"))
    return "warn";
  return "ok";
}
