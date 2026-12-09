"use client";

import { useEffect, useMemo, useState } from "react";

import { planOf } from "@/engine/routing";
import { telemetryAt } from "@/engine/telemetry";
import { trackingView, type TrackingView } from "@/engine/tracking";
import type { TrackingResponse } from "@/integrations/tracking";
import { useApp } from "@/store";
import { useNow } from "@/store/clock";

const POLL_MS = 2000;
/** Älter als dies gilt ein gemeldeter Stand als nicht mehr laufend aktualisiert. */
const STALE_MS = 15_000;

/**
 * Herkunft des angezeigten Stands: laufend von der Leitstelle gemeldet, zuletzt gemeldet
 * (die Leitstelle meldet gerade nicht) oder aus den Demodaten dieses Geräts berechnet.
 */
export type TrackingSource = "live" | "stale" | "device";

export type TrackingState =
  | { status: "loading" }
  | { status: "not_found" }
  | { status: "found"; view: TrackingView; source: TrackingSource };

const ms = (value: string) => new Date(value).getTime();

/**
 * Stand einer Sendung für die Tracking-Ansicht. Meldet die Leitstelle laufend, gilt ihr Stand.
 * Sonst gilt der jüngere aus letzter Meldung und Demodaten dieses Geräts; ohne Meldung rechnet
 * das Gerät selbst.
 */
export function useTracking(bookingNumber: string): TrackingState {
  const shipment = useApp((state) => state.shipments.find((item) => item.id === bookingNumber));
  const now = useNow();
  const local = useMemo(() => {
    if (!shipment || now === 0) return undefined;
    const plan = planOf(shipment);
    return plan ? trackingView(shipment, plan, telemetryAt(shipment, plan, now), now) : undefined;
  }, [shipment, now]);

  const [remote, setRemote] = useState<{ number: string; data: TrackingResponse | null }>();

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch(`/api/v1/tracking/${encodeURIComponent(bookingNumber)}`, {
          cache: "no-store",
        });
        const data = response.ok ? ((await response.json()) as TrackingResponse) : null;
        if (!cancelled) setRemote({ number: bookingNumber, data });
      } catch {
        // Ohne Netz bleibt der zuletzt geladene Stand stehen
        if (!cancelled) {
          setRemote((previous) =>
            previous?.number === bookingNumber ? previous : { number: bookingNumber, data: null },
          );
        }
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [bookingNumber]);

  const published = remote?.number === bookingNumber ? remote.data : undefined;
  const live = published ? published.ageMs <= STALE_MS : false;
  // Meldet die Leitstelle laufend, gilt ihr Stand; sonst der jüngere von beiden
  if (published && (live || !local || ms(published.view.asOf) >= ms(local.asOf))) {
    return { status: "found", view: published.view, source: live ? "live" : "stale" };
  }
  if (local) return { status: "found", view: local, source: "device" };
  return { status: published === undefined ? "loading" : "not_found" };
}
