"use client";

import { Check, Timer } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { requestLane } from "@/components/booking/RequestList";
import { Button } from "@/components/ui/Button";
import { Pill, type Tone } from "@/components/ui/Pill";
import { getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { economics, shipmentEconomics } from "@/engine/costing";
import { planOf } from "@/engine/routing";
import type { Lang, Shipment } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { type ConfirmError, useApp } from "@/store";
import { useNow } from "@/store/clock";

export const CONFIRM_ERROR: Partial<Record<ConfirmError, TKey>> = {
  pickup_passed: "confirm.error.pickup_passed",
  below_target: "confirm.error.below_target",
};

type Stage = "offered" | "unconfirmed" | "confirmed" | "booked";

const STAGE: Record<Stage, { label: TKey; hint: TKey; tone: Tone }> = {
  offered: { label: "start.stage.offered", hint: "start.stage.offeredHint", tone: "accent" },
  unconfirmed: {
    label: "start.stage.unconfirmed",
    hint: "start.stage.unconfirmedHint",
    tone: "warn",
  },
  confirmed: { label: "start.stage.confirmed", hint: "start.stage.startsHint", tone: "good" },
  booked: { label: "status.booked", hint: "start.stage.startsHint", tone: "good" },
};

interface Row {
  key: string;
  stage: Stage;
  /** Sendungsnummer, sobald gebucht; davor die Nummer der Anfrage */
  shipmentId?: string;
  requestId?: string;
  studyId: string;
  originOrgId: string;
  /** Start des Transports: die geplante Abholung */
  startAt: string;
  validUntil?: string;
  revenue?: number;
  marginPct?: number;
  meetsTarget: boolean;
}

/** Restzeit als Zähler in Stunden und Minuten, z. B. „10 h 05 min“. */
export function countdown(ms: number, lang: Lang): string {
  const minutes = Math.max(0, Math.floor(ms / 60_000));
  const hours = formatNumber(Math.floor(minutes / 60), lang, 0);
  return `${hours} h ${String(minutes % 60).padStart(2, "0")} min`;
}

/**
 * Aufträge bis zum Start: vom freigegebenen Angebot über die Buchung und ihre Bestätigung bis
 * zur Abholung. Jede Zeile zeigt den Stand und die Zeit, die bis zum Start des Transports
 * bleibt. Buchungen ohne Preisvereinbarung bestätigt die Leitstelle hier.
 */
export function StartList({
  shipments,
  targetPct,
}: {
  shipments: readonly Shipment[];
  targetPct: number;
}) {
  const { t, lang } = useT();
  const confirm = useApp((state) => state.confirmBooking);
  const requests = useApp((state) => state.requests);
  const now = useNow();
  const [failed, setFailed] = useState<{ id: string; error: ConfirmError }>();

  const rows = useMemo(() => {
    const list: Row[] = [];
    for (const request of requests) {
      if (request.status !== "offered" || !request.offer) continue;
      const { quote } = request.offer;
      const result = economics(quote.total, quote.cost ?? 0, targetPct);
      list.push({
        key: request.id,
        stage: "offered",
        requestId: request.id,
        studyId: request.studyId,
        originOrgId: request.originOrgId,
        startAt: request.offer.pickupAt,
        validUntil: request.offer.validUntil,
        revenue: quote.total,
        marginPct: result.marginPct,
        meetsTarget: result.meetsTarget,
      });
    }
    for (const shipment of shipments) {
      if (shipment.status !== "unconfirmed" && shipment.status !== "booked") continue;
      const plan = planOf(shipment);
      if (!plan) continue;
      const result = shipmentEconomics(shipment, targetPct);
      list.push({
        key: shipment.id,
        stage:
          shipment.status === "unconfirmed"
            ? "unconfirmed"
            : shipment.confirmation
              ? "confirmed"
              : "booked",
        shipmentId: shipment.id,
        requestId: shipment.references.requestId,
        studyId: shipment.studyId,
        originOrgId: shipment.originOrgId,
        startAt: plan.pickupAt,
        revenue: result?.revenue,
        marginPct: result?.marginPct,
        meetsTarget: result?.meetsTarget ?? true,
      });
    }
    return list.sort((a, b) => a.startAt.localeCompare(b.startAt));
  }, [requests, shipments, targetPct]);

  if (rows.length === 0) return <p className="text-sm text-fg-muted">{t("start.empty")}</p>;

  return (
    <>
      <ul className="flex flex-col gap-3">
        {rows.map((row) => {
          const stage = STAGE[row.stage];
          const waiting = row.stage === "unconfirmed";
          const left = new Date(row.startAt).getTime() - now;
          const originTz = orgNode(row.originOrgId)?.tz;
          return (
            <li
              key={row.key}
              className={`grid items-center gap-x-6 gap-y-3 rounded-2xl border p-4 lg:grid-cols-[minmax(0,1fr)_auto_auto_auto] ${
                waiting ? "border-warn/50 bg-warn-soft" : "border-line bg-surface-2"
              }`}
            >
              <div className="min-w-0">
                <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  {row.shipmentId ? (
                    <Link
                      href={`/sendungen/${row.shipmentId}`}
                      className="font-mono text-[13px] font-semibold text-accent-text hover:underline"
                    >
                      {row.shipmentId}
                    </Link>
                  ) : (
                    <span className="font-mono text-[13px] font-semibold text-fg">
                      {row.requestId}
                    </span>
                  )}
                  <span className="text-sm font-semibold text-fg">{requestLane(row)}</span>
                  <Pill tone={stage.tone}>{t(stage.label)}</Pill>
                </p>
                <p className="mt-1 text-xs text-fg-muted">
                  {t("confirm.customer", {
                    customer: getOrg(getStudy(row.studyId).sponsorId).name,
                  })}
                  {row.shipmentId && row.requestId && ` · ${row.requestId}`}
                  {" · "}
                  {t(stage.hint, {
                    until: row.validUntil ? formatDateTime(row.validUntil, lang) : "",
                  })}
                </p>
              </div>
              <p className="flex items-center gap-2.5">
                <Timer
                  className={`h-5 w-5 shrink-0 ${waiting ? "text-warn-text" : "text-accent-text"}`}
                  aria-hidden
                />
                <span>
                  <span className="block whitespace-nowrap font-mono text-lg font-semibold leading-tight text-fg">
                    {countdown(left, lang)}
                  </span>
                  <span className="block whitespace-nowrap text-xs text-fg-muted">
                    {t("start.left", { at: formatDateTime(row.startAt, lang, originTz) })}
                  </span>
                </span>
              </p>
              <p className="font-mono text-[13px] lg:text-right">
                {row.revenue !== undefined && (
                  <span className="block font-semibold text-fg">
                    {formatMoney(row.revenue, lang)}
                  </span>
                )}
                {row.marginPct !== undefined && (
                  <span
                    className={`block text-xs ${row.meetsTarget ? "text-fg-muted" : "text-bad-text"}`}
                  >
                    {t("price.margin")} {formatNumber(row.marginPct, lang, 1)} %
                    {!row.meetsTarget && ` · ${t("confirm.belowTarget", { target: targetPct })}`}
                  </span>
                )}
              </p>
              <div className="lg:w-52 lg:text-right">
                {waiting && row.shipmentId && (
                  <Button
                    variant="primary"
                    icon={<Check className="h-4 w-4" aria-hidden />}
                    disabled={!row.meetsTarget}
                    onClick={() => {
                      const outcome = confirm(row.shipmentId!);
                      setFailed(
                        outcome.ok ? undefined : { id: row.shipmentId!, error: outcome.error },
                      );
                    }}
                  >
                    {t("confirm.action")}
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {failed && (
        <p className="mt-3 text-sm text-bad-text" role="alert">
          {failed.id} · {t(CONFIRM_ERROR[failed.error] ?? "confirm.error.other")}
        </p>
      )}
    </>
  );
}
