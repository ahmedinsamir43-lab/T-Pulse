"use client";

import { ArrowRight, Lock, Snowflake, Thermometer } from "lucide-react";
import Link from "next/link";

import { Pill } from "@/components/ui/Pill";
import { getNode, getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatTempRange } from "@/lib/format";
import { SOURCE_KEY, STATUS_KEY, STATUS_TONE, tempTone } from "@/lib/labels";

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

export function ShipmentTable({ shipments }: { shipments: Shipment[] }) {
  const { t, lang } = useT();
  if (shipments.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-fg-muted">{t("shipments.empty")}</p>;
  }
  const head = "px-4 py-2.5 text-left text-xs font-medium text-fg-subtle";
  const cell = "px-4 py-3 align-top text-sm";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1080px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th className={head}>{t("shipments.col.id")}</th>
            <th className={head}>{t("shipments.col.study")}</th>
            <th className={head}>{t("shipments.col.lane")}</th>
            <th className={head}>{t("shipments.col.temp")}</th>
            <th className={head}>{t("shipments.col.ready")}</th>
            <th className={head}>{t("shipments.col.logger")}</th>
            <th className={head}>{t("shipments.col.subject")}</th>
            <th className={head}>{t("shipments.col.status")}</th>
            <th className={head} />
          </tr>
        </thead>
        <tbody>
          {shipments.map((shipment) => {
            const study = getStudy(shipment.studyId);
            const originTz = orgNode(shipment.originOrgId)?.tz;
            const frozen = shipment.maxC < 0;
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
                  <span className="mt-1 block font-sans text-xs font-normal text-fg-subtle">
                    {t(SOURCE_KEY[shipment.source])}
                  </span>
                </td>
                <td className={cell}>
                  <span className="whitespace-nowrap font-medium text-fg">{study.protocol}</span>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {getOrg(study.sponsorId).name}
                  </span>
                </td>
                <td className={`${cell} whitespace-nowrap text-fg-muted`}>{laneText(shipment)}</td>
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
                <td className={`${cell} whitespace-nowrap text-fg-muted`}>
                  {formatDateTime(shipment.readyAt, lang, originTz)}
                </td>
                <td className={`${cell} whitespace-nowrap font-mono text-[13px] text-fg-muted`}>
                  {shipment.loggerDeviceId}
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
                <td className={cell}>
                  <Pill tone={STATUS_TONE[shipment.status]}>{t(STATUS_KEY[shipment.status])}</Pill>
                </td>
                <td className={`${cell} text-right`}>
                  <Link
                    href={`/sendungen/${shipment.id}`}
                    aria-label={t("shipments.open", { id: shipment.id })}
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-fg-muted hover:bg-surface-3 hover:text-fg"
                  >
                    <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
