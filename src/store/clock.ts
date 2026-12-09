"use client";

/**
 * Simulationsuhr. Sie ist die Systemzeit der Demo: Buchungen, Störungen, Messwerte und
 * Audit-Einträge beziehen sich auf diese Zeit. Die Uhr läuft nur vorwärts; der Stand wird
 * als Prüfpunkt im gespeicherten Zustand abgelegt (siehe store/index).
 */
import { create } from "zustand";

export const SPEEDS = [1, 2, 5, 10] as const;
export type Speed = (typeof SPEEDS)[number];

/** Bei Geschwindigkeit 1× vergeht je Sekunde eine simulierte Minute. */
export const SIM_MS_PER_REAL_MS = 60;

export interface SimNotice {
  shipmentId: string;
  alertId: string;
}

interface SimState {
  now: number;
  running: boolean;
  speed: Speed;
  /** Grund der letzten automatischen Pause */
  notice: SimNotice | null;
}

export const useSim = create<SimState>(() => ({
  now: 0,
  running: false,
  speed: 1,
  notice: null,
}));

export const simMs = () => useSim.getState().now;
export const simDate = () => new Date(useSim.getState().now);

/** Simulationszeit, gerundet auf `stepMs`; Komponenten rendern nur bei einem neuen Wert. */
export function useNow(stepMs = 60_000): number {
  return useSim((state) => Math.floor(state.now / stepMs) * stepMs);
}
