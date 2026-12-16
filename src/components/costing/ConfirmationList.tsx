"use client";

import { Check } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { requestLane } from "@/components/booking/RequestList";
import { Button } from "@/components/ui/Button";
import { getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { shipmentEconomics } from "@/engine/costing";
import type { Shipment } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { type ConfirmError, useApp } from "@/store";

export const CONFIRM_ERROR: Partial<Record<ConfirmError, TKey>> = {
  pickup_passed: "confirm.error.pickup_passed",
  below_target: "confirm.error.below_target",
};

/**
 * Buchungen ohne Preisvereinbarung, die auf die Bestätigung der Leitstelle warten. Erst mit
 * der Bestätigung startet der Transport; ohne sie verfällt die Buchung mit dem Abholtermin.
 */
export function ConfirmationList({
  shipments,
  targetPct,
}: {
  shipments: readonly Shipment[];
  targetPct: number;
}) {
  const { t, lang } = useT();
  const confirm = useApp((state) => state.confirmBooking);
  const [failed, setFailed] = useState<{ id: string; error: ConfirmError }>();
  const waiting = shipments
    .filter((item) => item.status === "unconfirmed")
    .sort((a, b) => (a.route?.pickupAt ?? "").localeCompare(b.route?.pickupAt ?? ""));

  return (
    <>
      {waiting.length === 0 ? (
        <p className="text-sm text-fg-muted">{t("confirm.empty")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {waiting.map((shipment) => {
            const result = shipmentEconomics(shipment, targetPct);
            const sponsor = getOrg(getStudy(shipment.studyId).sponsorId).name;
            const originTz = orgNode(shipment.originOrgId)?.tz;
            return (
              <li
                key={shipment.id}
                className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-warn/50 bg-warn-soft p-4"
              >
                <div className="min-w-0">
                  <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                    <Link
                      href={`/sendungen/${shipment.id}`}
                      className="font-mono text-[13px] font-semibold text-accent-text hover:underline"
                    >
                      {shipment.id}
                    </Link>
                    <span className="text-sm font-semibold text-fg">{requestLane(shipment)}</span>
                  </p>
                  <p className="mt-1 text-xs text-fg-muted">
                    {t("confirm.customer", { customer: sponsor })}
                    {shipment.references.requestId && ` · ${shipment.references.requestId}`}
                  </p>
                  {shipment.route && (
                    <p className="mt-1 text-xs font-medium text-fg">
                      {t("confirm.until", {
                        until: formatDateTime(shipment.route.pickupAt, lang, originTz),
                      })}
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
                  {result && (
                    <p className="text-right font-mono text-[13px]">
                      <span className="block font-semibold text-fg">
                        {formatMoney(result.revenue, lang)}
                      </span>
                      <span
                        className={`block text-xs ${result.meetsTarget ? "text-fg-muted" : "text-bad-text"}`}
                      >
                        {t("price.margin")} {formatNumber(result.marginPct, lang, 1)} %
                        {!result.meetsTarget &&
                          ` · ${t("confirm.belowTarget", { target: targetPct })}`}
                      </span>
                    </p>
                  )}
                  <Button
                    variant="primary"
                    icon={<Check className="h-4 w-4" aria-hidden />}
                    disabled={result !== undefined && !result.meetsTarget}
                    onClick={() => {
                      const outcome = confirm(shipment.id);
                      setFailed(outcome.ok ? undefined : { id: shipment.id, error: outcome.error });
                    }}
                  >
                    {t("confirm.action")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {failed && (
        <p className="mt-3 text-sm text-bad-text" role="alert">
          {failed.id} · {t(CONFIRM_ERROR[failed.error] ?? "confirm.error.other")}
        </p>
      )}
    </>
  );
}
