"use client";

import { BellRing, Lock, Snowflake, Thermometer } from "lucide-react";
import Link from "next/link";

import { whereText } from "@/components/live/where";
import { Pill } from "@/components/ui/Pill";
import { getNode, getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { whereabouts } from "@/engine/progress";
import { hasArrived } from "@/engine/report";
import { planOf, routeSummary } from "@/engine/routing";
import { telemetryAt } from "@/engine/telemetry";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import {
  formatDateTime,
  formatDuration,
  formatLocal,
  formatNumber,
  formatTempRange,
} from "@/lib/format";
import { RISK_KEY, RISK_TONE, SOURCE_KEY, STATUS_KEY, STATUS_TONE, tempTone } from "@/lib/labels";

export function laneText(shipment: Shipment): string {
  const study = getStudy(shipment.studyId);
  const origin = orgNode(shipment.originOrgId);
  const destination = orgNode(shipment.destOrgId);
  return [
    origin?.city,
    getNode(study.lane.originAirportId).iata,
    getNode(study.lane.destAirportId).iata,
    destination?.city,
  ]
    .filter(Boolean)
    .join(" → ");
}

export function ShipmentTable({ shipments, now }: { shipments: Shipment[]; now: number }) {
  const { t, lang } = useT();
  if (shipments.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-fg-muted">{t("shipments.empty")}</p>;
  }
  const head = "px-4 py-2.5 text-left text-xs font-medium text-fg-subtle";
  const cell = "px-4 py-3 align-top text-sm";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1100px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th className={head}>
              {t("shipments.col.id")} · {t("shipments.col.status")}
            </th>
            <th className={head}>{t("shipments.col.study")}</th>
            <th className={head}>{t("shipments.col.lane")}</th>
            <th className={head}>{t("shipments.col.temp")}</th>
            <th className={head}>{t("shipments.col.schedule")}</th>
            <th className={head}>{t("shipments.col.chain")}</th>
            <th className={head}>{t("shipments.col.live")}</th>
            <th className={head}>{t("shipments.col.subject")}</th>
          </tr>
        </thead>
        <tbody>
          {shipments.map((shipment) => {
            const study = getStudy(shipment.studyId);
            const originTz = orgNode(shipment.originOrgId)?.tz;
            const destTz = orgNode(shipment.destOrgId)?.tz;
            const frozen = shipment.maxC < 0;
            const open = shipment.status === "booked" || shipment.status === "in_transit";
            const plan = planOf(shipment);
            const active = shipment.status === "in_transit" || hasArrived(shipment.status);
            const telemetry = plan && active ? telemetryAt(shipment, plan, now) : undefined;
            const last = telemetry?.readings[telemetry.readings.length - 1];
            const out =
              last !== undefined &&
              (last.temperatureC > shipment.maxC || last.temperatureC < shipment.minC);
            const pending = (shipment.alerts ?? []).filter(
              (alert) => alert.severity !== "info" && !alert.ackAt,
            ).length;
            return (
              <tr
                key={shipment.id}
                className="border-b border-line last:border-0 hover:bg-surface-2/60"
              >
                <td className={`${cell} whitespace-nowrap font-mono text-[13px] font-semibold`}>
                  <Link
                    href={`/sendungen/${shipment.id}`}
                    className="text-accent-text hover:underline"
                  >
                    {shipment.id}
                  </Link>
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-sans font-normal">
                    <Pill tone={STATUS_TONE[shipment.status]}>
                      {t(STATUS_KEY[shipment.status])}
                    </Pill>
                    {pending > 0 && (
                      <span className="flex items-center gap-1 text-xs font-medium text-warn-text">
                        <BellRing className="h-3 w-3" aria-hidden />
                        {t("shipments.alerts", { count: pending })}
                      </span>
                    )}
                  </span>
                  <span className="mt-1.5 block font-sans text-xs font-normal text-fg-subtle">
                    {t(SOURCE_KEY[shipment.source])}
                  </span>
                </td>
                <td className={cell}>
                  <span className="whitespace-nowrap font-medium text-fg">{study.protocol}</span>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {getOrg(study.sponsorId).name}
                  </span>
                </td>
                <td className={`${cell} min-w-[13rem] text-fg-muted`}>
                  {plan
                    ? routeSummary(shipment, plan.itinerary, t("route.step.reicing"))
                    : laneText(shipment)}
                </td>
                <td className={cell}>
                  <Pill
                    tone={tempTone(shipment.maxC)}
                    icon={
                      frozen ? (
                        <Snowflake className="h-3 w-3" aria-hidden />
                      ) : (
                        <Thermometer className="h-3 w-3" aria-hidden />
                      )
                    }
                  >
                    {formatTempRange(shipment.minC, shipment.maxC)}
                  </Pill>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {t("shipments.holdTime", { hours: shipment.holdTimeH })}
                  </span>
                </td>
                <td className={`${cell} whitespace-nowrap font-mono text-[13px] text-fg-muted`}>
                  {plan ? (
                    <>
                      <span className="block">{formatLocal(plan.pickupAt, lang, originTz)}</span>
                      <span className="mt-1 block text-fg">
                        → {plan.eta ? formatLocal(plan.eta, lang, destTz) : t("shipments.etaOpen")}
                      </span>
                    </>
                  ) : (
                    formatDateTime(shipment.readyAt, lang, originTz)
                  )}
                </td>
                <td className={cell}>
                  {plan && open ? (
                    <>
                      <Pill tone={RISK_TONE[plan.risk]}>{t(RISK_KEY[plan.risk])}</Pill>
                      {plan.holdMarginMin !== null && (
                        <span className="mt-1 block whitespace-nowrap text-xs text-fg-subtle">
                          {t("shipments.margin", {
                            duration: formatDuration(plan.holdMarginMin, lang),
                          })}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-xs text-fg-subtle">
                      {plan ? "–" : t("shipments.unplanned")}
                    </span>
                  )}
                </td>
                <td className={`${cell} min-w-[11rem]`}>
                  {last ? (
                    <span
                      className={`block whitespace-nowrap font-mono text-[13px] font-semibold ${
                        out ? "text-bad-text" : "text-fg"
                      }`}
                    >
                      {formatNumber(last.temperatureC, lang, 1).replace("-", "−")} °C
                      {telemetry?.flightMode && (
                        <span className="ml-1.5 font-sans text-xs font-normal text-fg-subtle">
                          {t("shipments.lastBeforeFlight")}
                        </span>
                      )}
                    </span>
                  ) : (
                    <span className="block text-xs text-fg-subtle">
                      {t("shipments.noReadings")}
                    </span>
                  )}
                  {plan && shipment.status !== "cancelled" && (
                    <span className="mt-1 block text-xs text-fg-muted">
                      {whereText(plan, whereabouts(plan, now), now, t, lang)}
                    </span>
                  )}
                  <span className="mt-1 block whitespace-nowrap font-mono text-[11px] text-fg-subtle">
                    {shipment.loggerDeviceId}
                  </span>
                </td>
                <td className={cell}>
                  {shipment.subject ? (
                    <>
                      {shipment.subject.name && (
                        <span className="block text-fg">{shipment.subject.name}</span>
                      )}
                      <span className="flex items-center gap-1 whitespace-nowrap font-mono text-[13px] text-fg-muted">
                        {!shipment.subject.name && (
                          <Lock
                            className="h-3 w-3 text-fg-subtle"
                            aria-label={t("shipments.pseudonymized")}
                          />
                        )}
                        {shipment.subject.pseudonym}
                      </span>
                    </>
                  ) : (
                    <span className="text-fg-subtle">–</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
