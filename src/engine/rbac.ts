/**
 * Rollen, Rechte und Datenprojektion.
 *
 * Die Oberfläche liest Sendungen und Audit-Einträge ausschließlich über die Funktionen
 * dieses Moduls. Felder ohne Berechtigung werden aus den Daten entfernt, nicht nur
 * ausgeblendet. Herkunft: Rechtemodell nach route-optimizer (backend/app/tms/auth.py).
 */
import { getOrg } from "@/data/network";
import { getStudy, STUDIES } from "@/data/studies";

import { withoutCost } from "./pricing";
import type { AuditEntry, Role, Session, Shipment, Study } from "./types";

export type Permission =
  | "shipment.book"
  | "shipment.book_api"
  | "shipment.cancel"
  | "disruption.report"
  | "route.reroute"
  | "alert.ack"
  | "disposition.release"
  | "disposition.quarantine"
  | "price.view"
  | "cost.view"
  | "request.release"
  | "booking.confirm"
  | "agreement.manage"
  | "patient.view"
  | "network.view_all"
  | "audit.view_all"
  | "interfaces.test";

const MATRIX: Record<Role, readonly Permission[]> = {
  site: ["shipment.book", "shipment.book_api", "price.view", "patient.view"],
  // Der Sponsor fragt Preise an und bucht für die eigenen Studien; in laufende Sendungen
  // greift er nicht ein.
  // Über Freigabe oder Quarantäne entscheidet die Qualitätssicherung des Sponsors.
  sponsor: [
    "shipment.book",
    "shipment.book_api",
    "price.view",
    "disposition.release",
    "disposition.quarantine",
  ],
  control: [
    "shipment.book",
    "shipment.book_api",
    "shipment.cancel",
    "price.view",
    "cost.view",
    // Die Leitstelle kalkuliert Anfragen, gibt Angebote frei und pflegt Preisvereinbarungen
    "request.release",
    // Buchungen ohne Preisvereinbarung starten erst nach ihrer Bestätigung
    "booking.confirm",
    "agreement.manage",
    "disruption.report",
    "route.reroute",
    "alert.ack",
    // Die Leitstelle kann vorsorglich sperren, aber nicht freigeben
    "disposition.quarantine",
    "network.view_all",
    "audit.view_all",
    "interfaces.test",
  ],
};

export function can(role: Role, permission: Permission): boolean {
  return MATRIX[role].includes(permission);
}

export function permissionsOf(role: Role): readonly Permission[] {
  return MATRIX[role];
}

/** Anzeigename des Handelnden für Audit Trail und Kopfzeile. */
export function actorLabel(session: Session): string {
  if (session.role === "site") return getOrg(session.siteOrgId).name;
  if (session.role === "sponsor") return getOrg(session.sponsorOrgId).name;
  return "ColdChain Control · Control Tower";
}

export function visibleStudies(session: Session): Study[] {
  if (session.role === "site") {
    return STUDIES.filter((study) => study.originOrgIds.includes(session.siteOrgId));
  }
  if (session.role === "sponsor") {
    return STUDIES.filter((study) => study.sponsorId === session.sponsorOrgId);
  }
  return STUDIES;
}

function mayAccess(session: Session, shipment: Shipment): boolean {
  if (session.role === "control") return true;
  // Ein Zentrum sieht seine Abgänge und, als Empfänger von Prüfpräparaten, seine Zugänge
  if (session.role === "site") {
    return shipment.originOrgId === session.siteOrgId || shipment.destOrgId === session.siteOrgId;
  }
  return getStudy(shipment.studyId).sponsorId === session.sponsorOrgId;
}

/**
 * Sicht einer Rolle auf eine Sendung. Der Klartextname des Patienten bleibt im
 * Studienzentrum; Sponsor und Leitstelle erhalten nur das Pseudonym.
 */
export function projectShipment(session: Session, shipment: Shipment): Shipment | undefined {
  if (!mayAccess(session, shipment)) return undefined;
  const priced = projectPrice(session, shipment);
  if (!priced.subject) return priced;
  const ownSite = session.role === "site" && shipment.originOrgId === session.siteOrgId;
  if (ownSite && can(session.role, "patient.view")) return priced;
  return { ...priced, subject: { pseudonym: priced.subject.pseudonym } };
}

/** Preise sehen alle Beteiligten; die Einstandskosten bleiben in der Leitstelle. */
function projectPrice(session: Session, shipment: Shipment): Shipment {
  if (!shipment.price || can(session.role, "cost.view")) return shipment;
  const price = withoutCost(shipment.price);
  return {
    ...shipment,
    price: { ...price, changes: price.changes?.map((change) => withoutCost(change)) },
  };
}

export function visibleShipments(session: Session, shipments: readonly Shipment[]): Shipment[] {
  const result: Shipment[] = [];
  for (const shipment of shipments) {
    const view = projectShipment(session, shipment);
    if (view) result.push(view);
  }
  return result;
}

/**
 * Audit-Einträge einer Rolle: Leitstelle alle; Studienzentrum und Sponsor nur Einträge
 * zu Sendungen, auf die sie zugreifen dürfen.
 */
export function visibleAudit(
  session: Session,
  log: readonly AuditEntry[],
  shipments: readonly Shipment[],
): AuditEntry[] {
  if (can(session.role, "audit.view_all")) return [...log];
  const allowed = new Set(
    shipments.filter((shipment) => mayAccess(session, shipment)).map((shipment) => shipment.id),
  );
  return log.filter((entry) => entry.entityType === "shipment" && allowed.has(entry.entityId));
}
