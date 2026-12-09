"use client";

import { useMemo } from "react";

import { visibleAudit, visibleShipments } from "@/engine/rbac";
import type { AuditEntry, Shipment } from "@/engine/types";

import { useApp } from "./index";

/** Sendungen in der Sicht der aktuellen Rolle, neueste zuerst. */
export function useVisibleShipments(): Shipment[] {
  const session = useApp((state) => state.session);
  const shipments = useApp((state) => state.shipments);
  return useMemo(
    () =>
      visibleShipments(session, shipments).sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [session, shipments],
  );
}

/** Audit-Einträge in der Sicht der aktuellen Rolle, neueste zuerst. */
export function useVisibleAudit(): AuditEntry[] {
  const session = useApp((state) => state.session);
  const shipments = useApp((state) => state.shipments);
  const audit = useApp((state) => state.audit);
  return useMemo(
    () => visibleAudit(session, audit, shipments).sort((a, b) => b.seq - a.seq),
    [session, audit, shipments],
  );
}
