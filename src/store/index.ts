"use client";

/**
 * Zustand der Anwendung. Jede fachliche Änderung läuft über eine Aktion dieses Stores und
 * schreibt im selben Schritt einen Audit-Eintrag; es gibt keinen Weg am Audit Trail vorbei.
 * Gespeichert wird im localStorage des Browsers (Demo ohne Backend-Datenhaltung).
 */
import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import { getService } from "@/data/flights";
import { DEMO_SUBJECTS, getStudy } from "@/data/studies";
import { appendAudit, type AuditInput } from "@/engine/audit";
import {
  BookingRejected,
  createShipment,
  type BookingError,
  type BookingInput,
} from "@/engine/booking";
import { createDisruption, type DisruptionPreset } from "@/engine/disruptions";
import { actorLabel, can } from "@/engine/rbac";
import {
  activeDisruptions,
  NoRouteError,
  planInitial,
  planOf,
  proposeOptions,
  routeSummary,
} from "@/engine/routing";
import type { AuditEntry, Itinerary, Lang, Role, Session, Shipment } from "@/engine/types";
import { translate } from "@/i18n";
import type { BookingAck } from "@/integrations/booking";

export type BookResult =
  { ok: true; shipment: Shipment } | { ok: false; errors: (BookingError | "forbidden")[] };

interface PersistedState {
  session: Session;
  lang: Lang;
  shipments: Shipment[];
  audit: AuditEntry[];
}

interface Actions {
  setRole: (role: Role) => void;
  setIdentity: (orgId: string) => void;
  setLang: (lang: Lang) => void;
  book: (input: BookingInput, reason: string) => BookResult;
  bookFromApi: (ack: BookingAck) => BookResult;
  cancel: (shipmentId: string, reason: string) => boolean;
  /** Meldet eine Störung; die Kette wird daraufhin neu bewertet. */
  reportDisruption: (shipmentId: string, preset: DisruptionPreset) => boolean;
  clearDisruption: (shipmentId: string, disruptionId: string) => boolean;
  /** Übernimmt eine Handlungsoption der Engine als neuen Planstand. */
  acceptProposal: (shipmentId: string, proposalId: string, reason: string) => boolean;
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

const SYSTEM = "T°Pulse";
const REICING = "Re-Icing";
const OPEN = new Set<Shipment["status"]>(["booked", "in_transit"]);

function flightNumbers(itinerary: Itinerary): string {
  return itinerary.flights.map((flight) => getService(flight.serviceId).flightNo).join(", ");
}

/** Erstplanung der Transportkette; ohne Flugverbindung bleibt die Sendung ungeplant. */
function withRoute(shipment: Shipment): Shipment {
  try {
    return { ...shipment, route: planInitial(shipment) };
  } catch (error) {
    if (error instanceof NoRouteError) return shipment;
    throw error;
  }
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

function seed(lang: Lang, current: Date): Pick<PersistedState, "shipments" | "audit"> {
  // Volle Stunde, damit Abholzeiten im Demodatenbestand glatt sind
  const now = new Date(Math.floor(current.getTime() / 3600000) * 3600000);
  const hours = (h: number) => new Date(now.getTime() + h * 3600 * 1000);
  let audit: AuditEntry[] = appendAudit([], {
    at: hours(-6).toISOString(),
    actorRole: "system",
    actor: SYSTEM,
    action: "audit.genesis",
    entityType: "system",
    entityId: "audit-trail",
    reason: translate(lang, "audit.reason.genesis"),
  });
  const shipments: Shipment[] = [];

  const seeds: { at: Date; role: Role | "system"; actor: string; input: BookingInput }[] = [
    {
      at: hours(-5),
      role: "site",
      actor: "Charité – Universitätsmedizin Berlin",
      input: {
        studyId: "study-hlx-onc-301",
        originOrgId: "org-charite",
        readyAt: hours(4).toISOString(),
        kitNumbers: ["KIT-301-04101", "KIT-301-04102"],
        subject: DEMO_SUBJECTS["org-charite"]?.[0],
        source: "manual",
      },
    },
    {
      at: hours(-3),
      role: "system",
      actor: "IWRS API",
      input: {
        studyId: "study-nvr-imm-207",
        originOrgId: "org-ukf",
        readyAt: hours(20).toISOString(),
        kitNumbers: ["KIT-207-04101"],
        subject: { pseudonym: "DE-014-0031" },
        source: "api_iwrs",
        references: { iwrsOrderId: "IWRS-2026-118204", bookingRef: "BK-7A31C09E52" },
      },
    },
    {
      at: hours(-1),
      role: "system",
      actor: "SAP API",
      input: {
        studyId: "study-nvr-api-112",
        originOrgId: "org-tsafe",
        readyAt: hours(6).toISOString(),
        kitNumbers: ["LOT-112-B0417"],
        source: "api_sap",
        references: { sapDeliveryNo: "80014522", bookingRef: "BK-C4D81F0A36" },
      },
    },
  ];

  for (const item of seeds) {
    const shipment = withRoute(createShipment(item.input, shipments, item.at, item.role));
    shipments.push(shipment);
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
  return { shipments, audit };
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
    reference:
      shipment.references.iwrsOrderId ??
      shipment.references.sapDeliveryNo ??
      shipment.references.bookingRef ??
      null,
  };
}

export const useApp = create<AppState>()(
  persist(
    (set, get) => {
      const log = (input: Omit<AuditInput, "at"> & { at?: string }) =>
        appendAudit(get().audit, { at: new Date().toISOString(), ...input });

      const store = (
        input: BookingInput,
        role: Role | "system",
        actor: string,
        reason: string,
      ): BookResult => {
        const now = new Date();
        try {
          const shipment = withRoute(createShipment(input, get().shipments, now, role));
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
          set({ shipments: [...get().shipments, shipment], audit });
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

        setRole: (role) => {
          const previous = get().session;
          if (previous.role === role) return;
          const session = { ...previous, role };
          set({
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
          set({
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

        book: (input, reason) => {
          const { session } = get();
          if (!can(session.role, "shipment.book")) return { ok: false, errors: ["forbidden"] };
          if (session.role === "site" && input.originOrgId !== session.siteOrgId) {
            return { ok: false, errors: ["forbidden"] };
          }
          return store({ ...input, source: "manual" }, session.role, actorLabel(session), reason);
        },

        bookFromApi: (ack) => {
          const { session, lang } = get();
          if (!can(session.role, "shipment.book_api")) return { ok: false, errors: ["forbidden"] };
          const { order } = ack;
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
          set({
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
          const now = new Date();
          const disruption = createDisruption(plan, preset, shipment.disruptions ?? [], now);
          if (!disruption) return false;
          // Dieselbe Störung am selben Schritt nicht doppelt führen
          const duplicate = activeDisruptions(shipment).some(
            (item) => item.kind === disruption.kind && item.stepId === disruption.stepId,
          );
          if (duplicate) return false;
          const updated: Shipment = {
            ...shipment,
            disruptions: [...(shipment.disruptions ?? []), disruption],
          };
          const after = planOf(updated);
          set({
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
                riskBefore: plan.risk,
                riskAfter: after?.risk ?? null,
                etaAfter: after?.eta ?? null,
                holdMarginMin: after?.holdMarginMin ?? null,
              },
            }),
          });
          return true;
        },

        clearDisruption: (shipmentId, disruptionId) => {
          const { session, shipments, lang } = get();
          const shipment = shipments.find((item) => item.id === shipmentId);
          const disruption = shipment?.disruptions?.find((item) => item.id === disruptionId);
          if (!shipment || !disruption || disruption.clearedAt) return false;
          if (!can(session.role, "disruption.report")) return false;
          const now = new Date().toISOString();
          const updated: Shipment = {
            ...shipment,
            disruptions: shipment.disruptions?.map((item) =>
              item.id === disruptionId ? { ...item, clearedAt: now } : item,
            ),
          };
          const after = planOf(updated);
          set({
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
          const proposal = proposeOptions(shipment).find((item) => item.id === proposalId);
          if (!proposal) return false;
          const before = planOf(shipment);
          const updated: Shipment = {
            ...shipment,
            route: {
              ...shipment.route,
              version: shipment.route.version + 1,
              itinerary: proposal.itinerary,
              pickupAt: proposal.pickupAt,
            },
          };
          set({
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
              },
            }),
          });
          return true;
        },

        ensureSeeded: () => {
          const { audit, shipments, lang } = get();
          if (audit.length === 0) {
            set(seed(lang, new Date()));
            return;
          }
          // Bestand aus einem älteren Stand: fehlende Routenplanung nachtragen
          const now = new Date().toISOString();
          let nextAudit = audit;
          const planned = shipments.map((shipment) => {
            if (shipment.route || !OPEN.has(shipment.status)) return shipment;
            const updated = withRoute(shipment);
            nextAudit = planEntry(
              nextAudit,
              updated,
              now,
              translate(lang, "audit.reason.routeMigrate"),
            );
            return updated;
          });
          if (nextAudit !== audit) set({ shipments: planned, audit: nextAudit });
        },

        resetDemo: () => set({ session: DEFAULT_SESSION, ...seed(get().lang, new Date()) }),
      };
    },
    {
      name: "tpulse:state:v1",
      version: 1,
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state): PersistedState => ({
        session: state.session,
        lang: state.lang,
        shipments: state.shipments,
        audit: state.audit,
      }),
    },
  ),
);
