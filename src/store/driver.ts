"use client";

/**
 * Steuerung der Simulationsuhr: Abspielen, Pausieren, Sprünge. Jeder Schritt schreibt die
 * Sendungen fort; bei einer neuen Warnung hält die Uhr an, damit die Leitstelle reagieren kann.
 */
import { useEffect } from "react";

import { nextEventAfter } from "@/engine/progress";
import { visibleShipments } from "@/engine/rbac";
import { planOf } from "@/engine/routing";
import { MIN } from "@/engine/time";
import type { RoutePlan } from "@/engine/types";

import { SIM_MS_PER_REAL_MS, simMs, type Speed, useSim } from "./clock";
import { useApp } from "./index";

const TICK_MS = 250;
const CHECKPOINT_MS = 10_000;

/** Legt den Stand der Uhr im gespeicherten Zustand ab. */
export function checkpoint(): void {
  const simNow = new Date(simMs()).toISOString();
  if (useApp.getState().simNow !== simNow) useApp.setState({ simNow });
}

/** Stellt die Uhr vor und schreibt die Sendungen fort, sobald eine neue Minute beginnt. */
export function stepTo(next: number): void {
  const previous = simMs();
  if (next <= previous) return;
  useSim.setState({ now: next });
  if (Math.floor(next / MIN) === Math.floor(previous / MIN)) return;
  const raised = useApp.getState().advanceTo(next);
  const urgent = raised.find((item) => item.alert.severity !== "info");
  if (urgent) {
    useSim.setState({
      running: false,
      notice: { shipmentId: urgent.shipmentId, alertId: urgent.alert.id },
    });
  }
}

export function play(): void {
  useSim.setState({ running: true, notice: null });
}

export function pause(): void {
  useSim.setState({ running: false });
  checkpoint();
}

export function setSpeed(speed: Speed): void {
  useSim.setState({ speed });
}

export function jumpBy(minutes: number): void {
  useSim.setState({ notice: null });
  stepTo(simMs() + minutes * MIN);
  checkpoint();
}

/** Nächster Termin der für die Rolle sichtbaren, offenen Sendungen. */
export function nextEvent(): number | undefined {
  const { session, shipments } = useApp.getState();
  const plans: RoutePlan[] = [];
  for (const shipment of visibleShipments(session, shipments)) {
    if (shipment.status !== "booked" && shipment.status !== "in_transit") continue;
    const plan = planOf(shipment);
    if (plan) plans.push(plan);
  }
  return nextEventAfter(plans, simMs());
}

export function jumpToNextEvent(): void {
  const next = nextEvent();
  if (next === undefined) return;
  useSim.setState({ notice: null });
  stepTo(next);
  checkpoint();
}

/** Treibt die Uhr an, solange sie läuft. Einmal je Anwendung einbinden. */
export function useSimDriver(enabled: boolean): void {
  const running = useSim((state) => state.running);
  const speed = useSim((state) => state.speed);
  useEffect(() => {
    if (!enabled || !running) return;
    let last = performance.now();
    let sinceCheckpoint = 0;
    const timer = window.setInterval(() => {
      const current = performance.now();
      // Nach einem schlafenden Tab nicht in einem Satz aufholen
      const elapsed = Math.min(current - last, 1500);
      last = current;
      stepTo(simMs() + elapsed * SIM_MS_PER_REAL_MS * speed);
      sinceCheckpoint += elapsed;
      if (sinceCheckpoint >= CHECKPOINT_MS) {
        checkpoint();
        sinceCheckpoint = 0;
      }
    }, TICK_MS);
    return () => {
      window.clearInterval(timer);
      checkpoint();
    };
  }, [enabled, running, speed]);
}
