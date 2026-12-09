"use client";

import "leaflet/dist/leaflet.css";

import type { LayerGroup, Map as LeafletMap, Marker } from "leaflet";
import { useEffect, useRef, useState } from "react";

import { getNode } from "@/data/network";
import { stepPath } from "@/engine/progress";
import type { PlanStep, Stage } from "@/engine/types";

import {
  ATTRIBUTION,
  escapeHtml,
  type Leaflet,
  LINE,
  liveIcon,
  type LivePoint,
  nodeIcon,
  nodeTooltip,
  TILE_URL,
} from "./leaflet";

export interface RouteMapLeg {
  step: PlanStep;
  /** Beschriftung im Tooltip */
  label: string;
}

/**
 * Karte einer Transportkette: Straßenabschnitte (vermessene Route ab der Zentrale, sonst
 * Luftlinie), Flüge als Großkreis, Re-Icing-Stationen hervorgehoben. Verpasste und offene
 * Abschnitte sind gestrichelt. `position` zeigt den aktuellen Aufenthaltsort der Sendung.
 */
export function RouteMap({
  legs,
  reicingAt,
  focus = "all",
  hqLabel,
  position,
  className = "",
}: {
  legs: RouteMapLeg[];
  reicingAt: string[];
  /** Kartenausschnitt: gesamte Route oder ein Abschnitt */
  focus?: Stage | "all";
  hqLabel: string;
  position?: LivePoint;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const liveRef = useRef<Marker | null>(null);
  const fitRef = useRef("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void import("leaflet").then((module) => {
      if (cancelled || !container.current || mapRef.current) return;
      const L = module.default ?? module;
      leafletRef.current = L;
      const map = L.map(container.current, { minZoom: 1, zoomSnap: 0.25, worldCopyJump: false });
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
      liveRef.current = null;
    };
  }, []);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    const nodeIds: string[] = [];

    for (const { step, label } of legs) {
      if (step.kind !== "road" && step.kind !== "flight") continue;
      const from = getNode(step.fromNodeId);
      const to = getNode(step.toNodeId);
      for (const id of [from.id, to.id]) if (!nodeIds.includes(id)) nodeIds.push(id);
      const path = stepPath(step);
      const lost = step.status === "missed" || step.status === "unreachable";
      const color = lost
        ? step.status === "missed"
          ? LINE.lost
          : LINE.open
        : step.status === "delayed"
          ? LINE.delayed
          : step.kind === "flight"
            ? LINE.air
            : step.stage === "first_mile"
              ? LINE.road
              : LINE.lastMile;
      L.polyline(path, {
        color,
        weight: step.kind === "flight" ? 3 : 4,
        opacity: lost ? 0.75 : 0.95,
        dashArray: lost ? "4 8" : undefined,
        lineCap: "round",
      })
        .bindTooltip(label, { sticky: true })
        .addTo(layer);
      if (focus === "all" || step.stage === focus) bounds.push(...path);
    }

    for (const id of nodeIds) {
      const node = getNode(id);
      const reicing = reicingAt.includes(id);
      L.marker([node.lat, node.lng], {
        icon: nodeIcon(L, node, { hqLabel, showIata: true, badge: reicing ? "❄" : undefined }),
        zIndexOffset: reicing || node.kind === "hq" ? 1000 : 0,
        keyboard: false,
      })
        .bindTooltip(nodeTooltip(node), { direction: "top", offset: [0, -12] })
        .addTo(layer);
    }

    map.invalidateSize();
    // Ausschnitt nur neu setzen, wenn sich Weg oder Fokus ändern, nicht bei jedem Zeitschritt
    const fitKey = `${focus}|${legs.map(({ step }) => `${step.id}:${step.roadRouteId ?? ""}`).join(",")}`;
    if (bounds.length > 0 && fitRef.current !== fitKey) {
      fitRef.current = fitKey;
      map.fitBounds(L.latLngBounds(bounds), { padding: [44, 44], maxZoom: 13 });
    }
  }, [ready, legs, reicingAt, focus, hqLabel]);

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    if (!position) {
      liveRef.current?.remove();
      liveRef.current = null;
      return;
    }
    if (!liveRef.current) {
      liveRef.current = L.marker([position.lat, position.lng], {
        icon: liveIcon(L, position.tone),
        zIndexOffset: 2000,
        keyboard: false,
      }).addTo(map);
    } else {
      liveRef.current.setLatLng([position.lat, position.lng]);
      liveRef.current.setIcon(liveIcon(L, position.tone));
    }
    liveRef.current.unbindTooltip();
    liveRef.current.bindTooltip(escapeHtml(position.label), { direction: "top", offset: [0, -10] });
  }, [ready, position]);

  return <div ref={container} className={`tp-map z-0 ${className}`} role="application" />;
}
