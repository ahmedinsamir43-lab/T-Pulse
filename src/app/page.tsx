"use client";

import {
  ClipboardPlus,
  Cpu,
  PackageOpen,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Thermometer,
} from "lucide-react";
import Link from "next/link";
import { type ReactNode, useMemo } from "react";

import { NetworkPanel } from "@/components/map/NetworkPanel";
import { ShipmentTable } from "@/components/shipments/ShipmentTable";
import { Card } from "@/components/ui/Card";
import { LOGGER_DEVICES } from "@/data/equipment";
import { can } from "@/engine/rbac";
import { planOf } from "@/engine/routing";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";
import { useVisibleShipments } from "@/store/selectors";

function Kpi({
  label,
  value,
  hint,
  icon,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  icon: ReactNode;
}) {
  return (
    <div className="rounded-2xl border border-line bg-surface p-4 shadow-card">
      <div className="flex items-center justify-between text-fg-subtle">
        <span className="text-xs font-medium text-fg-muted">{label}</span>
        {icon}
      </div>
      <p className="mt-2 text-3xl font-semibold tracking-tight text-fg">{value}</p>
      {hint && <p className="mt-1 text-xs text-fg-subtle">{hint}</p>}
    </div>
  );
}

export default function ControlTowerPage() {
  const { t } = useT();
  const role = useApp((state) => state.session.role);
  const allShipments = useApp((state) => state.shipments);
  const shipments = useVisibleShipments();

  const open = shipments.filter((s) => s.status === "booked" || s.status === "in_transit");
  const chilled = open.filter((s) => s.maxC >= 0).length;
  const frozen = open.filter((s) => s.maxC < 0).length;
  const atRisk = useMemo(
    () =>
      shipments.filter((s) => {
        if (s.status !== "booked" && s.status !== "in_transit") return false;
        const plan = planOf(s);
        return plan !== undefined && plan.risk !== "ok";
      }).length,
    [shipments],
  );
  const devicesInUse = new Set(
    allShipments
      .filter((s) => s.status === "booked" || s.status === "in_transit")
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

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi
          label={t("kpi.open")}
          value={open.length}
          icon={<PackageOpen className="h-4 w-4" aria-hidden />}
        />
        <Kpi
          label={t("kpi.chilled")}
          value={chilled}
          hint="2 … 8 °C"
          icon={<Thermometer className="h-4 w-4 text-accent-text" aria-hidden />}
        />
        <Kpi
          label={t("kpi.frozen")}
          value={frozen}
          hint={t("kpi.frozenHint")}
          icon={<Snowflake className="h-4 w-4 text-cold-text" aria-hidden />}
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
        {can(role, "network.view_all") ? (
          <Kpi
            label={t("kpi.loggers")}
            value={LOGGER_DEVICES.length - devicesInUse}
            hint={t("kpi.loggersHint", { total: LOGGER_DEVICES.length })}
            icon={<Cpu className="h-4 w-4 text-good-text" aria-hidden />}
          />
        ) : (
          <Kpi
            label={t("kpi.total")}
            value={shipments.length}
            icon={<PackageOpen className="h-4 w-4" aria-hidden />}
          />
        )}
      </div>

      <Card title={t("shipments.title")} subtitle={t("shipments.subtitle")} padded={false}>
        <ShipmentTable shipments={shipments} />
      </Card>

      <NetworkPanel />
    </div>
  );
}
