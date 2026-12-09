"use client";

import "leaflet/dist/leaflet.css";

import type { LayerGroup, Map as LeafletMap } from "leaflet";
import { useEffect, useRef, useState } from "react";

import { HQ_ROUTES } from "@/data/hqRoutes";
import { getNode, NODES, orgNode } from "@/data/network";
import { STUDIES } from "@/data/studies";
import { greatCircle } from "@/engine/geo";
import type { NetworkNode, NodeKind } from "@/engine/types";

export type MapView = "rheinMain" | "world";

const TILE_URL = "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> · Routing: OSRM';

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

/** Farbe je Route; durchgezogen = Standardroute, gestrichelt = Alternative. */
export const ROUTE_STYLE: Record<string, { color: string; dash?: string }> = {
  "hq-fra-sued-a5": { color: "#22b8d4" },
  "hq-fra-sued-hoechst": { color: "#22b8d4", dash: "8 8" },
  "hq-fra-nord-a5": { color: "#9b7bf7" },
  "hq-fra-nord-a66": { color: "#9b7bf7", dash: "8 8" },
};

const RHEIN_MAIN_NODES = new Set(["tsafe-hq", "fra-ccs", "fra-lcc", "site-ukf"]);

function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);
}

function tooltip(node: NetworkNode): string {
  const lines = [`<strong>${escapeHtml(node.name)}</strong>`];
  if (node.address) lines.push(escapeHtml(node.address));
  else lines.push(escapeHtml(`${node.city}, ${node.country}`));
  return lines.join("<br/>");
}

/**
 * Netzwerkkarte: TSafe-Zentrale, Standorte, Flughäfen, Labore, Straßenrouten von der
 * Zentrale zum Frankfurter Flughafen (OSRM) und Relationen der Studien (Großkreis).
 * Herkunft: Leaflet/OSM-Ansatz aus route-optimizer (components/dashboard/FleetMap.tsx).
 */
export function NetworkMap({
  view,
  activeRouteId,
  hqLabel,
  className = "",
}: {
  view: MapView;
  activeRouteId?: string;
  hqLabel: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<typeof import("leaflet") | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((module) => {
      if (cancelled || !container.current || mapRef.current) return;
      const L = module.default ?? module;
      leafletRef.current = L;
      const map = L.map(container.current, {
        zoomControl: true,
        worldCopyJump: false,
        minZoom: 1,
        zoomSnap: 0.25,
      });
      L.tileLayer(TILE_URL, { attribution: ATTRIBUTION, maxZoom: 18 }).addTo(map);
      layerRef.current = L.layerGroup().addTo(map);
      mapRef.current = map;
      setReady(true);
    });
    return () => {
      cancelled = true;
      mapRef.current?.remove();
      mapRef.current = null;
      layerRef.current = null;
    };
  }, []);

  // Ansicht: Ausschnitt setzen
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    map.invalidateSize();
    const points =
      view === "rheinMain"
        ? [
            ...HQ_ROUTES.flatMap((route) => route.path),
            ...NODES.filter((node) => RHEIN_MAIN_NODES.has(node.id)).map(
              (node) => [node.lat, node.lng] as [number, number],
            ),
          ]
        : NODES.map((node) => [node.lat, node.lng] as [number, number]);
    map.fitBounds(L.latLngBounds(points), { padding: [40, 40] });
  }, [ready, view]);

  // Inhalte: Routen, Relationen, Marker
  useEffect(() => {
    const L = leafletRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !layer) return;
    layer.clearLayers();

    if (view === "world") {
      for (const study of STUDIES) {
        const from = getNode(study.lane.originAirportId);
        const to = getNode(study.lane.destAirportId);
        const destination = orgNode(study.destOrgId);
        L.polyline(greatCircle([from.lat, from.lng], [to.lat, to.lng]), {
          color: "#4f8ef7",
          weight: 2,
          opacity: 0.8,
          dashArray: "2 7",
        })
          .bindTooltip(`${study.protocol}: ${from.iata} → ${to.iata}`, { sticky: true })
          .addTo(layer);
        for (const originOrgId of study.originOrgIds) {
          const origin = orgNode(originOrgId);
          if (origin) {
            L.polyline(
              [
                [origin.lat, origin.lng],
                [from.lat, from.lng],
              ],
              { color: "#2fbf71", weight: 2, opacity: 0.7 },
            ).addTo(layer);
          }
        }
        if (destination) {
          L.polyline(
            [
              [to.lat, to.lng],
              [destination.lat, destination.lng],
            ],
            { color: "#9b7bf7", weight: 2, opacity: 0.7 },
          ).addTo(layer);
        }
      }
    }

    const ordered = [...HQ_ROUTES].sort(
      (a, b) => Number(a.id === activeRouteId) - Number(b.id === activeRouteId),
    );
    for (const route of ordered) {
      const style = ROUTE_STYLE[route.id] ?? { color: "#22b8d4" };
      const active = route.id === activeRouteId;
      L.polyline(route.path, {
        color: style.color,
        weight: active ? 6 : 3.5,
        opacity: activeRouteId && !active ? 0.4 : 0.9,
        dashArray: style.dash,
        lineCap: "round",
      })
        .bindTooltip(
          `${escapeHtml(route.via)}<br/>${route.distanceKm} km · ${route.freeFlowMin} min`,
          { sticky: true },
        )
        .addTo(layer);
    }

    for (const node of NODES) {
      if (view === "rheinMain" && !RHEIN_MAIN_NODES.has(node.id)) continue;
      const isHq = node.kind === "hq";
      const glyph =
        node.kind === "airport" && view === "world" ? (node.iata ?? "✈") : KIND_GLYPH[node.kind];
      const icon = isHq
        ? L.divIcon({
            className: "",
            html: `<div class="tp-marker tp-marker-hq" style="height:26px;width:max-content;transform:translateX(-50%)">${escapeHtml(hqLabel)}</div>`,
            iconSize: [0, 26],
            iconAnchor: [0, 13],
          })
        : L.divIcon({
            className: "",
            html: `<div class="tp-marker" style="width:${glyph.length > 1 ? 34 : 24}px;height:24px;background:${KIND_COLOR[node.kind]}">${escapeHtml(glyph)}</div>`,
            iconSize: [glyph.length > 1 ? 34 : 24, 24],
            iconAnchor: [glyph.length > 1 ? 17 : 12, 12],
          });
      L.marker([node.lat, node.lng], { icon, zIndexOffset: isHq ? 1000 : 0, keyboard: false })
        .bindTooltip(tooltip(node), { direction: "top", offset: [0, -12] })
        .addTo(layer);
    }
  }, [ready, view, activeRouteId, hqLabel]);

  return <div ref={container} className={`tp-map z-0 ${className}`} role="application" />;
}
