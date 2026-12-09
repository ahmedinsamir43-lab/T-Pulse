/**
 * Fachmodell von T°Pulse. Framework-frei; wird von Engine, Store, API-Routen und UI geteilt.
 * Zeitstempel sind ISO-8601 in UTC, die Anzeige erfolgt in der Ortszeit des jeweiligen Knotens.
 */

export type Role = "site" | "sponsor" | "control";
export type Lang = "de" | "en";
export type L10n = Record<Lang, string>;
export type Iso = string;

// ---------------------------------------------------------------------------------------------
// Stammdaten
// ---------------------------------------------------------------------------------------------

export type NodeKind = "hq" | "site" | "airport" | "lab" | "depot";
export type NodeCapability =
  "control_tower" | "conditioning" | "gdp_depot" | "pharma_hub" | "reicing" | "customs";

export interface NetworkNode {
  id: string;
  kind: NodeKind;
  name: string;
  city: string;
  country: string;
  address?: string;
  iata?: string;
  lat: number;
  lng: number;
  tz: string;
  capabilities: NodeCapability[];
  /** Abfertigungszeiten in Minuten (nur Flughäfen) */
  handling?: { exportMin: number; importMin: number; reicingMin?: number };
}

export type OrgKind = "sponsor" | "cro" | "site" | "lab" | "logistics";

export interface Organization {
  id: string;
  kind: OrgKind;
  name: string;
  country: string;
  /** Standort im Netzwerk (Sites, Labore, Depots) */
  nodeId?: string;
  /** Zentrumsnummer im IWRS bzw. Werk im SAP */
  externalCode?: string;
}

export type Coolant = "pcm" | "dry_ice";

export interface PackagingType {
  id: string;
  name: L10n;
  minC: number;
  maxC: number;
  /** Qualifizierte Haltezeit in Stunden */
  holdTimeH: number;
  coolant: Coolant;
  /** Kann an einer Re-Icing-Station aufgefrischt werden */
  reicable: boolean;
  payloadL: number;
  /** Trockeneis-Füllmenge in kg (UN 1845) */
  dryIceKg?: number;
  qualification: L10n;
}

export type SensorKind = "temperature" | "light" | "shock" | "battery" | "location" | "humidity";

export interface SensorSpec {
  kind: SensorKind;
  range: string;
  accuracy: string;
}

export interface LoggerType {
  id: string;
  model: string;
  mode: "realtime" | "offline";
  connectivity: string[];
  probe: "internal" | "external_pt100";
  sensors: SensorSpec[];
  measureIntervalMin: number;
  /** Sendeintervall in Minuten; entfällt bei Offline-Loggern */
  transmitIntervalMin?: number;
  batteryDays: number;
  minC: number;
  maxC: number;
  calibration: L10n;
  airMode: L10n;
  /** Geeignete Verpackungstypen */
  packagingIds: string[];
}

export interface LoggerDevice {
  /** Seriennummer, zugleich Geräte-ID der Schnittstelle */
  id: string;
  typeId: string;
  firmware: string;
  calibrationValidUntil: string;
}

export type Material = "IMP" | "API" | "biosample";

export interface Study {
  id: string;
  protocol: string;
  title: L10n;
  phase: string;
  indication: L10n;
  sponsorId: string;
  croId: string;
  /** Versender: Studienzentren oder Depot */
  originOrgIds: string[];
  destOrgId: string;
  material: Material;
  materialLabel: L10n;
  packagingId: string;
  loggerTypeId: string;
  lane: { originAirportId: string; destAirportId: string };
  /** System, aus dem Buchungen automatisiert eingehen */
  bookingSystem: "IWRS" | "SAP";
  /** Proben mit Patientenbezug (Subject-ID) */
  subjectBased: boolean;
}

// ---------------------------------------------------------------------------------------------
// Sendung
// ---------------------------------------------------------------------------------------------

export type ShipmentStatus =
  "booked" | "in_transit" | "delivered" | "released" | "quarantined" | "cancelled";

export type BookingSource = "manual" | "api_iwrs" | "api_sap";

export interface Subject {
  /** Pseudonym aus dem IWRS, z. B. DE-001-0142 */
  pseudonym: string;
  /** Klartextname; verlässt die Ansicht des Studienzentrums nicht */
  name?: string;
}

export interface Shipment {
  id: string;
  studyId: string;
  originOrgId: string;
  destOrgId: string;
  source: BookingSource;
  createdAt: Iso;
  createdByRole: Role | "system";
  /** Abholbereit ab */
  readyAt: Iso;
  kitNumbers: string[];
  subject?: Subject;
  packagingId: string;
  minC: number;
  maxC: number;
  holdTimeH: number;
  loggerTypeId: string;
  loggerDeviceId: string;
  status: ShipmentStatus;
  references: { iwrsOrderId?: string; sapDeliveryNo?: string; bookingRef?: string };
  remarks?: string;
  cancelReason?: string;
  /** Transportkette; wird mit Meilenstein 2 berechnet */
  plan?: RoutePlan;
}

// ---------------------------------------------------------------------------------------------
// Transportkette (Meilenstein 2), Telemetrie und Alerts (Meilenstein 3)
// ---------------------------------------------------------------------------------------------

export type LegKind = "first_mile" | "air" | "reicing" | "last_mile";

export interface Leg {
  id: string;
  kind: LegKind;
  fromNodeId: string;
  toNodeId: string;
  flightNo?: string;
  distanceKm: number;
  plannedDep: Iso;
  plannedArr: Iso;
  delayMin: number;
}

export type MilestoneKey =
  | "booked"
  | "pickup"
  | "to_airport"
  | "export_customs"
  | "flight"
  | "reicing"
  | "import_customs"
  | "delivered";

export interface Milestone {
  key: MilestoneKey;
  plannedAt: Iso;
  actualAt?: Iso;
  status: "pending" | "active" | "done" | "delayed";
}

export interface RoutePlan {
  version: number;
  legs: Leg[];
  milestones: Milestone[];
  eta: Iso;
  holdExpiresAt: Iso;
  holdMarginMin: number;
  feasible: boolean;
  reason: string;
}

/** Eine Messung des Datenloggers, wie sie die Schnittstelle liefert (siehe integrations/logger). */
export interface TelemetryReading {
  seq: number;
  recordedAt: Iso;
  temperatureC: number;
  ambientC?: number;
  lightLux?: number;
  shockG?: number;
  batteryPct?: number;
  humidityPct?: number;
  location?: { lat: number; lng: number; accuracyM?: number; source: "gnss" | "cell" | "wifi" };
  flags?: { flightMode?: boolean; lightAlarm?: boolean; shockAlarm?: boolean };
}

export type AlertType =
  | "predictive_temp"
  | "excursion"
  | "hold_time"
  | "missed_connection"
  | "box_opened"
  | "shock"
  | "battery";

export interface Alert {
  id: string;
  shipmentId: string;
  at: Iso;
  type: AlertType;
  severity: "info" | "warning" | "critical";
  message: L10n;
  forecast?: { limitC: number; slopeCPerH: number; breachAt: Iso; eta: Iso };
  ackBy?: Role;
}

// ---------------------------------------------------------------------------------------------
// Sitzung und Audit Trail
// ---------------------------------------------------------------------------------------------

export interface Session {
  role: Role;
  /** Identität in der Rolle Studienzentrum */
  siteOrgId: string;
  /** Identität in der Rolle Sponsor */
  sponsorOrgId: string;
}

export type AuditAction =
  | "audit.genesis"
  | "session.role_switch"
  | "shipment.book"
  | "shipment.book_api"
  | "shipment.cancel"
  | "logger.assign"
  | "demo.seed";

export type AuditDetails = Record<string, string | number | boolean | null>;

export interface AuditEntry {
  seq: number;
  at: Iso;
  actorRole: Role | "system";
  /** Anzeigename des Handelnden, z. B. Organisation oder Schnittstelle */
  actor: string;
  action: AuditAction;
  entityType: "shipment" | "session" | "logger" | "system";
  entityId: string;
  /** Begründung der Aktion (Pflichtangabe) */
  reason: string;
  /** Strukturierte Werte ohne Personenbezug im Klartext */
  details: AuditDetails;
  prevHash: string;
  hash: string;
}
