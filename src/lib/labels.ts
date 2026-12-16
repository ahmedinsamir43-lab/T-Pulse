import type { Tone } from "@/components/ui/Pill";
import type {
  AuditAction,
  BookingSource,
  DisruptionKind,
  NodeKind,
  PlanRisk,
  ProposalTag,
  Role,
  ShipmentStatus,
  Stage,
} from "@/engine/types";
import type { TKey } from "@/i18n";

export const STATUS_KEY: Record<ShipmentStatus, TKey> = {
  unconfirmed: "status.unconfirmed",
  booked: "status.booked",
  in_transit: "status.in_transit",
  delivered: "status.delivered",
  released: "status.released",
  quarantined: "status.quarantined",
  cancelled: "status.cancelled",
};

export const STATUS_TONE: Record<ShipmentStatus, Tone> = {
  unconfirmed: "warn",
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
  "shipment.confirm": "action.shipment.confirm",
  "shipment.lapse": "action.shipment.lapse",
  "shipment.cancel": "action.shipment.cancel",
  "logger.assign": "action.logger.assign",
  "route.plan": "action.route.plan",
  "route.reroute": "action.route.reroute",
  "disruption.report": "action.disruption.report",
  "disruption.clear": "action.disruption.clear",
  "shipment.pickup": "action.shipment.pickup",
  "shipment.deliver": "action.shipment.deliver",
  "alert.raise": "action.alert.raise",
  "alert.ack": "action.alert.ack",
  "shipment.release": "action.shipment.release",
  "shipment.quarantine": "action.shipment.quarantine",
  "report.export": "action.report.export",
  "costing.target": "action.costing.target",
  "request.create": "action.request.create",
  "request.release": "action.request.release",
  "request.reject": "action.request.reject",
  "request.decline": "action.request.decline",
  "request.expire": "action.request.expire",
  "request.withdraw": "action.request.withdraw",
  "agreement.grant": "action.agreement.grant",
  "agreement.revoke": "action.agreement.revoke",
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

export const RISK_KEY: Record<PlanRisk, TKey> = {
  ok: "risk.ok",
  at_risk: "risk.at_risk",
  breach: "risk.breach",
  missed: "risk.missed",
};

/** Ampel der Kühlkette: grün im Plan, gelb Warnung, rot Haltezeit oder Anschluss verloren. */
export const RISK_TONE: Record<PlanRisk, Tone> = {
  ok: "good",
  at_risk: "warn",
  breach: "bad",
  missed: "bad",
};

export const STAGE_KEY: Record<Stage, TKey> = {
  first_mile: "route.stage.first_mile",
  main_leg: "route.stage.main_leg",
  last_mile: "route.stage.last_mile",
};

export const DISRUPTION_KEY: Record<DisruptionKind, TKey> = {
  traffic: "disruption.kind.traffic",
  customs_hold: "disruption.kind.customs_hold",
  flight_delay: "disruption.kind.flight_delay",
  flight_cancelled: "disruption.kind.flight_cancelled",
  tarmac_heat: "disruption.kind.tarmac_heat",
};

export const TAG_KEY: Record<ProposalTag, TKey> = {
  alt_road: "proposal.tag.alt_road",
  next_flight: "proposal.tag.next_flight",
  reroute: "proposal.tag.reroute",
  alt_airport: "proposal.tag.alt_airport",
  reicing: "proposal.tag.reicing",
  later_pickup: "proposal.tag.later_pickup",
};
