"use client";

import { useEffect } from "react";
import { create } from "zustand";

import type { TrackingStatus } from "@/integrations/tracking";

const POLL_MS = 3000;

interface LeitstelleState {
  /** Erste Abfrage ist beantwortet */
  checked: boolean;
  /** Eine Leitstelle meldet laufend; Buchungen gehen dann an sie */
  live: boolean;
  /** Zeit der Leitstelle in Millisekunden, solange sie verbunden ist */
  nowMs: number | undefined;
}

/** Verbindung der Handy-App zur Leitstelle. */
export const useLeitstelle = create<LeitstelleState>(() => ({
  checked: false,
  live: false,
  nowMs: undefined,
}));

/** Fragt in kurzen Abständen ab, ob eine Leitstelle verbunden ist. Einmal je App einhängen. */
export function useLeitstelleStatus(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const load = async () => {
      if (document.hidden) return;
      try {
        const response = await fetch("/api/v1/tracking", { cache: "no-store" });
        if (!response.ok) throw new Error(String(response.status));
        const status = (await response.json()) as TrackingStatus;
        if (cancelled) return;
        useLeitstelle.setState({
          checked: true,
          live: status.live,
          nowMs: status.live && status.asOf ? new Date(status.asOf).getTime() : undefined,
        });
      } catch {
        if (!cancelled) useLeitstelle.setState({ checked: true, live: false, nowMs: undefined });
      }
    };
    void load();
    const timer = window.setInterval(() => void load(), POLL_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [enabled]);
}
