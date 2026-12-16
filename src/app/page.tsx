"use client";

import {
  BellRing,
  ClipboardCheck,
  ClipboardPlus,
  Cpu,
  Inbox,
  PackageOpen,
  Route,
  ShieldAlert,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo } from "react";

import { AlertList } from "@/components/live/AlertList";
import { liveTone, whereText } from "@/components/live/where";
import { NetworkPanel } from "@/components/map/NetworkPanel";
import { ShipmentTable } from "@/components/shipments/ShipmentTable";
import { Card } from "@/components/ui/Card";
import { Kpi } from "@/components/ui/Kpi";
import { LOGGER_DEVICES } from "@/data/equipment";
import { whereabouts } from "@/engine/progress";
import { can } from "@/engine/rbac";
import { visibleRequests } from "@/engine/requests";
import { currentTotal } from "@/engine/pricing";
import { planOf } from "@/engine/routing";
import { useT } from "@/i18n/useT";
import { formatMoney } from "@/lib/format";
import { useApp } from "@/store";
import { useNow } from "@/store/clock";
import { useVisibleShipments } from "@/store/selectors";

export default function ControlTowerPage() {
  const { t, lang } = useT();
  const now = useNow();
  const role = useApp((state) => state.session.role);
  const allShipments = useApp((state) => state.shipments);
  const shipments = useVisibleShipments();
  const session = useApp((state) => state.session);
  const allRequests = useApp((state) => state.requests);
  // Leitstelle: Anfragen, die auf Kalkulation warten; Kunden: Angebote, die auf Buchung warten
  const pendingRequests = useMemo(
    () =>
      visibleRequests(session, allRequests).filter(
        (item) => item.status === (session.role === "control" ? "open" : "offered"),
      ).length,
    [session, allRequests],
  );

  // Buchungen ohne Preisvereinbarung, die die Leitstelle noch nicht bestätigt hat
  const unconfirmed = shipments.filter((s) => s.status === "unconfirmed").length;
  const open = shipments.filter((s) => s.status === "booked" || s.status === "in_transit");
  const moving = open.filter((s) => s.status === "in_transit");
  const frozen = moving.filter((s) => s.maxC < 0).length;
  const alertRows = useMemo(
    () =>
      shipments.flatMap((shipment) =>
        (shipment.alerts ?? [])
          .filter((alert) => alert.severity !== "info" && !alert.ackAt)
          .map((alert) => ({ shipmentId: shipment.id, alert })),
      ),
    [shipments],
  );
  // Positionen aller Sendungen, die unterwegs sind
  const live = useMemo(
    () =>
      shipments.flatMap((shipment) => {
        if (shipment.status !== "in_transit") return [];
        const plan = planOf(shipment);
        if (!plan) return [];
        const place = whereabouts(plan, now);
        return [
          {
            id: shipment.id,
            lat: place.lat,
            lng: place.lng,
            tone: liveTone(shipment, plan),
            label: `${shipment.id} · ${whereText(plan, place, now, t, lang)}`,
          },
        ];
      }),
    [shipments, now, t, lang],
  );
  const atRisk = useMemo(
    () =>
      shipments.filter((s) => {
        if (s.status !== "booked" && s.status !== "in_transit") return false;
        const plan = planOf(s);
        return plan !== undefined && plan.risk !== "ok";
      }).length,
    [shipments],
  );
  // Transportkosten der sichtbaren Sendungen (ohne stornierte), netto
  const priced = shipments.filter((s) => s.price && s.status !== "cancelled");
  const spend = priced.reduce((sum, s) => sum + (s.price ? currentTotal(s.price).total : 0), 0);
  const devicesInUse = new Set(
    allShipments
      .filter(
        (s) => s.status === "unconfirmed" || s.status === "booked" || s.status === "in_transit",
      )
      .map((s) => s.loggerDeviceId),
  ).size;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("tower.title")}</h1>
          <p className="mt-1 text-sm text-fg-muted">{t("tower.subtitle")}</p>
        </div>
        {can(role, "shipment.book") && (
          <Link
            href="/buchung"
            className="inline-flex h-10 items-center gap-2 rounded-xl bg-accent px-4 text-sm font-semibold text-on-accent transition hover:bg-accent-hover"
          >
            <ClipboardPlus className="h-4 w-4" aria-hidden />
            {t("tower.newBooking")}
          </Link>
        )}
      </div>

      {pendingRequests > 0 && (
        <Link
          href={role === "control" ? "/kalkulation" : "/buchung"}
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-accent bg-accent-soft px-4 py-3 text-sm transition hover:bg-accent-soft/70"
        >
          <span className="flex items-center gap-2.5 font-medium text-fg">
            <Inbox className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
            {t(role === "control" ? "request.noticeControl" : "request.noticeCustomer", {
              count: pendingRequests,
            })}
          </span>
          <span className="font-semibold text-accent-text">
            {t(role === "control" ? "request.noticeControlLink" : "request.noticeCustomerLink")}
          </span>
        </Link>
      )}

      {unconfirmed > 0 &&
        (can(role, "booking.confirm") ? (
          <Link
            href="/kalkulation#bestaetigung"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-warn/50 bg-warn-soft px-4 py-3 text-sm transition hover:bg-warn-soft/70"
          >
            <span className="flex items-center gap-2.5 font-medium text-fg">
              <ClipboardCheck className="h-4 w-4 shrink-0 text-warn-text" aria-hidden />
              {t("confirm.notice", { count: unconfirmed })}
            </span>
            <span className="font-semibold text-fg">{t("confirm.noticeLink")}</span>
          </Link>
        ) : (
          <p className="flex items-center gap-2.5 rounded-2xl border border-warn/50 bg-warn-soft px-4 py-3 text-sm font-medium text-fg">
            <ClipboardCheck className="h-4 w-4 shrink-0 text-warn-text" aria-hidden />
            {t("confirm.noticeCustomer", { count: unconfirmed })}
          </p>
        ))}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi
          label={t("kpi.open")}
          value={open.length}
          icon={<PackageOpen className="h-4 w-4" aria-hidden />}
        />
        <Kpi
          label={t("kpi.moving")}
          value={moving.length}
          hint={t("kpi.movingHint", { chilled: moving.length - frozen, frozen })}
          icon={<Route className="h-4 w-4 text-accent-text" aria-hidden />}
        />
        <Kpi
          label={t("kpi.atRisk")}
          value={atRisk}
          hint={t(atRisk > 0 ? "kpi.atRiskHint" : "kpi.atRiskNone")}
          icon={
            atRisk > 0 ? (
              <ShieldAlert className="h-4 w-4 text-warn-text" aria-hidden />
            ) : (
              <ShieldCheck className="h-4 w-4 text-good-text" aria-hidden />
            )
          }
        />
        <Kpi
          label={t("kpi.alerts")}
          value={alertRows.length}
          hint={t(alertRows.length > 0 ? "kpi.alertsHint" : "kpi.alertsNone")}
          icon={
            <BellRing
              className={`h-4 w-4 ${alertRows.length > 0 ? "text-warn-text" : "text-good-text"}`}
              aria-hidden
            />
          }
        />
        {can(role, "network.view_all") ? (
          <Kpi
            label={t("kpi.loggers")}
            value={LOGGER_DEVICES.length - devicesInUse}
            hint={t("kpi.loggersHint", { total: LOGGER_DEVICES.length })}
            icon={<Cpu className="h-4 w-4 text-good-text" aria-hidden />}
          />
        ) : (
          <Kpi
            label={t("kpi.spend")}
            value={formatMoney(spend, lang)}
            hint={t("kpi.spendHint", { count: priced.length })}
            icon={<Wallet className="h-4 w-4" aria-hidden />}
          />
        )}
      </div>

      <Card title={t("shipments.title")} subtitle={t("shipments.subtitle")} padded={false}>
        <ShipmentTable shipments={shipments} now={now} />
      </Card>

      {alertRows.length > 0 && (
        <Card title={t("alert.openTitle")} subtitle={t("alert.subtitle")}>
          <AlertList
            rows={alertRows}
            canAck={can(role, "alert.ack")}
            showShipment
            empty={t("alert.none")}
          />
        </Card>
      )}

      <NetworkPanel initialView={live.length > 0 ? "world" : "rheinMain"} live={live} />
    </div>
  );
}
