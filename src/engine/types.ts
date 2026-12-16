/**
 * Fachmodell von ColdChain Control. Framework-frei; wird von Engine, Store, API-Routen und UI geteilt.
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
  handling?: { exportMin: number; importMin: number; transferMin?: number; reicingMin?: number };
  /** Warenannahme in Ortszeit (Empfänger), HH:MM */
  receiving?: { open: string; close: string };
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
  /** Frachtpflichtiges Gewicht in kg (größerer Wert aus Brutto- und Volumengewicht) */
  chargeableKg: number;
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
  lane: {
    originAirportId: string;
    destAirportId: string;
    /** Ausweichflughäfen mit Straßenzustellung zum Empfänger (Road Feeder) */
    altDestAirportIds?: string[];
  };
  /** System, aus dem Buchungen automatisiert eingehen */
  bookingSystem: "IWRS" | "SAP";
  /** Proben mit Patientenbezug (Subject-ID) */
  subjectBased: boolean;
}

// ---------------------------------------------------------------------------------------------
// Sendung
// ---------------------------------------------------------------------------------------------

/**
 * `unconfirmed`: vom Kunden ohne Preisvereinbarung gebucht; der Transport startet erst, wenn
 * die Leitstelle die Buchung bestätigt hat.
 */
export type ShipmentStatus =
  "unconfirmed" | "booked" | "in_transit" | "delivered" | "released" | "quarantined" | "cancelled";

/** Bestätigung einer Buchung durch die Leitstelle. */
export interface BookingConfirmation {
  confirmedAt: Iso;
  confirmedBy: string;
}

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
  references: {
    iwrsOrderId?: string;
    sapDeliveryNo?: string;
    bookingRef?: string;
    /** Anfrage, aus deren freigegebenem Angebot die Sendung entstand */
    requestId?: string;
  };
  remarks?: string;
  cancelReason?: string;
  /** Gesetzt, sobald die Leitstelle eine Buchung ohne Preisvereinbarung bestätigt hat */
  confirmation?: BookingConfirmation;
  /** Ist-Zeiten aus dem Simulationsverlauf */
  pickedUpAt?: Iso;
  deliveredAt?: Iso;
  /** Planungsstand der Transportkette */
  route?: RouteState;
  disruptions?: Disruption[];
  /** Warnungen in der Reihenfolge ihres Auftretens; Quittierungen bleiben erhalten */
  alerts?: Alert[];
  /** Bei der Buchung bestätigter Preis und spätere Mehr- oder Minderkosten */
  price?: BookedPrice;
  /** Entscheidungen nach der Zustellung, älteste zuerst */
  dispositions?: Disposition[];
}

export type DispositionDecision = "released" | "quarantined";

/** Freigabe oder Quarantäne nach der Zustellung, mit Begründung der entscheidenden Stelle. */
export interface Disposition {
  decision: DispositionDecision;
  at: Iso;
  by: string;
  role: Role;
  reason: string;
}

// ---------------------------------------------------------------------------------------------
// Preise und Angebote
// ---------------------------------------------------------------------------------------------

export type PriceCode =
  | "packaging"
  | "logger"
  | "monitoring"
  | "first_mile"
  | "night_pickup"
  | "weekend_pickup"
  | "short_notice"
  | "express"
  | "export"
  | "air"
  | "fuel_security"
  | "dry_ice_dg"
  | "transfer"
  | "reicing"
  | "import"
  | "last_mile"
  | "rebooking"
  | "adjustment";

export type PriceGroup = "equipment" | "road" | "air" | "handling" | "service";

/** Eine Position der Kalkulation. Beträge netto in der Währung des Tarifs. */
export interface PriceLine {
  /** Eindeutig je Kalkulation, z. B. air:ccx401 oder import:bos */
  key: string;
  code: PriceCode;
  group: PriceGroup;
  nodeId?: string;
  flightNo?: string;
  /** Menge zur Position: Kilometer oder frachtpflichtige Kilogramm */
  qty?: number;
  amount: number;
  /** Einstandskosten; nur für die Leitstelle sichtbar */
  cost?: number;
  /** Rechenweg des Preises; fehlt bei Differenzbeträgen einer Umplanung */
  basis?: PriceBasis;
}

/**
 * Rechenweg einer Preisposition nach dem Tarif, damit jeder Betrag nachvollziehbar ist.
 * flat: Pauschale · distance: Grundbetrag + km × Satz · weight: frachtpflichtige kg × Satz ·
 * count: Anzahl × Satz. Mengen stehen in `qty` der Position.
 */
export interface PriceBasis {
  kind: "flat" | "distance" | "weight" | "count";
  /** Grundbetrag (Straßentransport) */
  base?: number;
  /** Satz je Kilometer, je frachtpflichtigem Kilogramm oder je Stück */
  rate?: number;
  /** Mindestbetrag der Position laut Tarif */
  min?: number;
  /** Der Mindestbetrag bestimmt den Preis */
  minApplied?: boolean;
  /** Flugstrecke in km; nach ihr richtet sich die Entfernungsstufe der Luftfracht */
  distanceKm?: number;
}

export interface Quote {
  tariffId: string;
  currency: "EUR";
  chargeableKg: number;
  lines: PriceLine[];
  total: number;
  cost?: number;
}

/** Mehr- oder Minderkosten einer bestätigten Umplanung. */
export interface PriceChange {
  at: Iso;
  /** Planstand, der mit der Umplanung entstand */
  version: number;
  lines: PriceLine[];
  total: number;
  cost?: number;
}

export interface BookedPrice extends Quote {
  quotedAt: Iso;
  offerId: string;
  badges: OfferBadge[];
  changes?: PriceChange[];
}

export type OfferBadge = "recommended" | "fastest" | "cheapest";

/** Buchbares Angebot: eine Transportkette mit Zeitplan und Preis. */
export interface Offer {
  id: string;
  itinerary: Itinerary;
  pickupAt: Iso;
  plan: RoutePlan;
  quote: Quote;
  badges: OfferBadge[];
}

// ---------------------------------------------------------------------------------------------
// Anfragen und Preisvereinbarungen
// ---------------------------------------------------------------------------------------------

/**
 * Preisvereinbarung für eine Relation (Studie und Versender): Kunden sehen dort die Preise
 * sofort und buchen ohne Rückfrage. Ohne Vereinbarung stellt der Kunde eine Anfrage.
 */
export interface PriceAgreement {
  studyId: string;
  originOrgId: string;
  since: Iso;
  by: string;
}

export type RequestStatus = "open" | "offered" | "booked" | "declined" | "rejected" | "expired";

/** Von der Leitstelle kalkuliertes und freigegebenes Angebot zu einer Anfrage. */
export interface ReleasedOffer {
  offerId: string;
  itinerary: Itinerary;
  pickupAt: Iso;
  eta: Iso;
  /** Tarifkalkulation, bei abweichendem Preis mit einer Position „Preisanpassung“ */
  quote: Quote;
  releasedAt: Iso;
  releasedBy: string;
  validUntil: Iso;
  note: string;
}

/** Transportanfrage eines Kunden für eine Relation ohne Preisvereinbarung. */
export interface TransportRequest {
  /** z. B. AN-2026-00001 */
  id: string;
  studyId: string;
  originOrgId: string;
  readyAt: Iso;
  kitNumbers: string[];
  subject?: Subject;
  remarks?: string;
  createdAt: Iso;
  requestedByRole: Role;
  requestedBy: string;
  status: RequestStatus;
  offer?: ReleasedOffer;
  /** Zeitpunkt und Begründung der abschließenden Entscheidung (Ablehnung, Verfall) */
  closedAt?: Iso;
  closedNote?: string;
  shipmentId?: string;
}

// ---------------------------------------------------------------------------------------------
// Transportkette, Störungen und Umplanung
// ---------------------------------------------------------------------------------------------

/** Abschnitte der Kühlkette nach Verantwortungsbereich */
export type Stage = "first_mile" | "main_leg" | "last_mile";

export type StepKind = "road" | "export" | "flight" | "transfer" | "reicing" | "import";

/** Täglich verkehrende Flugverbindung des Demo-Flugplans; Zeiten in Ortszeit des Abflughafens. */
export interface FlightService {
  id: string;
  flightNo: string;
  fromIata: string;
  toIata: string;
  /** Abflug in Ortszeit, HH:MM */
  depLocal: string;
  durationMin: number;
}

export interface FlightRef {
  serviceId: string;
  /** Planmäßiger Abflug (UTC) */
  dep: Iso;
}

/** Gewählter Weg einer Sendung: Straße, Flüge, Re-Icing-Stationen. */
export interface Itinerary {
  /** Vermessene Straßenroute der First Mile (nur ab der Zentrale Frankfurt) */
  firstMileRouteId?: string;
  flights: FlightRef[];
  destAirportId: string;
  /** Flughäfen, an denen das Kühlmittel erneuert wird */
  reicingAt: string[];
  /** Frühester Beginn je Station, wenn das Re-Icing erst unterwegs angeordnet wurde */
  reicingFrom?: Record<string, Iso>;
}

/** Gespeicherter Planungsstand; der Zeitplan wird daraus und aus den Störungen berechnet. */
export interface RouteState {
  version: number;
  itinerary: Itinerary;
  /** Abholung und Pack-out; ab hier läuft die Haltezeit */
  pickupAt: Iso;
  /** Zustellzeit der ersten Planung, Bezug für Verspätungsangaben */
  originalEta: Iso;
}

export type StepStatus = "on_time" | "delayed" | "missed" | "unreachable";

export interface PlanStep {
  /** Stabile Kennung, an der Störungen hängen, z. B. import:bos */
  id: string;
  kind: StepKind;
  stage: Stage;
  fromNodeId: string;
  toNodeId: string;
  plannedStart: Iso;
  plannedEnd: Iso;
  /** Prognose einschließlich gemeldeter Störungen; null hinter einem verpassten Anschluss */
  start: Iso | null;
  end: Iso | null;
  delayMin: number;
  /** Mindestdauer des Schritts in Minuten (Abfertigung, Fahrzeit, Flugzeit) */
  requiredMin: number;
  /** Puffer bis zum nächsten festen Termin, z. B. Abflug */
  slackMin: number;
  status: StepStatus;
  flightNo?: string;
  distanceKm?: number;
  roadRouteId?: string;
  via?: string;
}

/** Abschnitt zwischen zwei Konditionierungen (Pack-out oder Re-Icing). */
export interface HoldSegment {
  from: Iso;
  to: Iso;
  expiresAt: Iso;
  usedMin: number;
  marginMin: number;
  endsWith: "reicing" | "delivery";
  /** Station, an der der Abschnitt mit einem Re-Icing endet */
  nodeId?: string;
}

export type PlanRisk = "ok" | "at_risk" | "breach" | "missed";

export type PlanIssue =
  | { type: "missed_connection"; stepId: string; shortByMin: number }
  | { type: "flight_cancelled"; stepId: string }
  | { type: "hold_below_buffer"; marginMin: number }
  | { type: "hold_exceeded"; marginMin: number };

export interface RoutePlan {
  itinerary: Itinerary;
  pickupAt: Iso;
  steps: PlanStep[];
  plannedEta: Iso;
  /** Prognostizierte Zustellung; null, solange ein Anschluss verpasst ist */
  eta: Iso | null;
  /** Wartezeit bis zur Warenannahme des Empfängers in Minuten */
  deliveryWaitMin: number;
  holdSegments: HoldSegment[];
  /** Kleinste Reserve über alle Abschnitte in Minuten */
  holdMarginMin: number | null;
  safetyBufferMin: number;
  risk: PlanRisk;
  issues: PlanIssue[];
}

export type DisruptionKind =
  "traffic" | "customs_hold" | "flight_delay" | "flight_cancelled" | "tarmac_heat";

export interface Disruption {
  id: string;
  kind: DisruptionKind;
  /** Betroffener Schritt der Transportkette */
  stepId: string;
  delayMin: number;
  reportedAt: Iso;
  /** Aufgehobene Störungen bleiben zur Nachvollziehbarkeit erhalten */
  clearedAt?: Iso;
  /** Nur tarmac_heat: Dauer der Exposition ab reportedAt und Umgebungstemperatur */
  durationMin?: number;
  ambientC?: number;
}

export type ProposalTag =
  "alt_road" | "next_flight" | "reroute" | "alt_airport" | "reicing" | "later_pickup";

/** Handlungsoption der Engine; wirksam erst nach Bestätigung durch die Leitstelle. */
export interface Proposal {
  id: string;
  itinerary: Itinerary;
  pickupAt: Iso;
  plan: RoutePlan;
  tags: ProposalTag[];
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

export type AlertSeverity = "info" | "warning" | "critical";

/**
 * Warnung zu einer Sendung. Messwertbezogene Warnungen entstehen aus den übertragenen
 * Messungen, Prozesswarnungen aus dem Zeitplan. `data` trägt die Werte für den Meldungstext.
 */
export interface Alert {
  id: string;
  type: AlertType;
  severity: AlertSeverity;
  /** Zeitpunkt, zu dem die Warnung in der Leitstelle vorlag */
  at: Iso;
  /** Ende des Ereignisses; offen, solange es andauert */
  endedAt?: Iso;
  data: Record<string, string | number | null>;
  ackAt?: Iso;
  ackBy?: string;
  ackNote?: string;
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
  | "shipment.confirm"
  | "shipment.lapse"
  | "shipment.cancel"
  | "logger.assign"
  | "route.plan"
  | "route.reroute"
  | "disruption.report"
  | "disruption.clear"
  | "shipment.pickup"
  | "shipment.deliver"
  | "alert.raise"
  | "alert.ack"
  | "shipment.release"
  | "shipment.quarantine"
  | "report.export"
  | "costing.target"
  | "request.create"
  | "request.release"
  | "request.reject"
  | "request.decline"
  | "request.expire"
  | "request.withdraw"
  | "agreement.grant"
  | "agreement.revoke"
  | "demo.seed";

export type AuditDetails = Record<string, string | number | boolean | null>;

export interface AuditEntry {
  seq: number;
  at: Iso;
  actorRole: Role | "system";
  /** Anzeigename des Handelnden, z. B. Organisation oder Schnittstelle */
  actor: string;
  action: AuditAction;
  entityType: "shipment" | "session" | "logger" | "system" | "request";
  entityId: string;
  /** Begründung der Aktion (Pflichtangabe) */
  reason: string;
  /** Strukturierte Werte ohne Personenbezug im Klartext */
  details: AuditDetails;
  prevHash: string;
  hash: string;
}
