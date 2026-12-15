"use client";

import { useMemo } from "react";

import { requestLane } from "@/components/booking/RequestList";
import { getOrg } from "@/data/network";
import { STUDIES } from "@/data/studies";
import { customerStats, relationKey } from "@/engine/requests";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatMoney, formatNumber } from "@/lib/format";
import { useApp } from "@/store";

/**
 * Buchungen je Kunde: wie oft jeder Auftraggeber gebucht hat, auf welchen Relationen, mit
 * welchem Auftragswert und Deckungsbeitrag. Grundlage für Preisvereinbarungen.
 */
export function CustomerTable({ shipments }: { shipments: readonly Shipment[] }) {
  const { t, lang } = useT();
  const requests = useApp((state) => state.requests);
  const agreements = useApp((state) => state.agreements);
  const rows = useMemo(
    () => customerStats(STUDIES, shipments, requests, agreements),
    [shipments, requests, agreements],
  );
  const total = rows.reduce(
    (sum, row) => ({
      bookings: sum.bookings + row.bookings,
      cancelled: sum.cancelled + row.cancelled,
      openRequests: sum.openRequests + row.openRequests,
      revenue: sum.revenue + row.revenue,
      cost: sum.cost + row.cost,
    }),
    { bookings: 0, cancelled: 0, openRequests: 0, revenue: 0, cost: 0 },
  );
  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-3 text-right font-mono text-[13px]";
  const share = (revenue: number, cost: number) =>
    revenue > 0 ? `${formatNumber(((revenue - cost) / revenue) * 100, lang, 1)} %` : "–";

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[900px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${head} text-left`}>
              {t("customer.col.customer")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("agreement.col.bookings")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("customer.col.cancelled")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("customer.col.requests")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.revenue")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.marginPct")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("customer.col.last")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.sponsorId} className="border-b border-line align-top">
              <th scope="row" className="px-4 py-3 text-left text-sm font-medium text-fg">
                {getOrg(row.sponsorId).name}
                <ul className="mt-1.5 flex flex-col gap-0.5 text-xs font-normal text-fg-muted">
                  {row.relations.map((relation) => (
                    <li key={relationKey(relation)} className="flex justify-between gap-4">
                      <span>
                        {requestLane(relation)}
                        <span className="text-fg-subtle">
                          {" "}
                          · {getOrg(relation.originOrgId).name}
                        </span>
                      </span>
                      <span className="whitespace-nowrap font-mono">
                        {t("customer.times", { count: relation.bookings })}
                      </span>
                    </li>
                  ))}
                </ul>
              </th>
              <td className="whitespace-nowrap px-4 py-3 text-right font-mono text-lg font-semibold text-fg">
                {row.bookings}
              </td>
              <td className={`${num} text-fg-muted`}>{row.cancelled}</td>
              <td className={`${num} text-fg-muted`}>{row.openRequests}</td>
              <td className={`${num} text-fg`}>
                {row.bookings > 0 ? formatMoney(row.revenue, lang) : "–"}
              </td>
              <td className={`${num} text-fg-muted`}>{share(row.revenue, row.cost)}</td>
              <td className={`${num} text-fg-muted`}>
                {row.lastBookedAt ? formatDateTime(row.lastBookedAt, lang) : "–"}
              </td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-surface-2 text-sm font-semibold text-fg">
            <th scope="row" className="px-4 py-3 text-left">
              {t("costing.total")}
            </th>
            <td className={num}>{total.bookings}</td>
            <td className={num}>{total.cancelled}</td>
            <td className={num}>{total.openRequests}</td>
            <td className={num}>{formatMoney(total.revenue, lang)}</td>
            <td className={num}>{share(total.revenue, total.cost)}</td>
            <td className={num} />
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
