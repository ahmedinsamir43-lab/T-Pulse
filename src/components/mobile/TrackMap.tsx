"use client";

import "leaflet/dist/leaflet.css";

import type { LayerGroup, Map as LeafletMap, Marker, Polyline } from "leaflet";
import { useEffect, useRef, useState } from "react";

import {
  ATTRIBUTION,
  escapeHtml,
  type Leaflet,
  LINE,
  liveIcon,
  type LiveTone,
  TILE_URL,
} from "@/components/map/leaflet";
import type { TrackingStep } from "@/engine/tracking";

const FIT = {
  // Seitlich und oben Platz für die Ortsschilder an Start und Ziel
  paddingTopLeft: [84, 64] as [number, number],
  paddingBottomRight: [84, 36] as [number, number],
  maxZoom: 12,
};

function stopIcon(L: Leaflet, label: string, color: string) {
  const width = Math.max(34, 14 + label.length * 7);
  return L.divIcon({
    className: "",
    html: `<div class="tp-marker" style="width:${width}px;height:24px;background:${color}">${escapeHtml(label)}</div>`,
    iconSize: [width, 24],
    // Das Schild steht über dem Ort, damit die Positionsmarke es nicht verdeckt
    iconAnchor: [width / 2, 32],
  });
}

/**
 * Karte der Tracking-Ansicht: zurückgelegter Weg durchgezogen, kommender Weg gestrichelt,
 * verlorene Anschlüsse rot; dazu Start, Umsteigepunkte, Ziel und die aktuelle Position.
 */
export function TrackMap({
  steps,
  originLabel,
  destinationLabel,
  position,
  tone,
  label,
  className = "",
}: {
  steps: TrackingStep[];
  originLabel: string;
  destinationLabel: string;
  position: { lat: number; lng: number } | null;
  tone: LiveTone;
  /** Text am Positionsmarker */
  label: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const mapRef = useRef<LeafletMap | null>(null);
  const layerRef = useRef<LayerGroup | null>(null);
  const leafletRef = useRef<Leaflet | null>(null);
  const liveRef = useRef<Marker | null>(null);
  const progressRef = useRef<Polyline | null>(null);
  const fitRef = useRef("");
  const boundsRef = useRef<[number, number][]>([]);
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
      progressRef.current = null;
    };
  }, []);

  // Der Weg ändert sich nur bei Umplanung oder Schrittwechsel, nicht bei jedem Zeitschritt
  const shape = steps
    .map(
      (step) =>
        `${step.from}>${step.to}:${step.state}:${step.lost ? 1 : 0}:${step.path?.length ?? 0}`,
    )
    .join("|");

  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const layer = layerRef.current;
    if (!ready || !L || !map || !layer) return;
    layer.clearLayers();
    const bounds: [number, number][] = [];
    const legs = steps.filter((step) => step.path && step.path.length > 1);

    legs.forEach((step, index) => {
      const path = step.path!;
      const done = step.state === "done";
      L.polyline(path, {
        color: step.lost ? LINE.lost : done || step.state === "active" ? LINE.air : LINE.open,
        weight: 4,
        opacity: 0.95,
        dashArray: done ? undefined : "2 9",
        lineCap: "round",
      }).addTo(layer);
      bounds.push(...path);
      // Umsteigepunkt: Hier schließt ein Flug an einen Flug an
      if (step.kind === "flight" && legs[index + 1]?.kind === "flight") {
        L.marker(path[path.length - 1]!, {
          icon: stopIcon(L, step.to, "var(--cold)"),
          keyboard: false,
        }).addTo(layer);
      }
    });

    const start = legs[0]?.path?.[0];
    const lastPath = legs[legs.length - 1]?.path;
    const end = lastPath?.[lastPath.length - 1];
    if (start) {
      L.marker(start, {
        icon: stopIcon(L, originLabel, "var(--good)"),
        keyboard: false,
      }).addTo(layer);
    }
    if (end) {
      L.marker(end, {
        icon: stopIcon(L, destinationLabel, "var(--violet)"),
        zIndexOffset: 500,
        keyboard: false,
      }).addTo(layer);
    }

    map.invalidateSize();
    const fitKey = legs.map((step) => `${step.from}>${step.to}`).join("|");
    if (bounds.length > 0 && fitRef.current !== fitKey) {
      fitRef.current = fitKey;
      boundsRef.current = bounds;
      map.fitBounds(L.latLngBounds(bounds), FIT);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` fasst `steps` zusammen
  }, [ready, shape, originLabel, destinationLabel]);

  // Ändert sich die Größe (Drehen des Handys, spät geladene Schrift), Ausschnitt neu setzen
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    const element = container.current;
    if (!ready || !L || !map || !element) return;
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      if (boundsRef.current.length > 0) map.fitBounds(L.latLngBounds(boundsRef.current), FIT);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ready]);

  const lat = position?.lat;
  const lng = position?.lng;

  // Im laufenden Abschnitt ist der Teil bis zur aktuellen Position schon zurückgelegt
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    progressRef.current?.remove();
    progressRef.current = null;
    const path = steps.find((step) => step.state === "active" && !step.lost)?.path;
    if (lat === undefined || lng === undefined || !path || path.length < 2) return;
    const distance = (point: [number, number] | undefined) =>
      point ? (point[0] - lat) ** 2 + (point[1] - lng) ** 2 : Infinity;
    let nearest = 0;
    path.forEach((point, index) => {
      if (distance(point) < distance(path[nearest])) nearest = index;
    });
    // Liegt die Position vor dem nächstgelegenen Punkt, gehört er noch nicht zum Weg
    const ahead = nearest > 0 && distance(path[nearest - 1]) < distance(path[nearest + 1]);
    const covered = path.slice(0, ahead ? nearest : nearest + 1);
    progressRef.current = L.polyline([...covered, [lat, lng]], {
      color: LINE.air,
      weight: 4,
      opacity: 0.95,
      lineCap: "round",
      interactive: false,
    }).addTo(map);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `shape` fasst `steps` zusammen
  }, [ready, shape, lat, lng]);
  useEffect(() => {
    const L = leafletRef.current;
    const map = mapRef.current;
    if (!ready || !L || !map) return;
    if (lat === undefined || lng === undefined) {
      liveRef.current?.remove();
      liveRef.current = null;
      return;
    }
    if (!liveRef.current) {
      liveRef.current = L.marker([lat, lng], {
        icon: liveIcon(L, tone),
        zIndexOffset: 2000,
        keyboard: false,
      }).addTo(map);
    } else {
      liveRef.current.setLatLng([lat, lng]);
      liveRef.current.setIcon(liveIcon(L, tone));
    }
    liveRef.current.unbindTooltip();
    liveRef.current.bindTooltip(escapeHtml(label), { direction: "top", offset: [0, -10] });
  }, [ready, lat, lng, tone, label]);

  return <div ref={container} className={`tp-map z-0 ${className}`} role="application" />;
}
