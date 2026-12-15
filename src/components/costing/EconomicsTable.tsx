"use client";

import Link from "next/link";

import { laneText } from "@/components/shipments/ShipmentTable";
import { Pill } from "@/components/ui/Pill";
import type { Portfolio } from "@/engine/costing";
import type { Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatMoney, formatMoneyDelta, formatNumber } from "@/lib/format";
import { STATUS_KEY, STATUS_TONE } from "@/lib/labels";

/**
 * Wirtschaftlichkeit je Sendung: Auftragswert, Einstand und Deckungsbeitrag einschließlich
 * der Mehr- oder Minderkosten aus Umplanungen, verglichen mit dem Ziel-Deckungsbeitrag.
 */
export function EconomicsTable({
  portfolio,
  shipments,
  targetPct,
}: {
  portfolio: Portfolio;
  shipments: readonly Shipment[];
  targetPct: number;
}) {
  const { t, lang } = useT();
  const byId = new Map(shipments.map((shipment) => [shipment.id, shipment]));
  if (portfolio.rows.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-fg-muted">{t("costing.empty")}</p>;
  }
  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-3 text-right font-mono text-[13px]";
  const share = (value: number) => `${formatNumber(value, lang, 1)} %`;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[980px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${head} text-left`}>
              {t("costing.col.shipment")}
            </th>
            <th scope="col" className={`${head} text-left`}>
              {t("costing.col.lane")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.revenue")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.cost")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("price.margin")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.changes")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.target", { pct: targetPct })}
            </th>
          </tr>
        </thead>
        <tbody>
          {portfolio.rows.map((row) => {
            const shipment = byId.get(row.shipmentId);
            return (
              <tr key={row.shipmentId} className="border-b border-line hover:bg-surface-2/60">
                <th scope="row" className="whitespace-nowrap px-4 py-3 text-left align-top">
                  <Link
                    href={`/sendungen/${row.shipmentId}`}
                    className="font-mono text-[13px] font-semibold text-accent-text hover:underline"
                  >
                    {row.shipmentId}
                  </Link>
                  {shipment && (
                    <span className="mt-1.5 block font-normal">
                      <Pill tone={STATUS_TONE[shipment.status]}>
                        {t(STATUS_KEY[shipment.status])}
                      </Pill>
                    </span>
                  )}
                </th>
                <td className="px-4 py-3 align-top text-sm text-fg-muted">
                  {shipment && laneText(shipment)}
                  <span className="mt-1 block text-xs text-fg-subtle">
                    {t("costing.perKg", {
                      kg: row.chargeableKg,
                      amount: formatMoney(row.costPerKg, lang),
                    })}
                  </span>
                </td>
                <td className={`${num} align-top text-fg`}>{formatMoney(row.revenue, lang)}</td>
                <td className={`${num} align-top text-fg-muted`}>{formatMoney(row.cost, lang)}</td>
                <td className={`${num} align-top text-fg`}>
                  {formatMoney(row.margin, lang)}
                  <span className="mt-1 block text-xs text-fg-subtle">{share(row.marginPct)}</span>
                </td>
                <td className={`${num} align-top text-fg-muted`}>
                  {row.changes.count === 0 ? (
                    <span className="font-sans text-xs text-fg-subtle">
                      {t("costing.noChange")}
                    </span>
                  ) : (
                    <>
                      {formatMoneyDelta(row.changes.revenue, lang)}
                      <span className="mt-1 block text-xs text-fg-subtle">
                        {t("costing.changeCost", {
                          amount: formatMoneyDelta(row.changes.cost, lang),
                        })}
                      </span>
                    </>
                  )}
                </td>
                <td className="px-4 py-3 text-right align-top">
                  <Pill tone={row.meetsTarget ? "good" : "warn"}>
                    {t(row.meetsTarget ? "costing.above" : "costing.below", {
                      amount: formatMoney(Math.abs(row.gap), lang),
                    })}
                  </Pill>
                  <span className="mt-1 block font-mono text-xs text-fg-subtle">
                    {t("costing.targetPriceShort", {
                      amount: formatMoney(row.targetPrice, lang),
                    })}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-surface-2">
            <th scope="row" colSpan={2} className="px-4 py-3 text-left text-sm font-semibold">
              {t("costing.total")}
            </th>
            <td className={`${num} font-semibold text-fg`}>
              {formatMoney(portfolio.revenue, lang)}
            </td>
            <td className={`${num} font-semibold text-fg`}>{formatMoney(portfolio.cost, lang)}</td>
            <td className={`${num} font-semibold text-fg`}>
              {formatMoney(portfolio.margin, lang)}
              <span className="mt-1 block text-xs font-normal text-fg-subtle">
                {share(portfolio.marginPct)}
              </span>
            </td>
            <td className={`${num} font-semibold text-fg`}>
              {portfolio.changes.count > 0 && formatMoneyDelta(portfolio.changes.revenue, lang)}
            </td>
            <td className="px-4 py-3 text-right">
              <Pill tone={portfolio.meetsTarget ? "good" : "warn"}>
                {t(portfolio.meetsTarget ? "costing.above" : "costing.below", {
                  amount: formatMoney(Math.abs(portfolio.gap), lang),
                })}
              </Pill>
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
