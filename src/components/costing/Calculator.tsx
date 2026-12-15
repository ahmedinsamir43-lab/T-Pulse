"use client";

import { ArrowRight, ClipboardPlus, Coins, TrendingUp } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { PriceBreakdown } from "@/components/price/PriceBreakdown";
import { Field, INPUT_CLASS } from "@/components/ui/Field";
import { Pill, type Tone } from "@/components/ui/Pill";
import { getService } from "@/data/flights";
import { getOrg, orgNode } from "@/data/network";
import { STUDIES } from "@/data/studies";
import { defaultReadyAt, draftShipment } from "@/engine/booking";
import { costedOptions, type CostBadge } from "@/engine/costing";
import { QUOTE_STEP_MS } from "@/engine/offers";
import { routeSummary } from "@/engine/routing";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import {
  formatDuration,
  formatLocal,
  formatMoney,
  formatNumber,
  fromLocalInput,
  toLocalInput,
} from "@/lib/format";
import { RISK_KEY, RISK_TONE } from "@/lib/labels";
import { BADGE_KEY } from "@/lib/priceText";
import { simDate, useNow } from "@/store/clock";

const COST_BADGE: Record<CostBadge, { key: TKey; tone: Tone; icon: typeof Coins }> = {
  lowest_cost: { key: "costing.badge.lowest_cost", tone: "cold", icon: Coins },
  best_margin: { key: "costing.badge.best_margin", tone: "violet", icon: TrendingUp },
};

/**
 * Transportkalkulator der Leitstelle: alle Transportketten einer Relation mit Einstand, Preis,
 * Deckungsbeitrag und Zielpreis. Er rechnet mit derselben Engine wie die Buchung, belegt aber
 * weder Sendungsnummer noch Datenlogger.
 */
export function Calculator({ targetPct }: { targetPct: number }) {
  const { t, lang } = useT();
  const [studyId, setStudyId] = useState(STUDIES[0]!.id);
  const [originChoice, setOriginChoice] = useState<string | undefined>(undefined);
  const [readyAt, setReadyAt] = useState(() => toLocalInput(defaultReadyAt(simDate())));

  const study = STUDIES.find((item) => item.id === studyId) ?? STUDIES[0]!;
  const originOrgId =
    originChoice && study.originOrgIds.includes(originChoice)
      ? originChoice
      : study.originOrgIds[0]!;
  const now = useNow(QUOTE_STEP_MS);
  const readyIso = fromLocalInput(readyAt);
  const draft = useMemo(
    () =>
      readyIso && new Date(readyIso).getTime() >= now
        ? draftShipment(study.id, originOrgId, readyIso, new Date(now))
        : undefined,
    [study, originOrgId, readyIso, now],
  );
  const options = useMemo(
    () => (draft ? costedOptions(draft, now, targetPct) : []),
    [draft, now, targetPct],
  );
  const originTz = orgNode(originOrgId)?.tz;
  const destTz = orgNode(study.destOrgId)?.tz;
  const city = (orgId: string) => orgNode(orgId)?.city ?? getOrg(orgId).name;
  const share = (value: number) => `${formatNumber(value, lang, 1)} %`;

  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-4 md:grid-cols-3">
        <Field label={t("costing.calc.study")} htmlFor="calc-study">
          <select
            id="calc-study"
            className={INPUT_CLASS}
            value={study.id}
            onChange={(event) => {
              setStudyId(event.target.value);
              setOriginChoice(undefined);
            }}
          >
            {STUDIES.map((item) => (
              <option key={item.id} value={item.id}>
                {item.protocol} · {city(item.originOrgIds[0]!)} → {city(item.destOrgId)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("booking.origin")} htmlFor="calc-origin">
          <select
            id="calc-origin"
            className={INPUT_CLASS}
            value={originOrgId}
            disabled={study.originOrgIds.length < 2}
            onChange={(event) => setOriginChoice(event.target.value)}
          >
            {study.originOrgIds.map((id) => (
              <option key={id} value={id}>
                {getOrg(id).name}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t("booking.readyAt")} htmlFor="calc-ready">
          <input
            id="calc-ready"
            type="datetime-local"
            className={INPUT_CLASS}
            value={readyAt}
            onChange={(event) => setReadyAt(event.target.value)}
          />
        </Field>
      </div>

      {options.length === 0 || !draft ? (
        <p className="text-sm text-fg-muted">{t(draft ? "offer.none" : "offer.needReadyAt")}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {options.map(({ offer, economics: result, costPerKg, badges }) => {
            const eta = offer.plan.eta ?? offer.plan.plannedEta;
            const transit = (new Date(eta).getTime() - new Date(offer.pickupAt).getTime()) / 60000;
            return (
              <li key={offer.id} className="rounded-2xl border border-line bg-surface-2">
                <div className="grid gap-x-6 gap-y-4 p-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
                  <div className="min-w-0">
                    <div className="flex min-h-6 flex-wrap items-center gap-1.5">
                      {badges.map((badge) => {
                        const { key, tone, icon: Icon } = COST_BADGE[badge];
                        return (
                          <Pill
                            key={badge}
                            tone={tone}
                            icon={<Icon className="h-3 w-3" aria-hidden />}
                          >
                            {t(key)}
                          </Pill>
                        );
                      })}
                      {offer.badges.map((badge) => (
                        <Pill key={badge} tone="idle">
                          {t(BADGE_KEY[badge])}
                        </Pill>
                      ))}
                      {offer.plan.risk !== "ok" && (
                        <Pill tone={RISK_TONE[offer.plan.risk]}>
                          {t(RISK_KEY[offer.plan.risk])}
                        </Pill>
                      )}
                    </div>
                    <p className="mt-2 text-sm font-semibold leading-snug text-fg">
                      {routeSummary(draft, offer.itinerary, t("route.step.reicing"))}
                    </p>
                    <p className="mt-1 font-mono text-xs text-fg-muted">
                      {offer.itinerary.flights
                        .map((flight) => getService(flight.serviceId).flightNo)
                        .join(" · ")}
                    </p>
                    <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[13px] text-fg">
                      <span>{formatLocal(offer.pickupAt, lang, originTz)}</span>
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden />
                      <span>{formatLocal(eta, lang, destTz)}</span>
                    </p>
                    <p className="mt-1 text-xs text-fg-muted">
                      {t("offer.transit", { duration: formatDuration(transit, lang) })} ·{" "}
                      {t("offer.reserve", {
                        duration: formatDuration(offer.plan.holdMarginMin ?? 0, lang),
                      })}
                    </p>
                  </div>

                  <dl className="grid grid-cols-2 gap-x-5 gap-y-3 sm:grid-cols-4">
                    <Figure
                      label={t("costing.col.cost")}
                      value={formatMoney(result.cost, lang)}
                      hint={t("costing.calc.perKg", { amount: formatMoney(costPerKg, lang) })}
                    />
                    <Figure
                      label={t("costing.calc.price")}
                      value={formatMoney(result.revenue, lang)}
                      strong
                    />
                    <Figure
                      label={t("price.margin")}
                      value={formatMoney(result.margin, lang)}
                      hint={share(result.marginPct)}
                    />
                    <Figure
                      label={t("costing.calc.targetPrice")}
                      value={formatMoney(result.targetPrice, lang)}
                      hint={
                        <span className={result.meetsTarget ? "text-good-text" : "text-warn-text"}>
                          {t(result.meetsTarget ? "costing.above" : "costing.below", {
                            amount: formatMoney(Math.abs(result.gap), lang),
                          })}
                        </span>
                      }
                    />
                  </dl>
                </div>
                <details className="border-t border-line px-4 py-2.5 text-sm">
                  <summary className="cursor-pointer select-none text-xs font-semibold text-accent-text">
                    {t("costing.calc.detail", { count: offer.quote.lines.length })}
                  </summary>
                  <div className="mt-2 max-w-3xl pb-2">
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
              </li>
            );
          })}
        </ul>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="max-w-3xl text-xs text-fg-subtle">
          {t("costing.calc.note", { pct: targetPct })}
        </p>
        <Link
          href="/buchung"
          className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-semibold text-fg transition hover:bg-surface-3"
        >
          <ClipboardPlus className="h-4 w-4" aria-hidden />
          {t("costing.calc.book")}
        </Link>
      </div>
    </div>
  );
}

function Figure({
  label,
  value,
  hint,
  strong = false,
}: {
  label: string;
  value: string;
  hint?: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-fg-subtle">{label}</dt>
      <dd
        className={`mt-0.5 whitespace-nowrap font-mono text-fg ${
          strong ? "text-base font-semibold" : "text-sm"
        }`}
      >
        {value}
      </dd>
      {hint && <dd className="mt-0.5 text-xs text-fg-muted">{hint}</dd>}
    </div>
  );
}
