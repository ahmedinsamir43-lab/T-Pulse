"use client";

import type { PriceLine } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatMoney, formatMoneyDelta } from "@/lib/format";
import { basisText, GROUP_KEY, GROUP_ORDER, priceLineLabel } from "@/lib/priceText";

/**
 * Preispositionen einer Kalkulation, nach Leistungsart gegliedert. Mit `delta` stehen die
 * Beträge mit Vorzeichen (Mehr- und Minderkosten einer Umplanung). Unter jeder berechneten
 * Position steht ihr Rechenweg. Einstand und Deckungsbeitrag erscheinen nur, wenn die
 * Positionen Einstandskosten tragen (Leitstelle).
 */
export function PriceBreakdown({
  lines,
  delta = false,
  caption,
}: {
  lines: readonly PriceLine[];
  delta?: boolean;
  caption: string;
}) {
  const { t, lang } = useT();
  const withCost = lines.some((line) => line.cost !== undefined);
  const money = (value: number) =>
    delta ? formatMoneyDelta(value, lang) : formatMoney(value, lang);
  const groups = GROUP_ORDER.map((group) => ({
    group,
    lines: lines.filter((line) => line.group === group),
  })).filter((item) => item.lines.length > 0);

  return (
    <table className="w-full text-sm">
      <caption className="sr-only">{caption}</caption>
      <thead>
        <tr className="text-left text-xs text-fg-subtle">
          <th scope="col" className="pb-1.5 font-medium">
            {t("price.col.item")}
          </th>
          {withCost && (
            <th scope="col" className="pb-1.5 pl-3 text-right font-medium">
              {t("price.col.cost")}
            </th>
          )}
          <th scope="col" className="pb-1.5 pl-3 text-right font-medium">
            {t("price.col.amount")}
          </th>
          {withCost && (
            <th scope="col" className="pb-1.5 pl-3 text-right font-medium">
              <abbr title={t("price.margin")} className="no-underline">
                {t("price.col.margin")}
              </abbr>
            </th>
          )}
        </tr>
      </thead>
      {groups.map(({ group, lines: items }) => (
        <tbody key={group}>
          <tr>
            <th
              scope="colgroup"
              colSpan={withCost ? 4 : 2}
              className="pb-1 pt-3 text-left text-[11px] font-semibold uppercase tracking-wide text-fg-subtle"
            >
              {t(GROUP_KEY[group])}
            </th>
          </tr>
          {items.map((line) => {
            const basis = basisText(line, t, lang);
            return (
              <tr key={line.key} className="border-t border-line align-baseline">
                <td className="py-1.5 text-fg-muted">
                  {priceLineLabel(line, t, lang)}
                  {basis && <span className="block text-xs text-fg-subtle">{basis}</span>}
                </td>
                {withCost && (
                  <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono text-[13px] text-fg-subtle">
                    {money(line.cost ?? 0)}
                  </td>
                )}
                <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono text-[13px] text-fg">
                  {money(line.amount)}
                </td>
                {withCost && (
                  <td className="whitespace-nowrap py-1.5 pl-3 text-right font-mono text-[13px] text-fg-muted">
                    {money(line.amount - (line.cost ?? 0))}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      ))}
    </table>
  );
}
