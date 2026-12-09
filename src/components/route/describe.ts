import { getService } from "@/data/flights";
import { HQ_ROUTES } from "@/data/hqRoutes";
import { getNode } from "@/data/network";
import type { NetworkNode, PlanStep } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";

type T = (key: TKey, vars?: TVars) => string;

export const code = (node: NetworkNode) => node.iata ?? node.city;

/** Titel eines Schritts für Zeitplan und Karte. */
export function stepTitle(step: PlanStep, t: T): string {
  const from = getNode(step.fromNodeId);
  const to = getNode(step.toNodeId);
  switch (step.kind) {
    case "road": {
      const key =
        step.stage === "first_mile"
          ? "route.step.roadFirst"
          : (step.distanceKm ?? 0) > 150
            ? "route.step.roadFeeder"
            : "route.step.roadLast";
      return `${t(key)} · ${code(from)} → ${code(to)}`;
    }
    case "flight":
      return `${t("route.step.flight", { flightNo: step.flightNo ?? "" })} · ${code(from)} → ${code(to)}`;
    case "export":
      return `${t("route.step.export")} ${code(from)}`;
    case "transfer":
      return `${t("route.step.transfer")} ${code(from)}`;
    case "reicing":
      return `${t("route.step.reicing")} ${code(from)}`;
    case "import":
      return `${t("route.step.import")} ${code(from)}`;
  }
}

/** Bezeichnung eines Schritts allein aus seiner Kennung, auch wenn er nicht mehr zur Route gehört. */
export function stepIdLabel(stepId: string, t: T): string {
  const [kind = "", rest = ""] = stepId.split(/:(.*)/s);
  if (kind === "flight") {
    const service = getService(rest.split("@")[0] ?? "");
    return `${service.flightNo} ${service.fromIata} → ${service.toIata}`;
  }
  if (kind === "road") {
    const route = HQ_ROUTES.find((item) => item.id === rest);
    if (route)
      return `${code(getNode(route.fromNodeId))} → ${code(getNode(route.toNodeId))} (${route.via})`;
    const [from = "", to = ""] = rest.split(">");
    return `${code(getNode(from))} → ${code(getNode(to))}`;
  }
  const key: TKey =
    kind === "export"
      ? "route.step.export"
      : kind === "transfer"
        ? "route.step.transfer"
        : kind === "reicing"
          ? "route.step.reicing"
          : "route.step.import";
  return `${t(key)} ${code(getNode(rest))}`;
}
