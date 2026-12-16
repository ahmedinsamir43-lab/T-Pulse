"use client";

import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import {
  REQUEST_STATUS_KEY,
  REQUEST_STATUS_TONE,
  requestLane,
} from "@/components/booking/RequestList";
import { PriceBreakdown } from "@/components/price/PriceBreakdown";
import { Button } from "@/components/ui/Button";
import { Field, INPUT_CLASS } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { getService } from "@/data/flights";
import { orgNode } from "@/data/network";
import { getStudy, STUDIES } from "@/data/studies";
import { draftShipment } from "@/engine/booking";
import { costedOptions, economics } from "@/engine/costing";
import { QUOTE_STEP_MS } from "@/engine/offers";
import {
  customerStats,
  hasAgreement,
  tariffCheck,
  minReleasePrice,
  relationKey,
  suggestedPrice,
} from "@/engine/requests";
import { routeSummary } from "@/engine/routing";
import type { TransportRequest } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import {
  formatDateTime,
  formatDuration,
  formatLocal,
  formatMoney,
  formatNumber,
} from "@/lib/format";
import { useApp, type ReleaseError } from "@/store";
import { useNow } from "@/store/clock";

const RELEASE_ERROR: Record<ReleaseError, TKey> = {
  forbidden: "booking.error.forbidden",
  not_open: "request.error.notOpen",
  offer_unavailable: "request.error.unavailable",
  below_target: "request.error.belowTarget",
  agreement_below_target: "request.error.agreementBelowTarget",
};

/**
 * Posteingang der Leitstelle: offene Anfragen mit Kalkulation und Freigabe, darunter der
 * Verlauf der bearbeiteten Anfragen.
 */
export function RequestInbox({ targetPct }: { targetPct: number }) {
  const { t, lang } = useT();
  const requests = useApp((state) => state.requests);
  const open = requests.filter((item) => item.status === "open");
  const done = requests.filter((item) => item.status !== "open").reverse();

  if (requests.length === 0) {
    return <p className="text-sm text-fg-muted">{t("request.inboxEmpty")}</p>;
  }
  return (
    <div className="flex flex-col gap-4">
      {open.length === 0 && <p className="text-sm text-fg-muted">{t("request.inboxDone")}</p>}
      {open.map((request) => (
        <RequestCalc key={request.id} request={request} targetPct={targetPct} />
      ))}
      {done.length > 0 && (
        <div>
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            {t("request.history")}
          </h3>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {done.map((request) => (
              <li
                key={request.id}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-2.5 text-sm"
              >
                <span className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[13px] font-semibold text-fg">{request.id}</span>
                  <Pill tone={REQUEST_STATUS_TONE[request.status]}>
                    {t(REQUEST_STATUS_KEY[request.status])}
                  </Pill>
                  <span className="text-fg-muted">
                    {requestLane(request)} · {request.requestedBy}
                  </span>
                </span>
                <span className="flex items-center gap-3 font-mono text-[13px] text-fg">
                  {request.offer && formatMoney(request.offer.quote.total, lang)}
                  {request.shipmentId && (
                    <Link
                      href={`/sendungen/${request.shipmentId}`}
                      className="font-semibold text-accent-text hover:underline"
                    >
                      {request.shipmentId}
                    </Link>
                  )}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function RequestCalc({ request, targetPct }: { request: TransportRequest; targetPct: number }) {
  const { t, lang } = useT();
  const release = useApp((state) => state.releaseRequest);
  const reject = useApp((state) => state.rejectRequest);
  const agreements = useApp((state) => state.agreements);
  const shipments = useApp((state) => state.shipments);
  const now = useNow(QUOTE_STEP_MS);
  const [choice, setChoice] = useState<string | undefined>(undefined);
  // null: Feld zeigt den Vorschlag (Tarifpreis, mindestens Zielpreis)
  const [priceDraft, setPriceDraft] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [grant, setGrant] = useState(false);
  const [error, setError] = useState<ReleaseError | null>(null);

  const draft = useMemo(
    () => draftShipment(request.studyId, request.originOrgId, request.readyAt, new Date(now)),
    [request, now],
  );
  // Der Vorlauf für Kurzfrist- und Expresszuschlag zählt ab Eingang der Anfrage, nicht ab
  // Bearbeitung durch die Leitstelle
  const receivedAt = new Date(request.createdAt).getTime();
  const options = useMemo(
    () => costedOptions(draft, receivedAt, targetPct),
    [draft, receivedAt, targetPct],
  );
  const selected = options.find((item) => item.offer.id === choice) ?? options[0];
  // Wie oft der Kunde bisher gebucht hat: Grundlage für Preis und Preisvereinbarung
  const history = useMemo(() => {
    const customer = customerStats(STUDIES, shipments, [], agreements).find(
      (item) => item.sponsorId === getStudy(request.studyId).sponsorId,
    );
    const lane = customer?.relations.find((item) => relationKey(item) === relationKey(request));
    return { total: customer?.bookings ?? 0, lane: lane?.bookings ?? 0 };
  }, [shipments, agreements, request]);
  const study = getStudy(request.studyId);
  const originTz = orgNode(request.originOrgId)?.tz;
  const destTz = orgNode(study.destOrgId)?.tz;
  const agreed = hasAgreement(agreements, request);
  // Eine Preisvereinbarung gibt es nur, wenn der Tarif der Relation das Ziel erreicht
  const grantable = useMemo(
    () => tariffCheck(request, now, targetPct).state === "ok",
    [request, now, targetPct],
  );

  const quote = selected?.offer.quote;
  const floor = quote ? minReleasePrice(quote, targetPct) : 0;
  const suggestion = quote ? suggestedPrice(quote, targetPct) : 0;
  const price = priceDraft === null ? suggestion : Number(priceDraft.replace(",", "."));
  const priceValid = Number.isFinite(price) && price >= floor - 0.005;
  const result = quote
    ? economics(Number.isFinite(price) ? price : 0, quote.cost ?? 0, targetPct)
    : null;
  const noteValid = note.trim().length >= 10;

  return (
    <article className="rounded-2xl border border-line bg-surface-2">
      <header className="flex flex-wrap items-start justify-between gap-x-6 gap-y-2 border-b border-line p-4">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold text-fg">{request.id}</span>
            <Pill tone={REQUEST_STATUS_TONE[request.status]}>
              {t(REQUEST_STATUS_KEY[request.status])}
            </Pill>
            {agreed && <Pill tone="good">{t("agreement.active")}</Pill>}
          </p>
          <p className="mt-1 text-sm font-semibold text-fg">{requestLane(request)}</p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {t("request.from", {
              by: request.requestedBy,
              created: formatDateTime(request.createdAt, lang),
            })}
          </p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {t("customer.history", { total: history.total, lane: history.lane })}
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm">
          <dt className="text-xs text-fg-subtle">{t("booking.readyAt")}</dt>
          <dd className="font-mono text-[13px] text-fg">
            {formatLocal(request.readyAt, lang, originTz)}
          </dd>
          <dt className="text-xs text-fg-subtle">{t("booking.kits")}</dt>
          <dd className="font-mono text-[13px] text-fg">{request.kitNumbers.join(", ")}</dd>
          {request.subject && (
            <>
              <dt className="text-xs text-fg-subtle">{t("booking.subject")}</dt>
              <dd className="font-mono text-[13px] text-fg">{request.subject.pseudonym}</dd>
            </>
          )}
        </dl>
      </header>

      {options.length === 0 || !selected || !quote || !result ? (
        <p className="p-4 text-sm text-bad-text">{t("request.noChain")}</p>
      ) : (
        <div className="p-4">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
            {t("request.chooseChain")}
          </h3>
          <div
            role="radiogroup"
            aria-label={t("request.chooseChain")}
            className="mt-2 flex flex-col gap-2"
          >
            {options.map(({ offer, economics: own }) => {
              const active = offer.id === selected.offer.id;
              const eta = offer.plan.eta ?? offer.plan.plannedEta;
              return (
                <button
                  key={offer.id}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setChoice(offer.id);
                    setPriceDraft(null);
                    setError(null);
                  }}
                  className={`grid gap-x-6 gap-y-2 rounded-xl border p-3 text-left lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)_auto] lg:items-center ${
                    active ? "border-accent bg-accent-soft" : "border-line bg-surface"
                  }`}
                >
                  <span className="block min-w-0">
                    <span className="block text-sm font-semibold leading-snug text-fg">
                      {routeSummary(draft, offer.itinerary, t("route.step.reicing"))}
                    </span>
                    <span className="mt-0.5 block font-mono text-xs text-fg-muted">
                      {offer.itinerary.flights
                        .map((flight) => getService(flight.serviceId).flightNo)
                        .join(" · ")}
                    </span>
                  </span>
                  <span className="block text-xs text-fg-muted">
                    <span className="flex flex-wrap items-center gap-x-2 font-mono text-[13px] text-fg">
                      {formatLocal(offer.pickupAt, lang, originTz)}
                      <ArrowRight className="h-3.5 w-3.5 shrink-0 text-fg-subtle" aria-hidden />
                      {formatLocal(eta, lang, destTz)}
                    </span>
                    {t("offer.reserve", {
                      duration: formatDuration(offer.plan.holdMarginMin ?? 0, lang),
                    })}
                  </span>
                  <span className="block font-mono text-[13px] lg:text-right">
                    <span className="block text-fg">{formatMoney(own.revenue, lang)}</span>
                    <span className="block text-xs text-fg-muted">
                      {t("offer.own", {
                        cost: formatMoney(own.cost, lang),
                        pct: formatNumber(own.marginPct, lang, 1),
                      })}
                    </span>
                  </span>
                </button>
              );
            })}
          </div>

          <div className="mt-5 grid gap-x-8 gap-y-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
            <div>
              <h3 className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
                {t("request.calc")}
              </h3>
              <dl className="mt-2 flex flex-col gap-1.5 text-sm">
                <Row
                  label={t("request.lead")}
                  value={formatDuration(
                    Math.max(
                      0,
                      Math.round(
                        (new Date(selected.offer.pickupAt).getTime() - receivedAt) / 60_000,
                      ),
                    ),
                    lang,
                  )}
                />
                <Row label={t("price.cost")} value={formatMoney(result.cost, lang)} />
                <Row label={t("request.tariffPrice")} value={formatMoney(quote.total, lang)} />
                <Row
                  label={t("costing.targetPrice", { pct: targetPct })}
                  value={formatMoney(floor, lang)}
                />
                <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
                  <dt>
                    <label htmlFor={`price-${request.id}`} className="font-semibold text-fg">
                      {t("request.offerPrice")}
                    </label>
                  </dt>
                  <dd className="relative w-40">
                    <input
                      id={`price-${request.id}`}
                      type="text"
                      inputMode="decimal"
                      value={priceDraft ?? suggestion.toFixed(2)}
                      aria-invalid={!priceValid}
                      onChange={(event) => {
                        setPriceDraft(event.target.value);
                        setError(null);
                      }}
                      className={`${INPUT_CLASS} pr-8 text-right font-mono`}
                    />
                    <span
                      aria-hidden
                      className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-fg-subtle"
                    >
                      €
                    </span>
                  </dd>
                </div>
                <Row
                  label={t("price.margin")}
                  value={`${formatMoney(result.margin, lang)} · ${t("costing.kpi.marginHint", {
                    pct: formatNumber(result.marginPct, lang, 1),
                    target: targetPct,
                  })}`}
                />
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-fg-muted">{t("costing.check")}</dt>
                  <dd>
                    <Pill tone={priceValid ? "good" : "bad"}>
                      {t(priceValid ? "costing.above" : "costing.below", {
                        amount: formatMoney(Math.abs(result.gap), lang),
                      })}
                    </Pill>
                  </dd>
                </div>
              </dl>
              {!priceValid && (
                <p className="mt-2 text-xs text-bad-text" role="alert">
                  {t("request.error.belowTarget")}
                </p>
              )}
              <details className="mt-3 text-sm">
                <summary className="cursor-pointer select-none text-xs font-semibold text-accent-text">
                  {t("costing.calc.detail", { count: quote.lines.length })}
                </summary>
                <div className="mt-2 pb-1">
                  <PriceBreakdown
                    lines={quote.lines}
                    caption={t("offer.breakdownCaption", { id: selected.offer.id })}
                  />
                </div>
              </details>
            </div>

            <div className="flex flex-col gap-4">
              <Field
                label={t("request.noteLabel")}
                htmlFor={`note-${request.id}`}
                hint={t("request.noteHint")}
              >
                <textarea
                  id={`note-${request.id}`}
                  rows={3}
                  value={note}
                  onChange={(event) => {
                    setNote(event.target.value);
                    setError(null);
                  }}
                  className="w-full rounded-xl border border-line-strong bg-surface p-3 text-sm text-fg"
                />
              </Field>
              {!agreed && (
                <label className="flex items-start gap-2.5 text-sm text-fg">
                  <input
                    type="checkbox"
                    checked={grant && grantable}
                    disabled={!grantable}
                    onChange={(event) => setGrant(event.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-[var(--accent)]"
                  />
                  <span>
                    {t("request.grant")}
                    <span
                      className={`block text-xs ${grantable ? "text-fg-subtle" : "text-warn-text"}`}
                    >
                      {grantable
                        ? t("request.grantHint")
                        : t("request.grantBlocked", { target: targetPct })}
                    </span>
                  </span>
                </label>
              )}
              <div className="flex flex-wrap gap-3">
                <Button
                  variant="primary"
                  icon={<Check className="h-4 w-4" aria-hidden />}
                  disabled={!priceValid}
                  onClick={() => {
                    const outcome = release(
                      request.id,
                      selected.offer.id,
                      price,
                      note,
                      grant && grantable,
                    );
                    setError(outcome.ok ? null : outcome.error);
                  }}
                >
                  {t("request.release", { price: formatMoney(priceValid ? price : floor, lang) })}
                </Button>
                <Button
                  variant="danger"
                  icon={<X className="h-4 w-4" aria-hidden />}
                  disabled={!noteValid}
                  onClick={() => reject(request.id, note)}
                >
                  {t("request.reject")}
                </Button>
              </div>
              {error && (
                <p className="text-sm text-bad-text" role="alert">
                  {t(RELEASE_ERROR[error])}
                </p>
              )}
            </div>
          </div>
        </div>
      )}
    </article>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <dt className="text-fg-muted">{label}</dt>
      <dd className="whitespace-nowrap font-mono text-[13px] text-fg">{value}</dd>
    </div>
  );
}
