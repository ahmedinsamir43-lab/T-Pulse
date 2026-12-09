"use client";

/**
 * Verbindung der Leitstelle zur Handy-App. Die Hauptanwendung ist in der Demo das führende
 * System: Sie veröffentlicht in kurzen Abständen die reduzierte Sicht jeder Sendung für das
 * Tracking und holt Buchungsaufträge der App ab, bucht sie und meldet das Ergebnis zurück.
 * Schlägt ein Aufruf fehl, folgt der nächste im selben Takt.
 */
import { useEffect } from "react";

import { trackingViews } from "@/engine/tracking";
import type { Shipment } from "@/engine/types";
import type { MobileOrder } from "@/integrations/mobileOrders";

import { simMs } from "./clock";
import { useApp } from "./index";

export const SYNC_INTERVAL_MS = 2000;
/** Auch ohne Änderung meldet die Leitstelle in diesem Abstand, damit sie als verbunden gilt. */
const HEARTBEAT_MS = 6000;

const JSON_HEADERS = { "content-type": "application/json" };

/** Bucht die offenen Aufträge der App und meldet je Auftrag das Ergebnis. */
async function processOrders(): Promise<void> {
  const response = await fetch("/api/v1/app/orders", { cache: "no-store" });
  if (!response.ok) return;
  const { orders } = (await response.json()) as { orders: MobileOrder[] };
  for (const order of orders) {
    const result = useApp.getState().bookRemote(order);
    await fetch(`/api/v1/app/orders/${encodeURIComponent(order.orderId)}`, {
      method: "PUT",
      headers: JSON_HEADERS,
      body: JSON.stringify(result),
    });
  }
}

export function useLeitstelleSync(enabled: boolean): void {
  useEffect(() => {
    if (!enabled) return;
    let lastNow = -1;
    let lastShipments: readonly Shipment[] | null = null;
    let lastPublished = 0;
    let busy = false;

    const publish = async () => {
      const now = simMs();
      const { shipments } = useApp.getState();
      const unchanged = now === lastNow && shipments === lastShipments;
      if (now === 0 || (unchanged && Date.now() - lastPublished < HEARTBEAT_MS)) return;
      const response = await fetch("/api/v1/tracking", {
        method: "PUT",
        headers: JSON_HEADERS,
        body: JSON.stringify({
          asOf: new Date(now).toISOString(),
          views: trackingViews(shipments, now),
        }),
      });
      if (response.ok) {
        lastNow = now;
        lastShipments = shipments;
        lastPublished = Date.now();
      }
    };

    const tick = () => {
      if (busy) return;
      busy = true;
      void processOrders()
        .catch(() => undefined)
        .then(publish)
        .catch(() => undefined)
        .finally(() => {
          busy = false;
        });
    };

    tick();
    const timer = window.setInterval(tick, SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [enabled]);
}
