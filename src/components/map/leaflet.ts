import type { DivIcon } from "leaflet";

import type { NetworkNode, NodeKind } from "@/engine/types";

export type Leaflet = typeof import("leaflet");

export const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
export const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Routing: OSRM';

/** Linienfarben als Hex, weil Leaflet sie als SVG-Attribut setzt (keine CSS-Variablen). */
export const LINE = {
  road: "#2fbf71",
  air: "#4f8ef7",
  lastMile: "#9b7bf7",
  hq: "#22b8d4",
  open: "#8296a9",
  delayed: "#f2b01e",
  lost: "#ef4f4f",
} as const;

const KIND_COLOR: Record<NodeKind, string> = {
  hq: "var(--accent)",
  site: "var(--good)",
  airport: "var(--cold)",
  lab: "var(--violet)",
  depot: "var(--warn)",
};
const KIND_GLYPH: Record<NodeKind, string> = {
  hq: "T°",
  site: "S",
  airport: "✈",
  lab: "L",
  depot: "D",
};

export type LiveTone = "ok" | "warn" | "bad";

export interface LivePoint {
  id: string;
  lat: number;
  lng: number;
  tone: LiveTone;
  /** Text des Tooltips */
  label: string;
}

/** Pulsierender Marker für die aktuelle Position einer Sendung. */
export function liveIcon(L: Leaflet, tone: LiveTone): DivIcon {
  return L.divIcon({
    className: "",
    html: `<div class="tp-live" data-tone="${tone}"></div>`,
    iconSize: [16, 16],
    iconAnchor: [8, 8],
  });
}

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

export function nodeTooltip(node: NetworkNode): string {
  const lines = [`<strong>${escapeHtml(node.name)}</strong>`];
  lines.push(escapeHtml(node.address ?? `${node.city}, ${node.country}`));
  return lines.join("<br/>");
}

/**
 * Marker eines Standorts. Die Zentrale erhält ein beschriftetes Etikett, Flughäfen auf Wunsch
 * ihren IATA-Code; `badge` kennzeichnet z. B. eine Re-Icing-Station.
 */
export function nodeIcon(
  L: Leaflet,
  node: NetworkNode,
  options: { hqLabel?: string; showIata?: boolean; badge?: string } = {},
): DivIcon {
  if (node.kind === "hq" && options.hqLabel) {
    return L.divIcon({
      className: "",
      html: `<div class="tp-marker tp-marker-hq" style="height:26px;width:max-content;transform:translateX(-50%)">${escapeHtml(options.hqLabel)}</div>`,
      iconSize: [0, 26],
      iconAnchor: [0, 13],
    });
  }
  const base =
    node.kind === "airport" && options.showIata ? (node.iata ?? "✈") : KIND_GLYPH[node.kind];
  const glyph = options.badge ? `${base} ${options.badge}` : base;
  const width = glyph.length > 4 ? 52 : glyph.length > 1 ? 34 : 24;
  const background = options.badge ? "var(--accent)" : KIND_COLOR[node.kind];
  const color = options.badge ? "var(--on-accent)" : "#fff";
  return L.divIcon({
    className: "",
    html: `<div class="tp-marker" style="width:${width}px;height:24px;background:${background};color:${color}">${escapeHtml(glyph)}</div>`,
    iconSize: [width, 24],
    iconAnchor: [width / 2, 12],
  });
}
