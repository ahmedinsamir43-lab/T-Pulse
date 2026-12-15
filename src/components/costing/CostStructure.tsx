"use client";

import type { GroupShare } from "@/engine/costing";
import { useT } from "@/i18n/useT";
import { formatMoney, formatNumber } from "@/lib/format";
import { GROUP_KEY } from "@/lib/priceText";

const pct = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : 0);

/**
 * Kostenstruktur: je Leistungsart ein Balken aus Einstand und Deckungsbeitrag, in der Länge
 * proportional zum Preis. Die Zahlen stehen in derselben Zeile; der Balken zeigt nur das
 * Verhältnis. Farben: Messreihe (Einstand) und Violett (Deckungsbeitrag), gegen beide
 * Flächen auf Unterscheidbarkeit geprüft.
 */
export function CostStructure({
  groups,
  revenue,
  cost,
}: {
  groups: readonly GroupShare[];
  revenue: number;
  cost: number;
}) {
  const { t, lang } = useT();
  const widest = Math.max(1, ...groups.map((item) => item.revenue));
  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-3 text-right font-mono text-[13px]";
  const share = (value: number) => `${formatNumber(value, lang, 1)} %`;

  return (
    <div className="overflow-x-auto">
      <ul className="flex flex-wrap gap-x-5 gap-y-1 px-5 pt-4 text-xs text-fg-muted">
        <li className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-series" aria-hidden />
          {t("costing.col.cost")}
        </li>
        <li className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-sm bg-violet" aria-hidden />
          {t("price.margin")}
        </li>
      </ul>
      <table className="mt-1 w-full min-w-[760px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${head} text-left`}>
              {t("costing.col.group")}
            </th>
            <th scope="col" className={`${head} w-[32%] text-left`}>
              {t("costing.col.share")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.cost")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.price")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("price.margin")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.marginPct")}
            </th>
          </tr>
        </thead>
        <tbody>
          {groups.map((item) => (
            <tr key={item.group} className="border-b border-line">
              <th scope="row" className="px-4 py-3 text-left text-sm font-medium text-fg">
                {t(GROUP_KEY[item.group])}
                <span className="block text-xs font-normal text-fg-subtle">
                  {t("costing.shareOfRevenue", { pct: share(pct(item.revenue, revenue)) })}
                </span>
              </th>
              <td className="px-4 py-3">
                <div className="flex h-3 gap-0.5" aria-hidden>
                  <span
                    className="h-full bg-series"
                    style={{ width: `${pct(item.cost, widest)}%` }}
                    title={`${t("costing.col.cost")}: ${formatMoney(item.cost, lang)}`}
                  />
                  <span
                    className="h-full rounded-r bg-violet"
                    style={{ width: `${pct(Math.max(0, item.margin), widest)}%` }}
                    title={`${t("price.margin")}: ${formatMoney(item.margin, lang)}`}
                  />
                </div>
              </td>
              <td className={`${num} text-fg-muted`}>{formatMoney(item.cost, lang)}</td>
              <td className={`${num} text-fg`}>{formatMoney(item.revenue, lang)}</td>
              <td className={`${num} text-fg`}>{formatMoney(item.margin, lang)}</td>
              <td className={`${num} text-fg-muted`}>{share(pct(item.margin, item.revenue))}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="bg-surface-2">
            <th scope="row" colSpan={2} className="px-4 py-3 text-left text-sm font-semibold">
              {t("costing.total")}
            </th>
            <td className={`${num} font-semibold text-fg`}>{formatMoney(cost, lang)}</td>
            <td className={`${num} font-semibold text-fg`}>{formatMoney(revenue, lang)}</td>
            <td className={`${num} font-semibold text-fg`}>{formatMoney(revenue - cost, lang)}</td>
            <td className={`${num} font-semibold text-fg`}>
              {share(pct(revenue - cost, revenue))}
            </td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
