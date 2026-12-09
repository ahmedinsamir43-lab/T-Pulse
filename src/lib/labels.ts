import type { Tone } from "@/components/ui/Pill";
import type { AuditAction, BookingSource, NodeKind, Role, ShipmentStatus } from "@/engine/types";
import type { TKey } from "@/i18n";

export const STATUS_KEY: Record<ShipmentStatus, TKey> = {
  booked: "status.booked",
  in_transit: "status.in_transit",
  delivered: "status.delivered",
  released: "status.released",
  quarantined: "status.quarantined",
  cancelled: "status.cancelled",
};

export const STATUS_TONE: Record<ShipmentStatus, Tone> = {
  booked: "accent",
  in_transit: "cold",
  delivered: "good",
  released: "good",
  quarantined: "bad",
  cancelled: "idle",
};

export const SOURCE_KEY: Record<BookingSource, TKey> = {
  manual: "source.manual",
  api_iwrs: "source.api_iwrs",
  api_sap: "source.api_sap",
};

export const ROLE_KEY: Record<Role | "system", TKey> = {
  site: "role.site",
  sponsor: "role.sponsor",
  control: "role.control",
  system: "role.system",
};

export const ACTION_KEY: Record<AuditAction, TKey> = {
  "audit.genesis": "action.audit.genesis",
  "session.role_switch": "action.session.role_switch",
  "shipment.book": "action.shipment.book",
  "shipment.book_api": "action.shipment.book_api",
  "shipment.cancel": "action.shipment.cancel",
  "logger.assign": "action.logger.assign",
  "demo.seed": "action.demo.seed",
};

export const NODE_KIND_KEY: Record<NodeKind, TKey> = {
  hq: "node.hq",
  site: "node.site",
  airport: "node.airport",
  lab: "node.lab",
  depot: "node.depot",
};

/** Farbton des Temperaturbereichs: tiefgekühlt blau, gekühlt akzentfarben. */
export function tempTone(maxC: number): Tone {
  return maxC < 0 ? "cold" : "accent";
}
