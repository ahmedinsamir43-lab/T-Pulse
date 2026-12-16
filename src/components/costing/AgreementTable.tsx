"use client";

import { useMemo, useState } from "react";

import { requestLane } from "@/components/booking/RequestList";
import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import { getOrg } from "@/data/network";
import { getStudy, STUDIES } from "@/data/studies";
import { relationKey, relationStats, tariffCheck, type TariffCheck } from "@/engine/requests";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatMoney, formatNumber } from "@/lib/format";
import { useApp } from "@/store";
import { useNow } from "@/store/clock";

const HOUR = 3600_000;
const TARIFF_KEY = {
  ok: "agreement.tariff.ok",
  partial: "agreement.tariff.partial",
  below: "agreement.tariff.below",
  none: "agreement.tariff.none",
} as const;
const TARIFF_TONE = { ok: "good", partial: "warn", below: "bad", none: "idle" } as const;

/**
 * Preisvereinbarungen je Relation: Wo eine Vereinbarung besteht, sehen Kunden die Preise
 * sofort und buchen ohne Rückfrage. Die Leitstelle erteilt oder widerruft sie mit Begründung;
 * häufig gebuchte Relationen ohne Vereinbarung sind gekennzeichnet. Erteilt wird nur, solange
 * der Tarif der Relation den Ziel-Deckungsbeitrag erreicht; fällt er später darunter, laufen
 * die betroffenen Angebote wieder über die Anfrage.
 */
export function AgreementTable({
  shipments,
  targetPct,
}: {
  shipments: readonly Shipment[];
  targetPct: number;
}) {
  const { t, lang } = useT();
  const agreements = useApp((state) => state.agreements);
  const setAgreement = useApp((state) => state.setAgreement);
  const [editing, setEditing] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const rows = useMemo(
    () => relationStats(STUDIES, shipments, agreements),
    [shipments, agreements],
  );
  // Die Tarifprüfung hängt vom Flugplan der nächsten Tage ab; stündlich genügt
  const now = useNow(HOUR);
  const checks = useMemo(
    () =>
      new Map<string, TariffCheck>(
        rows.map((row) => [relationKey(row), tariffCheck(row, now, targetPct)]),
      ),
    [rows, now, targetPct],
  );
  const pct = (value: number) => formatNumber(value, lang, 1);
  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-3 text-right font-mono text-[13px]";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1040px] border-collapse">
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
              {t("agreement.col.tariff")}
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
            const check = checks.get(key)!;
            // Eine Vereinbarung ruht, wenn kein Angebot der Relation das Ziel erreicht
            const suspended = row.agreed && check.state !== "ok" && check.state !== "partial";
            const blocked = !row.agreed && check.state !== "ok";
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
                  <Pill tone={TARIFF_TONE[check.state]}>
                    {t(TARIFF_KEY[check.state], { target: targetPct })}
                  </Pill>
                  {check.offers > 0 && (
                    <span className="mt-1 block whitespace-nowrap font-mono text-xs text-fg-subtle">
                      {check.minMarginPct === check.maxMarginPct
                        ? `${pct(check.minMarginPct)} %`
                        : `${pct(check.minMarginPct)} – ${pct(check.maxMarginPct)} %`}
                    </span>
                  )}
                </td>
                <td className="px-4 py-3 text-sm">
                  <span className="flex flex-wrap items-center gap-1.5">
                    <Pill tone={suspended ? "warn" : row.agreed ? "good" : "idle"}>
                      {t(
                        suspended
                          ? "agreement.suspended"
                          : row.agreed
                            ? "agreement.active"
                            : "agreement.onRequest",
                      )}
                    </Pill>
                    {row.recommended && <Pill tone="accent">{t("agreement.frequent")}</Pill>}
                  </span>
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {t(
                      suspended
                        ? "agreement.suspendedHint"
                        : row.agreed && check.state === "partial"
                          ? "agreement.partialHint"
                          : row.agreed
                            ? "agreement.activeHint"
                            : "agreement.onRequestHint",
                    )}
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
                  ) : blocked ? (
                    <span className="inline-block text-xs leading-snug text-fg-subtle">
                      {t("agreement.grantBlocked")}
                    </span>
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
