"use client";

import { ArrowRight, Sparkles, Timer, Wallet } from "lucide-react";

import { PriceBreakdown } from "@/components/price/PriceBreakdown";
import { Pill, type Tone } from "@/components/ui/Pill";
import { getService } from "@/data/flights";
import { orgNode } from "@/data/network";
import { economics } from "@/engine/costing";
import { routeSummary } from "@/engine/routing";
import type { Offer, OfferBadge, Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDuration, formatLocal, formatMoney, formatNumber } from "@/lib/format";
import { RISK_KEY, RISK_TONE } from "@/lib/labels";
import { BADGE_KEY } from "@/lib/priceText";
import { useApp } from "@/store";

const BADGE_TONE: Record<OfferBadge, Tone> = {
  recommended: "accent",
  fastest: "cold",
  cheapest: "good",
};

const BADGE_ICON: Record<OfferBadge, typeof Sparkles> = {
  recommended: Sparkles,
  fastest: Timer,
  cheapest: Wallet,
};

/**
 * Angebote zu einer Anfrage, wie auf einer Buchungsplattform: je Transportkette Weg, Zeiten,
 * Haltezeit-Reserve und Nettopreis; die Kalkulation lässt sich je Angebot aufklappen. Die
 * Leitstelle sieht zusätzlich Einstand und Deckungsbeitrag je Angebot.
 */
export function OfferList({
  draft,
  offers,
  selectedId,
  onSelect,
}: {
  draft: Shipment;
  offers: readonly Offer[];
  selectedId: string | undefined;
  onSelect: (id: string) => void;
}) {
  const { t, lang } = useT();
  const originTz = orgNode(draft.originOrgId)?.tz;
  const destTz = orgNode(draft.destOrgId)?.tz;
  const targetPct = useApp((state) => state.targetMarginPct);

  return (
    <div role="radiogroup" aria-label={t("offer.title")} className="flex flex-col gap-3">
      {offers.map((offer) => {
        const selected = offer.id === selectedId;
        const eta = offer.plan.eta ?? offer.plan.plannedEta;
        const transit = (new Date(eta).getTime() - new Date(offer.pickupAt).getTime()) / 60000;
        const lead = offer.quote.lines.find(
          (line) => line.code === "short_notice" || line.code === "express",
        );
        const own =
          offer.quote.cost === undefined
            ? undefined
            : economics(offer.quote.total, offer.quote.cost, targetPct);
        return (
          <div
            key={offer.id}
            className={`rounded-2xl border transition ${
              selected ? "border-accent bg-accent-soft" : "border-line bg-surface-2"
            }`}
          >
            <button
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onSelect(offer.id)}
              className="grid w-full gap-x-6 gap-y-3 rounded-2xl p-4 text-left lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1.2fr)_auto] lg:items-center"
            >
              <span className="block min-w-0">
                <span className="flex min-h-6 flex-wrap items-center gap-1.5">
                  {offer.badges.map((badge) => {
                    const Icon = BADGE_ICON[badge];
                    return (
                      <Pill
                        key={badge}
                        tone={BADGE_TONE[badge]}
                        icon={<Icon className="h-3 w-3" aria-hidden />}
                      >
                        {t(BADGE_KEY[badge])}
                      </Pill>
                    );
                  })}
                  {offer.plan.risk !== "ok" && (
                    <Pill tone={RISK_TONE[offer.plan.risk]}>{t(RISK_KEY[offer.plan.risk])}</Pill>
                  )}
                </span>
                <span className="mt-2 block text-sm font-semibold leading-snug text-fg">
                  {routeSummary(draft, offer.itinerary, t("route.step.reicing"))}
                </span>
                <span className="mt-1 block font-mono text-xs text-fg-muted">
                  {offer.itinerary.flights
                    .map((flight) => getService(flight.serviceId).flightNo)
                    .join(" · ")}
                </span>
              </span>

              <span className="block min-w-0 text-sm">
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[13px] text-fg">
                  <span>{formatLocal(offer.pickupAt, lang, originTz)}</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden />
                  <span>{formatLocal(eta, lang, destTz)}</span>
                </span>
                <span className="mt-1 block text-xs text-fg-muted">
                  {t("offer.transit", { duration: formatDuration(transit, lang) })} ·{" "}
                  {t("offer.reserve", {
                    duration: formatDuration(offer.plan.holdMarginMin ?? 0, lang),
                  })}
                </span>
              </span>

              <span className="block lg:text-right">
                <span className="block text-xl font-semibold tracking-tight text-fg">
                  {formatMoney(offer.quote.total, lang)}
                </span>
                <span className="block text-xs text-fg-subtle">{t("price.net")}</span>
                {lead && (
                  <span className="mt-1 block text-xs text-fg-muted">
                    {t(lead.code === "express" ? "offer.incl.express" : "offer.incl.short_notice", {
                      amount: formatMoney(lead.amount, lang),
                    })}
                  </span>
                )}
                {own && (
                  <span
                    className={`mt-1 block font-mono text-xs ${
                      own.meetsTarget ? "text-fg-muted" : "text-warn-text"
                    }`}
                  >
                    {t("offer.own", {
                      cost: formatMoney(own.cost, lang),
                      pct: formatNumber(own.marginPct, lang, 1),
                    })}
                  </span>
                )}
              </span>
            </button>
            <details className="border-t border-line px-4 py-2.5 text-sm">
              <summary className="cursor-pointer select-none text-xs font-semibold text-accent-text">
                {t("offer.breakdown", { count: offer.quote.lines.length })}
              </summary>
              <div className="mt-2 pb-2">
                <PriceBreakdown
                  lines={offer.quote.lines}
                  caption={t("offer.breakdownCaption", { id: offer.id })}
                />
                <p className="mt-3 text-xs text-fg-subtle">
                  {t("offer.ref", {
                    id: offer.id,
                    tariff: offer.quote.tariffId,
                    kg: offer.quote.chargeableKg,
                  })}
                </p>
              </div>
            </details>
          </div>
        );
      })}
    </div>
  );
}
