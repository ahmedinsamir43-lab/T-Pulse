"use client";

import { useMemo, useState } from "react";

import { requestLane } from "@/components/booking/RequestList";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { getOrg } from "@/data/network";
import { getStudy, STUDIES } from "@/data/studies";
import { relationKey, relationStats } from "@/engine/requests";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatMoney, formatNumber } from "@/lib/format";
import { useApp } from "@/store";

/**
 * Preisvereinbarungen je Relation: Wo eine Vereinbarung besteht, sehen Kunden die Preise
 * sofort und buchen ohne Rückfrage. Die Leitstelle erteilt oder widerruft sie mit Begründung;
 * häufig gebuchte Relationen ohne Vereinbarung sind gekennzeichnet.
 */
export function AgreementTable({ shipments }: { shipments: readonly Shipment[] }) {
  const { t, lang } = useT();
  const agreements = useApp((state) => state.agreements);
  const setAgreement = useApp((state) => state.setAgreement);
  const [editing, setEditing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const rows = useMemo(
    () => relationStats(STUDIES, shipments, agreements),
    [shipments, agreements],
  );
  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-3 text-right font-mono text-[13px]";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${head} text-left`}>
              {t("costing.col.lane")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("agreement.col.bookings")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.revenue")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.marginPct")}
            </th>
            <th scope="col" className={`${head} text-left`}>
              {t("agreement.col.mode")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              <span className="sr-only">{t("agreement.col.action")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => {
            const key = relationKey(row);
            const open = editing === key;
            return (
              <tr key={key} className="border-b border-line align-top last:border-0">
                <th scope="row" className="px-4 py-3 text-left text-sm font-medium text-fg">
                  {requestLane(row)}
                  <span className="block text-xs font-normal text-fg-subtle">
                    {getOrg(getStudy(row.studyId).sponsorId).name} · {getOrg(row.originOrgId).name}
                  </span>
                </th>
                <td className={`${num} text-fg`}>{row.bookings}</td>
                <td className={`${num} text-fg-muted`}>
                  {row.bookings > 0 ? formatMoney(row.revenue, lang) : "–"}
                </td>
                <td className={`${num} text-fg-muted`}>
                  {row.bookings > 0 ? `${formatNumber(row.marginPct, lang, 1)} %` : "–"}
                </td>
                <td className="px-4 py-3 text-sm">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Pill tone={row.agreed ? "good" : "idle"}>
                      {t(row.agreed ? "agreement.active" : "agreement.onRequest")}
                    </Pill>
                    {row.recommended && <Pill tone="accent">{t("agreement.frequent")}</Pill>}
                  </span>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {t(row.agreed ? "agreement.activeHint" : "agreement.onRequestHint")}
                  </span>
                </td>
                <td className="px-4 py-3 text-right">
                  {open ? (
                    <form
                      className="flex min-w-[16rem] flex-col items-end gap-2"
                      onSubmit={(event) => {
                        event.preventDefault();
                        if (setAgreement(row.studyId, row.originOrgId, !row.agreed, reason)) {
                          setEditing(null);
                          setReason("");
                        }
                      }}
                    >
                      <label htmlFor={`agreement-${key}`} className="sr-only">
                        {t("agreement.reason")}
                      </label>
                      <textarea
                        id={`agreement-${key}`}
                        rows={2}
                        value={reason}
                        placeholder={t("agreement.reason")}
                        onChange={(event) => setReason(event.target.value)}
                        className="w-full rounded-xl border border-line-strong bg-surface p-2.5 text-left text-sm text-fg placeholder:text-fg-subtle"
                      />
                      <span className="flex gap-2">
                        <Button
                          type="submit"
                          variant={row.agreed ? "danger" : "primary"}
                          disabled={reason.trim().length < 10}
                        >
                          {t(row.agreed ? "agreement.revoke" : "agreement.grant")}
                        </Button>
                        <Button variant="ghost" onClick={() => setEditing(null)}>
                          {t("proposal.abort")}
                        </Button>
                      </span>
                    </form>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setEditing(key);
                        setReason("");
                      }}
                      className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent-text hover:bg-accent-soft"
                    >
                      {t(row.agreed ? "agreement.revoke" : "agreement.grant")}
                    </button>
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
