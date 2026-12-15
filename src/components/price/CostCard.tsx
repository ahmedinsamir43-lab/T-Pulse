"use client";

import { PriceBreakdown } from "@/components/price/PriceBreakdown";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { economics } from "@/engine/costing";
import { currentTotal } from "@/engine/pricing";
import type { BookedPrice } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatMoney, formatMoneyDelta, formatNumber } from "@/lib/format";
import { BADGE_KEY } from "@/lib/priceText";
import { useApp } from "@/store";

/**
 * Kosten einer Sendung: gebuchte Kalkulation, Mehr- und Minderkosten je Umplanung und der
 * aktuelle Auftragswert. Trägt der Preis Einstandskosten (nur Leitstelle), erscheinen
 * zusätzlich Kosten, Deckungsbeitrag und der Vergleich mit dem Ziel-Deckungsbeitrag.
 */
export function CostCard({ price, cancelled }: { price: BookedPrice; cancelled: boolean }) {
  const { t, lang } = useT();
  const changes = price.changes ?? [];
  const { total, cost } = currentTotal(price);
  const withCost = price.cost !== undefined;
  const targetPct = useApp((state) => state.targetMarginPct);
  const result = economics(total, cost, targetPct);
  const margin = result.margin;

  return (
    <Card
      title={t("price.title")}
      subtitle={t("price.subtitle", {
        offer: price.offerId,
        tariff: price.tariffId,
        time: formatDateTime(price.quotedAt, lang),
      })}
      actions={
        <span className="flex flex-wrap justify-end gap-1.5">
          {price.badges.map((badge) => (
            <Pill key={badge} tone="idle">
              {t(BADGE_KEY[badge])}
            </Pill>
          ))}
        </span>
      }
    >
      <PriceBreakdown lines={price.lines} caption={t("price.title")} />
      <div className="mt-3 flex items-baseline justify-between gap-3 border-t border-line-strong pt-3 text-sm">
        <span className="font-medium text-fg">{t("price.booked")}</span>
        <span className="font-mono text-[13px] font-semibold text-fg">
          {formatMoney(price.total, lang)}
        </span>
      </div>

      {changes.map((change) => (
        <div key={change.version} className="mt-5 rounded-xl border border-line bg-surface-2 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
            <h3 className="text-sm font-semibold text-fg">
              {t("price.change", { version: change.version })}
            </h3>
            <span
              className={`font-mono text-[13px] font-semibold ${
                change.total > 0 ? "text-warn-text" : "text-good-text"
              }`}
            >
              {formatMoneyDelta(change.total, lang)}
            </span>
          </div>
          <p className="mb-2 mt-0.5 text-xs text-fg-subtle">{formatDateTime(change.at, lang)}</p>
          {change.lines.length > 0 ? (
            <PriceBreakdown
              lines={change.lines}
              delta
              caption={t("price.change", { version: change.version })}
            />
          ) : (
            <p className="text-sm text-fg-muted">{t("price.changeNone")}</p>
          )}
        </div>
      ))}

      <dl className="mt-5 flex flex-col gap-1.5 rounded-xl bg-surface-3 p-3 text-sm">
        <div className="flex items-baseline justify-between gap-3">
          <dt className="font-semibold text-fg">{t("price.total")}</dt>
          <dd className="text-lg font-semibold tracking-tight text-fg">
            {formatMoney(total, lang)}
          </dd>
        </div>
        {withCost && (
          <>
            <div className="flex items-baseline justify-between gap-3 text-fg-muted">
              <dt>{t("price.cost")}</dt>
              <dd className="font-mono text-[13px]">{formatMoney(cost, lang)}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-fg-muted">
              <dt>{t("price.margin")}</dt>
              <dd className="font-mono text-[13px]">
                {formatMoney(margin, lang)} ·{" "}
                {t("costing.kpi.marginHint", {
                  pct: formatNumber(result.marginPct, lang, 1),
                  target: targetPct,
                })}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-3 text-fg-muted">
              <dt>{t("costing.targetPrice", { pct: targetPct })}</dt>
              <dd className="font-mono text-[13px]">{formatMoney(result.targetPrice, lang)}</dd>
            </div>
            <div className="mt-1 flex items-center justify-between gap-3 border-t border-line pt-2">
              <dt className="text-fg-muted">{t("costing.check")}</dt>
              <dd>
                <Pill tone={result.meetsTarget ? "good" : "warn"}>
                  {t(result.meetsTarget ? "costing.above" : "costing.below", {
                    amount: formatMoney(Math.abs(result.gap), lang),
                  })}
                </Pill>
              </dd>
            </div>
          </>
        )}
      </dl>
      <p className="mt-3 text-xs text-fg-subtle">
        {t(cancelled ? "price.noteCancelled" : withCost ? "price.noteControl" : "price.note", {
          kg: price.chargeableKg,
        })}
      </p>
    </Card>
  );
}
