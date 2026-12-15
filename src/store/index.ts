"use client";

/**
 * Zustand der Anwendung. Jede fachliche Änderung läuft über eine Aktion dieses Stores und
 * schreibt im selben Schritt einen Audit-Eintrag; es gibt keinen Weg am Audit Trail vorbei.
 * Gespeichert wird im localStorage des Browsers (Demo ohne Backend-Datenhaltung).
 *
 * Systemzeit ist die Simulationsuhr (store/clock): Alle Zeitstempel, auch die des Audit
 * Trails, stammen von ihr. Statuswechsel und Warnungen entstehen beim Fortschreiben der
 * Uhr (advanceTo) und tragen den Zeitpunkt des Ereignisses.
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getService } from "@/data/flights";
import { ORGANIZATIONS } from "@/data/network";
import { DEMO_SUBJECTS, getStudy, STUDIES } from "@/data/studies";
import { appendAudit, type AuditInput } from "@/engine/audit";
import {
  BookingRejected,
  createShipment,
  draftShipment,
  type BookingError,
  type BookingInput,
} from "@/engine/booking";
import {
  createDisruption,
  exposureEnd,
  PRESETS,
  type DisruptionPreset,
} from "@/engine/disruptions";
import { TARIFF } from "@/data/tariff";
import { clampTarget } from "@/engine/costing";
import { findOffer, offersFor, proposalCharge } from "@/engine/offers";
import { currentTotal } from "@/engine/pricing";
import { actorLabel, can, projectShipment } from "@/engine/rbac";
import { buildGdpReport, dispositionOptions } from "@/engine/report";
import { activeDisruptions, planOf, proposeOptions, routeSummary } from "@/engine/routing";
import { advance, clearable, type SimEvent } from "@/engine/simulation";
import { telemetryAt } from "@/engine/telemetry";
import { zonedToUtc } from "@/engine/time";
import type {
  Alert,
  AuditEntry,
  Disposition,
  DispositionDecision,
  Itinerary,
  Lang,
  Role,
  Session,
  Shipment,
} from "@/engine/types";
import { translate, type TKey, type TVars } from "@/i18n";
import type { BookingAck } from "@/integrations/booking";
import type { MobileOrder, MobileOrderResult } from "@/integrations/mobileOrders";
import { ALERT_KEY, alertText } from "@/lib/alertText";

import { simDate, simMs, useSim } from "./clock";

export type BookResult =
  { ok: true; shipment: Shipment } | { ok: false; errors: (BookingError | "forbidden")[] };

interface PersistedState {
  session: Session;
  lang: Lang;
  shipments: Shipment[];
  audit: AuditEntry[];
  /** Prüfpunkt der Simulationsuhr */
  simNow: string | null;
  /** Ziel-Deckungsbeitrag der Kalkulation in Prozent des Auftragswerts */
  targetMarginPct: number;
}

export interface RaisedAlert {
  shipmentId: string;
  alert: Alert;
}

interface Actions {
  setRole: (role: Role) => void;
  setIdentity: (orgId: string) => void;
  setLang: (lang: Lang) => void;
  /** Ändert den Ziel-Deckungsbeitrag der Kalkulation (nur Leitstelle). */
  setTargetMargin: (pct: number) => boolean;
  book: (input: BookingInput, reason: string) => BookResult;
  bookFromApi: (ack: BookingAck) => BookResult;
  /** Bucht einen Auftrag aus der Handy-App im Namen des dort gewählten Kunden. */
  bookRemote: (order: MobileOrder) => MobileOrderResult;
  cancel: (shipmentId: string, reason: string) => boolean;
  /** Meldet eine Störung; die Kette wird daraufhin neu bewertet. */
  reportDisruption: (shipmentId: string, preset: DisruptionPreset) => boolean;
  clearDisruption: (shipmentId: string, disruptionId: string) => boolean;
  /** Übernimmt eine Handlungsoption der Engine als neuen Planstand. */
  acceptProposal: (shipmentId: string, proposalId: string, reason: string) => boolean;
  /**
   * Schreibt alle offenen Sendungen auf die Simulationszeit fort und liefert die dabei neu
   * entstandenen Warnungen.
   */
  advanceTo: (now: number) => RaisedAlert[];
  acknowledgeAlert: (shipmentId: string, alertId: string, note: string) => boolean;
  /** Freigabe oder Quarantäne nach der Zustellung; die Begründung ist Pflicht. */
  decideDisposition: (shipmentId: string, decision: DispositionDecision, reason: string) => boolean;
  /** Vermerkt den Ausdruck bzw. Export eines GDP-Berichts im Audit Trail. */
  logReportExport: (shipmentId: string) => boolean;
  /** Legt den Demodatenbestand an, falls noch kein Audit Trail existiert. */
  ensureSeeded: () => void;
  resetDemo: () => void;
}

export type AppState = PersistedState & Actions;

const DEFAULT_SESSION: Session = {
  role: "control",
  siteOrgId: "org-charite",
  sponsorOrgId: "org-helix",
};

const SYSTEM = "ColdChain Control";
const REICING = "Re-Icing";
const OPEN = new Set<Shipment["status"]>(["booked", "in_transit"]);

function flightNumbers(itinerary: Itinerary): string {
  return itinerary.flights.map((flight) => getService(flight.serviceId).flightNo).join(", ");
}

/**
 * Erstplanung und Preis der Transportkette: das gewählte Angebot, sonst die Empfehlung der
 * Engine. Ohne Flugverbindung bleibt die Sendung ungeplant und ohne Preis.
 */
function withRoute(shipment: Shipment, at: Date, offerId?: string): Shipment {
  const requestedAt = at.getTime();
  const offer = offerId
    ? findOffer(shipment, requestedAt, offerId)
    : offersFor(shipment, requestedAt).find((item) => item.badges.includes("recommended"));
  if (offerId && !offer) throw new BookingRejected(["offer_unavailable"]);
  if (!offer?.plan.eta) return shipment;
  return {
    ...shipment,
    route: {
      version: 1,
      itinerary: offer.itinerary,
      pickupAt: offer.pickupAt,
      originalEta: offer.plan.eta,
    },
    price: { ...offer.quote, quotedAt: at.toISOString(), offerId: offer.id, badges: offer.badges },
  };
}

function routeDetails(shipment: Shipment): AuditEntry["details"] {
  const plan = planOf(shipment);
  if (!shipment.route || !plan) return {};
  return {
    version: shipment.route.version,
    route: routeSummary(shipment, plan.itinerary, REICING),
    flights: flightNumbers(plan.itinerary),
    pickupAt: plan.pickupAt,
    eta: plan.eta,
    holdMarginMin: plan.holdMarginMin,
    risk: plan.risk,
  };
}

function planEntry(audit: AuditEntry[], shipment: Shipment, at: string, reason: string) {
  if (!shipment.route) return audit;
  return appendAudit(audit, {
    at,
    actorRole: "system",
    actor: SYSTEM,
    action: "route.plan",
    entityType: "shipment",
    entityId: shipment.id,
    reason,
    details: routeDetails(shipment),
  });
}

/** Audit-Einträge zu den Ereignissen eines Fortschreibens, in zeitlicher Reihenfolge. */
function eventEntries(audit: AuditEntry[], events: readonly SimEvent[], lang: Lang): AuditEntry[] {
  const t = (key: TKey, vars?: TVars) => translate(lang, key, vars);
  let next = audit;
  for (const event of events) {
    const base = {
      at: event.at,
      actorRole: "system" as const,
      actor: SYSTEM,
      entityType: "shipment" as const,
      entityId: event.shipment.id,
    };
    if (event.kind === "pickup") {
      next = appendAudit(next, {
        ...base,
        action: "shipment.pickup",
        reason: t("audit.reason.pickup"),
        details: {
          pickupAt: event.at,
          logger: event.shipment.loggerDeviceId,
          flights: flightNumbers(event.plan.itinerary),
        },
      });
    } else if (event.kind === "deliver") {
      next = appendAudit(next, {
        ...base,
        action: "shipment.deliver",
        reason: t("audit.reason.deliver"),
        details: {
          deliveredAt: event.at,
          delayMin: event.summary.delayMin,
          readings: event.summary.readings,
          minC: event.summary.minC,
          maxC: event.summary.maxC,
          excursions: event.summary.excursions,
        },
      });
    } else {
      next = appendAudit(next, {
        ...base,
        action: "alert.raise",
        reason: `${t(ALERT_KEY[event.alert.type])}: ${alertText(event.alert, t, lang)}`,
        details: {
          alert: event.alert.id,
          type: event.alert.type,
          severity: event.alert.severity,
          ...event.alert.data,
        },
      });
    }
  }
  return next;
}

/**
 * Beginn der Simulation: 02:00 Uhr Berliner Zeit am Kalendertag des ersten Aufrufs. Zu dieser
 * Stunde liegen die Demosendungen in unterschiedlichen Phasen der Kette.
 */
function simStart(current: Date): Date {
  return new Date(
    zonedToUtc(
      "Europe/Berlin",
      current.getUTCFullYear(),
      current.getUTCMonth() + 1,
      current.getUTCDate(),
      2,
      0,
    ),
  );
}

function seed(lang: Lang, current: Date): Pick<PersistedState, "shipments" | "audit" | "simNow"> {
  const start = simStart(current);
  const hours = (h: number) => new Date(start.getTime() + h * 3600 * 1000);
  let audit: AuditEntry[] = appendAudit([], {
    at: hours(-48).toISOString(),
    actorRole: "system",
    actor: SYSTEM,
    action: "audit.genesis",
    entityType: "system",
    entityId: "audit-trail",
    reason: translate(lang, "audit.reason.genesis"),
  });
  let shipments: Shipment[] = [];

  // Zum Start liegt jede Demosendung in einer anderen Phase der Kette:
  //   Frankfurt → Singapur      Trockeneis, im Langstreckenflug (Logger im Flugmodus)
  //   Frankfurt → Tokio         Prüfpräparat, in der Importabfertigung in Narita
  //   Singapur → Sydney         Prüfpräparat, vor einer halben Stunde zugestellt
  //   Johannesburg → Singapur   Trockeneis, im Flug nach Dubai, Umladung steht bevor
  //   Frankfurt → New York      Wirkstoff, wenige Minuten vor der Landung
  //   São Paulo → Miami         Proben, in der Exportabfertigung in Guarulhos
  //   Berlin → Boston           Proben, 45 Minuten vor der Abholung
  const seeds: { at: Date; role: Role | "system"; actor: string; input: BookingInput }[] = [
    {
      at: hours(-30),
      role: "system",
      actor: "IWRS API",
      input: {
        studyId: "study-nvr-imm-207",
        originOrgId: "org-ukf",
        readyAt: hours(-9).toISOString(),
        kitNumbers: ["KIT-207-04101"],
        subject: { pseudonym: "DE-014-0031" },
        source: "api_iwrs",
        references: { iwrsOrderId: "IWRS-2026-118204", bookingRef: "BK-7A31C09E52" },
      },
    },
    {
      at: hours(-28),
      role: "system",
      actor: "SAP API",
      input: {
        studyId: "study-hlx-cgt-220",
        originOrgId: "org-hq",
        readyAt: hours(-22).toISOString(),
        kitNumbers: ["LOT-220-A0093"],
        source: "api_sap",
        references: { sapDeliveryNo: "80014519", bookingRef: "BK-1E96B4D7A0" },
      },
    },
    {
      at: hours(-24),
      role: "system",
      actor: "SAP API",
      input: {
        studyId: "study-apt-rsp-055",
        originOrgId: "org-depot-sin",
        readyAt: hours(-18).toISOString(),
        kitNumbers: ["LOT-055-S1182", "LOT-055-S1183"],
        source: "api_sap",
        references: { sapDeliveryNo: "80014520", bookingRef: "BK-93F0A27C1D" },
      },
    },
    {
      at: hours(-22),
      role: "system",
      actor: "IWRS API",
      input: {
        studyId: "study-nvr-inf-409",
        originOrgId: "org-cmjah",
        readyAt: hours(-12).toISOString(),
        kitNumbers: ["KIT-409-00731", "KIT-409-00732"],
        subject: { pseudonym: "ZA-007-0096" },
        source: "api_iwrs",
        references: { iwrsOrderId: "IWRS-2026-118207", bookingRef: "BK-5B2C8E41F9" },
      },
    },
    {
      at: hours(-20),
      role: "system",
      actor: "SAP API",
      input: {
        studyId: "study-nvr-api-112",
        originOrgId: "org-hq",
        readyAt: hours(-14).toISOString(),
        kitNumbers: ["LOT-112-B0417"],
        source: "api_sap",
        references: { sapDeliveryNo: "80014522", bookingRef: "BK-C4D81F0A36" },
      },
    },
    {
      at: hours(-10),
      role: "system",
      actor: "IWRS API",
      input: {
        studyId: "study-hlx-vac-118",
        originOrgId: "org-hcsp",
        readyAt: hours(-5).toISOString(),
        kitNumbers: ["KIT-118-02211"],
        subject: { pseudonym: "BR-031-0218" },
        source: "api_iwrs",
        references: { iwrsOrderId: "IWRS-2026-118211", bookingRef: "BK-E07D3A965C" },
      },
    },
    {
      at: hours(-5),
      role: "site",
      actor: "Charité – Universitätsmedizin Berlin",
      input: {
        studyId: "study-hlx-onc-301",
        originOrgId: "org-charite",
        readyAt: start.toISOString(),
        kitNumbers: ["KIT-301-04101", "KIT-301-04102"],
        subject: DEMO_SUBJECTS["org-charite"]?.[0],
        source: "manual",
      },
    },
  ];

  const catchUp = (until: Date) => {
    const result = advance(shipments, until.getTime());
    shipments = result.shipments;
    audit = eventEntries(audit, result.events, lang);
  };

  for (const item of seeds) {
    catchUp(item.at);
    const shipment = withRoute(createShipment(item.input, shipments, item.at, item.role), item.at);
    shipments = [...shipments, shipment];
    audit = appendAudit(audit, {
      at: item.at.toISOString(),
      actorRole: item.role,
      actor: item.actor,
      action: item.input.source === "manual" ? "shipment.book" : "shipment.book_api",
      entityType: "shipment",
      entityId: shipment.id,
      reason: translate(lang, "audit.reason.seed"),
      details: bookingDetails(shipment),
    });
    audit = planEntry(
      audit,
      shipment,
      item.at.toISOString(),
      translate(lang, "audit.reason.routePlan"),
    );
  }
  catchUp(start);
  return { shipments, audit, simNow: start.toISOString() };
}

function bookingDetails(shipment: Shipment): AuditEntry["details"] {
  return {
    protocol: getStudy(shipment.studyId).protocol,
    origin: shipment.originOrgId,
    destination: shipment.destOrgId,
    packaging: shipment.packagingId,
    tempRange: `${shipment.minC}…${shipment.maxC} °C`,
    holdTimeH: shipment.holdTimeH,
    logger: shipment.loggerDeviceId,
    kits: shipment.kitNumbers.join(", "),
    // Nur das Pseudonym; Klartextnamen stehen nie im Audit Trail
    subject: shipment.subject?.pseudonym ?? null,
    readyAt: shipment.readyAt,
    source: shipment.source,
    // Bestätigter Nettopreis laut Tarif; Einstandskosten stehen nicht im Audit Trail
    offer: shipment.price?.offerId ?? null,
    priceNet: shipment.price?.total ?? null,
    currency: shipment.price?.currency ?? null,
    tariff: shipment.price?.tariffId ?? null,
    reference:
      shipment.references.iwrsOrderId ??
      shipment.references.sapDeliveryNo ??
      shipment.references.bookingRef ??
      null,
  };
}

/** Ein Zentrum bucht nur eigene Abgänge, ein Sponsor nur für seine Studien. */
function mayBookFor(session: Session, studyId: string, originOrgId: string): boolean {
  if (session.role === "site") return originOrgId === session.siteOrgId;
  if (session.role === "sponsor") return getStudy(studyId).sponsorId === session.sponsorOrgId;
  return true;
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      const log = (input: Omit<AuditInput, "at"> & { at?: string }) =>
        appendAudit(get().audit, { at: simDate().toISOString(), ...input });
      /** Speichert eine Änderung zusammen mit dem Stand der Uhr. */
      const commit = (partial: Partial<PersistedState>) =>
        set({ ...partial, simNow: simDate().toISOString() });

      const store = (
        input: BookingInput,
        role: Role | "system",
        actor: string,
        reason: string,
      ): BookResult => {
        const now = simDate();
        try {
          const shipment = withRoute(
            createShipment(input, get().shipments, now, role),
            now,
            input.offerId,
          );
          let audit = appendAudit(get().audit, {
            at: now.toISOString(),
            actorRole: role,
            actor,
            action: input.source === "manual" ? "shipment.book" : "shipment.book_api",
            entityType: "shipment",
            entityId: shipment.id,
            reason,
            details: bookingDetails(shipment),
          });
          audit = appendAudit(audit, {
            at: now.toISOString(),
            actorRole: "system",
            actor: SYSTEM,
            action: "logger.assign",
            entityType: "shipment",
            entityId: shipment.id,
            reason: translate(get().lang, "audit.reason.loggerAssign"),
            details: { logger: shipment.loggerDeviceId, loggerType: shipment.loggerTypeId },
          });
          audit = planEntry(
            audit,
            shipment,
            now.toISOString(),
            translate(get().lang, "audit.reason.routePlan"),
          );
          commit({ shipments: [...get().shipments, shipment], audit });
          return { ok: true, shipment };
        } catch (error) {
          if (error instanceof BookingRejected) return { ok: false, errors: error.errors };
          throw error;
        }
      };

      return {
        session: DEFAULT_SESSION,
        lang: "de",
        shipments: [],
        audit: [],
        simNow: null,
        targetMarginPct: TARIFF.targetMarginPct,

        setRole: (role) => {
          const previous = get().session;
          if (previous.role === role) return;
          const session = { ...previous, role };
          commit({
            session,
            audit: log({
              actorRole: role,
              actor: actorLabel(session),
              action: "session.role_switch",
              entityType: "session",
              entityId: "demo-session",
              reason: translate(get().lang, "audit.reason.roleSwitch"),
              details: { from: previous.role, to: role },
            }),
          });
        },

        setIdentity: (orgId) => {
          const previous = get().session;
          const session =
            previous.role === "site"
              ? { ...previous, siteOrgId: orgId }
              : previous.role === "sponsor"
                ? { ...previous, sponsorOrgId: orgId }
                : previous;
          if (session === previous) return;
          commit({
            session,
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: "session.role_switch",
              entityType: "session",
              entityId: "demo-session",
              reason: translate(get().lang, "audit.reason.identitySwitch"),
              details: { from: actorLabel(previous), to: actorLabel(session) },
            }),
          });
        },

        setLang: (lang) => set({ lang }),

        setTargetMargin: (pct) => {
          const { session, targetMarginPct: previous, lang } = get();
          if (!can(session.role, "cost.view")) return false;
          const next = clampTarget(pct);
          if (next === previous) return false;
          commit({
            targetMarginPct: next,
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: "costing.target",
              entityType: "system",
              entityId: `tariff:${TARIFF.id}`,
              reason: translate(lang, "audit.reason.targetMargin"),
              details: { fromPct: previous, toPct: next },
            }),
          });
          return true;
        },

        book: (input, reason) => {
          const { session } = get();
          if (!can(session.role, "shipment.book")) return { ok: false, errors: ["forbidden"] };
          if (!mayBookFor(session, input.studyId, input.originOrgId)) {
            return { ok: false, errors: ["forbidden"] };
          }
          return store({ ...input, source: "manual" }, session.role, actorLabel(session), reason);
        },

        bookRemote: (order) => {
          const org = ORGANIZATIONS.find((item) => item.id === order.actor.orgId);
          const study = STUDIES.find((item) => item.id === order.studyId);
          if (!org || !study || org.kind !== order.actor.role) {
            return { ok: false, errors: ["forbidden"] };
          }
          const session: Session = {
            role: order.actor.role,
            siteOrgId: org.id,
            sponsorOrgId: org.id,
          };
          if (!mayBookFor(session, study.id, order.originOrgId)) {
            return { ok: false, errors: ["forbidden"] };
          }
          if (!study.originOrgIds.includes(order.originOrgId)) {
            return { ok: false, errors: ["origin_not_in_study"] };
          }
          // Gebucht wird nur zum Preis, den die App angezeigt hat
          const now = simDate();
          const offer = findOffer(
            draftShipment(study.id, order.originOrgId, order.readyAt, now),
            now.getTime(),
            order.offerId,
          );
          if (!offer || Math.abs(offer.quote.total - order.quotedTotal) > 0.005) {
            return { ok: false, errors: ["offer_unavailable"] };
          }
          const outcome = store(
            {
              studyId: study.id,
              originOrgId: order.originOrgId,
              readyAt: order.readyAt,
              kitNumbers: order.kitNumbers,
              subject: order.subjectPseudonym ? { pseudonym: order.subjectPseudonym } : undefined,
              remarks: order.remarks,
              source: "manual",
              offerId: order.offerId,
            },
            session.role,
            actorLabel(session),
            translate(get().lang, "audit.reason.mobileBooking", { reason: order.reason }),
          );
          return outcome.ok
            ? {
                ok: true,
                bookingNumber: outcome.shipment.id,
                loggerDeviceId: outcome.shipment.loggerDeviceId,
                total: outcome.shipment.price?.total ?? offer.quote.total,
              }
            : outcome;
        },

        bookFromApi: (ack) => {
          const { session, lang } = get();
          if (!can(session.role, "shipment.book_api")) return { ok: false, errors: ["forbidden"] };
          const { order } = ack;
          if (!mayBookFor(session, order.studyId, order.originOrgId)) {
            return { ok: false, errors: ["forbidden"] };
          }
          return store(
            {
              studyId: order.studyId,
              originOrgId: order.originOrgId,
              readyAt: order.readyAt,
              kitNumbers: order.kitNumbers,
              subject: order.subjectPseudonym ? { pseudonym: order.subjectPseudonym } : undefined,
              remarks: order.remarks,
              source: order.source,
              references: order.references,
              offerId: order.offerId,
            },
            "system",
            order.source === "api_sap" ? "SAP API" : "IWRS API",
            translate(lang, "audit.reason.apiBooking", { actor: actorLabel(session) }),
          );
        },

        cancel: (shipmentId, reason) => {
          const { session, shipments } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          if (!shipment || shipment.status !== "booked" || !reason.trim()) return false;
          if (!can(session.role, "shipment.cancel")) return false;
          commit({
            shipments: shipments.map((item) =>
              item.id === shipmentId
                ? { ...item, status: "cancelled" as const, cancelReason: reason.trim() }
                : item,
            ),
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: "shipment.cancel",
              entityType: "shipment",
              entityId: shipmentId,
              reason,
              details: { previousStatus: shipment.status, logger: shipment.loggerDeviceId },
            }),
          });
          return true;
        },

        reportDisruption: (shipmentId, preset) => {
          const { session, shipments, lang } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          const plan = shipment && planOf(shipment);
          if (!shipment || !plan || !OPEN.has(shipment.status)) return false;
          if (!can(session.role, "disruption.report")) return false;
          const now = simDate();
          const disruption = createDisruption(plan, preset, shipment.disruptions ?? [], now);
          if (!disruption) return false;
          // Dieselbe Störung am selben Schritt nicht doppelt führen
          const duplicate = activeDisruptions(shipment).some((item) =>
            item.kind === "tarmac_heat"
              ? disruption.kind === "tarmac_heat" && exposureEnd(item) > now.getTime()
              : item.kind === disruption.kind && item.stepId === disruption.stepId,
          );
          if (duplicate) return false;
          const updated: Shipment = {
            ...shipment,
            disruptions: [...(shipment.disruptions ?? []), disruption],
          };
          const after = planOf(updated);
          commit({
            shipments: shipments.map((item) => (item.id === shipmentId ? updated : item)),
            audit: log({
              at: now.toISOString(),
              actorRole: session.role,
              actor: actorLabel(session),
              action: "disruption.report",
              entityType: "shipment",
              entityId: shipmentId,
              reason: translate(lang, "disruption.reason.report", {
                label: translate(lang, `disruption.preset.${preset}`),
              }),
              details: {
                disruption: disruption.id,
                kind: disruption.kind,
                step: disruption.stepId,
                delayMin: disruption.delayMin,
                ...(PRESETS[preset].durationMin !== undefined
                  ? { durationMin: disruption.durationMin ?? 0, ambientC: disruption.ambientC ?? 0 }
                  : {}),
                riskBefore: plan.risk,
                riskAfter: after?.risk ?? null,
                etaAfter: after?.eta ?? null,
                holdMarginMin: after?.holdMarginMin ?? null,
              },
            }),
          });
          get().advanceTo(now.getTime());
          return true;
        },

        clearDisruption: (shipmentId, disruptionId) => {
          const { session, shipments, lang } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          const disruption = shipment?.disruptions?.find((item) => item.id === disruptionId);
          if (!shipment || !disruption) return false;
          if (!can(session.role, "disruption.report")) return false;
          if (!clearable(shipment, disruption, simMs())) return false;
          const now = simDate().toISOString();
          const updated: Shipment = {
            ...shipment,
            disruptions: shipment.disruptions?.map((item) =>
              item.id === disruptionId ? { ...item, clearedAt: now } : item,
            ),
          };
          const after = planOf(updated);
          commit({
            shipments: shipments.map((item) => (item.id === shipmentId ? updated : item)),
            audit: log({
              at: now,
              actorRole: session.role,
              actor: actorLabel(session),
              action: "disruption.clear",
              entityType: "shipment",
              entityId: shipmentId,
              reason: translate(lang, "disruption.reason.clear", {
                label: translate(lang, `disruption.kind.${disruption.kind}`),
              }),
              details: {
                disruption: disruption.id,
                step: disruption.stepId,
                riskAfter: after?.risk ?? null,
                etaAfter: after?.eta ?? null,
              },
            }),
          });
          get().advanceTo(simMs());
          return true;
        },

        acceptProposal: (shipmentId, proposalId, reason) => {
          const { session, shipments } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          if (!shipment?.route || !OPEN.has(shipment.status) || reason.trim().length < 10) {
            return false;
          }
          if (!can(session.role, "route.reroute")) return false;
          // Vorschläge sind deterministisch; die Option wird hier erneut berechnet und geprüft
          const proposal = proposeOptions(shipment, simMs()).find((item) => item.id === proposalId);
          if (!proposal) return false;
          const before = planOf(shipment);
          const version = shipment.route.version + 1;
          const rerouted: Shipment = {
            ...shipment,
            route: {
              ...shipment.route,
              version,
              itinerary: proposal.itinerary,
              pickupAt: proposal.pickupAt,
            },
          };
          // Mehr- oder Minderkosten der Umplanung gegenüber dem bisherigen Weg
          const charge = proposalCharge(shipment, proposal, simDate().toISOString());
          const updated: Shipment =
            shipment.price && charge
              ? {
                  ...rerouted,
                  price: {
                    ...shipment.price,
                    changes: [...(shipment.price.changes ?? []), charge],
                  },
                }
              : rerouted;
          commit({
            shipments: shipments.map((item) => (item.id === shipmentId ? updated : item)),
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: "route.reroute",
              entityType: "shipment",
              entityId: shipmentId,
              reason: reason.trim(),
              details: {
                ...routeDetails(updated),
                measures: proposal.tags.join(", "),
                previousRoute: before ? routeSummary(shipment, before.itinerary, REICING) : null,
                previousFlights: flightNumbers(shipment.route.itinerary),
                previousRisk: before?.risk ?? null,
                priceDelta: charge?.total ?? null,
                priceNet: updated.price ? currentTotal(updated.price).total : null,
              },
            }),
          });
          get().advanceTo(simMs());
          return true;
        },

        advanceTo: (now) => {
          const { shipments, audit, lang, session } = get();
          const result = advance(shipments, now);
          if (!result.changed && result.events.length === 0) return [];
          set({
            shipments: result.shipments,
            audit: eventEntries(audit, result.events, lang),
            simNow: new Date(now).toISOString(),
          });
          // Gemeldet werden nur Warnungen, die die aktuelle Rolle sehen darf
          const raised: RaisedAlert[] = [];
          for (const event of result.events) {
            if (event.kind !== "alert" || !projectShipment(session, event.shipment)) continue;
            raised.push({ shipmentId: event.shipment.id, alert: event.alert });
          }
          return raised;
        },

        acknowledgeAlert: (shipmentId, alertId, note) => {
          const { session, shipments, lang } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          const alert = shipment?.alerts?.find((item) => item.id === alertId);
          if (!shipment || !alert || alert.ackAt || note.trim().length < 10) return false;
          if (!can(session.role, "alert.ack")) return false;
          const now = simDate().toISOString();
          const t = (key: TKey, vars?: TVars) => translate(lang, key, vars);
          commit({
            shipments: shipments.map((item) =>
              item.id === shipmentId
                ? {
                    ...item,
                    alerts: item.alerts?.map((entry) =>
                      entry.id === alertId
                        ? { ...entry, ackAt: now, ackBy: actorLabel(session), ackNote: note.trim() }
                        : entry,
                    ),
                  }
                : item,
            ),
            audit: log({
              at: now,
              actorRole: session.role,
              actor: actorLabel(session),
              action: "alert.ack",
              entityType: "shipment",
              entityId: shipmentId,
              reason: note.trim(),
              details: {
                alert: alert.id,
                type: alert.type,
                severity: alert.severity,
                raisedAt: alert.at,
                message: alertText(alert, t, lang),
              },
            }),
          });
          return true;
        },

        decideDisposition: (shipmentId, decision, reason) => {
          const { session, shipments } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          if (!shipment || reason.trim().length < 10) return false;
          // Nur wer die Sendung sehen darf, entscheidet über sie (Sponsor: eigene Studien)
          if (!projectShipment(session, shipment)) return false;
          if (!dispositionOptions(session.role, shipment.status).includes(decision)) return false;
          const plan = planOf(shipment);
          if (!plan) return false;
          const report = buildGdpReport(
            shipment,
            plan,
            telemetryAt(shipment, plan, simMs()).readings,
          );
          const at = simDate().toISOString();
          const disposition: Disposition = {
            decision,
            at,
            by: actorLabel(session),
            role: session.role,
            reason: reason.trim(),
          };
          const updated: Shipment = {
            ...shipment,
            status: decision,
            dispositions: [...(shipment.dispositions ?? []), disposition],
          };
          commit({
            shipments: shipments.map((item) => (item.id === shipmentId ? updated : item)),
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: decision === "released" ? "shipment.release" : "shipment.quarantine",
              entityType: "shipment",
              entityId: shipmentId,
              reason: reason.trim(),
              details: {
                previousStatus: shipment.status,
                assessment: report.assessment,
                recommendation: report.recommendation,
                excursions: report.excursions.length,
                excursionMin: report.excursionTotalMin,
                unacknowledgedAlerts: report.unacknowledged,
                minC: report.temperature?.minC ?? null,
                maxC: report.temperature?.maxC ?? null,
                // Freigabe trotz Exkursion oder offener Warnungen bleibt als solche erkennbar
                againstRecommendation:
                  decision === "released" && report.recommendation !== "release",
                reportChecksum: report.checksum,
              },
            }),
          });
          return true;
        },

        logReportExport: (shipmentId) => {
          const { session, shipments, lang } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          if (!shipment || !projectShipment(session, shipment)) return false;
          const plan = planOf(shipment);
          if (!plan) return false;
          const report = buildGdpReport(
            shipment,
            plan,
            telemetryAt(shipment, plan, simMs()).readings,
          );
          commit({
            audit: log({
              actorRole: session.role,
              actor: actorLabel(session),
              action: "report.export",
              entityType: "shipment",
              entityId: shipmentId,
              reason: translate(lang, "audit.reason.reportExport"),
              details: {
                report: report.kind,
                assessment: report.assessment,
                readings: report.temperature?.readings ?? 0,
                excursions: report.excursions.length,
                reportChecksum: report.checksum,
              },
            }),
          });
          return true;
        },

        ensureSeeded: () => {
          const { audit, lang, simNow } = get();
          if (audit.length === 0 || simNow === null) set(seed(lang, new Date()));
          useSim.setState({
            now: new Date(get().simNow!).getTime(),
            running: false,
            notice: null,
          });
        },

        resetDemo: () => {
          set({
            session: DEFAULT_SESSION,
            targetMarginPct: TARIFF.targetMarginPct,
            ...seed(get().lang, new Date()),
          });
          useSim.setState({
            now: new Date(get().simNow!).getTime(),
            running: false,
            notice: null,
          });
        },
      };
    },
    {
      name: "coldchain:state:v1",
      // Stand 2: Simulationsuhr, Stand 3: Preise. Ältere Demobestände werden verworfen und neu
      // angelegt.
      version: 3,
      migrate: (persisted, version) => (version < 3 ? {} : persisted) as PersistedState,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state): PersistedState => ({
        session: state.session,
        lang: state.lang,
        shipments: state.shipments,
        audit: state.audit,
        simNow: state.simNow,
        targetMarginPct: state.targetMarginPct,
      }),
    },
  ),
);
