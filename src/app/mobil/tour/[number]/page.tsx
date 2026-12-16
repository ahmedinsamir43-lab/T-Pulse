"use client";

import { ArrowLeft, Check, MapPin, PackageX, Radio, SearchX, Thermometer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ReactNode } from "react";

import { MILESTONE_ICON, MILESTONE_LABEL } from "@/components/live/MilestoneBar";
import { TrackClock } from "@/components/mobile/TrackClock";
import { TrackMap } from "@/components/mobile/TrackMap";
import {
  markerTone,
  positionText,
  progressOf,
  remainingText,
  TEMPERATURE_KEY,
  TEMPERATURE_TONE,
} from "@/components/mobile/trackText";
import { type TrackingSource, useTracking } from "@/components/mobile/useTracking";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { normalizeBookingNumber, type TrackingView } from "@/engine/tracking";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import {
  formatDateTime,
  formatDuration,
  formatLocal,
  formatNumber,
  formatTempRange,
} from "@/lib/format";
import { STATUS_KEY, STATUS_TONE } from "@/lib/labels";

const SOURCE_KEY: Record<TrackingSource, TKey> = {
  live: "track.source.live",
  stale: "track.source.stale",
  device: "track.source.device",
};

function BackLink() {
  const { t } = useT();
  return (
    <Link
      href="/mobil"
      className="inline-flex h-10 items-center gap-1.5 self-start text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {t("track.other")}
    </Link>
  );
}

function Message({ icon, title, text }: { icon: ReactNode; title: string; text?: string }) {
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-5 shadow-card">
      {icon}
      <div>
        <p className="text-sm font-semibold text-fg">{title}</p>
        {text && <p className="mt-1 text-sm text-fg-muted">{text}</p>}
      </div>
    </div>
  );
}

function Tour({ view, source }: { view: TrackingView; source: TrackingSource }) {
  const { t, lang } = useT();
  const cancelled = view.status === "cancelled";
  const delivered = view.position.phase === "delivered";
  const where = positionText(view, t, lang);
  const remaining = remainingText(view, t, lang);
  const progress = progressOf(view);
  const zone = view.destination.timeZone;
  const arrival = view.deliveredAt ?? view.eta;
  const { temperature } = view;

  return (
    <>
      <section className="rounded-2xl border border-line bg-surface p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="font-mono text-lg font-semibold tracking-tight">{view.bookingNumber}</h1>
          <Pill tone={STATUS_TONE[view.status]}>{t(STATUS_KEY[view.status])}</Pill>
        </div>

        {cancelled ? (
          <p className="mt-4 flex items-start gap-2 text-sm text-fg-muted">
            <PackageX className="mt-0.5 h-4 w-4 shrink-0 text-bad-text" aria-hidden />
            {t("track.cancelled")}
          </p>
        ) : (
          <>
            <p className="mt-4 flex items-start gap-2 text-xl font-semibold leading-snug text-fg">
              <MapPin className="mt-1 h-5 w-5 shrink-0 text-accent-text" aria-hidden />
              <span>{where}</span>
            </p>
            {remaining && <p className="ml-7 mt-0.5 text-sm text-fg-muted">{remaining}</p>}
            {view.status === "unconfirmed" && (
              <p className="mt-3 rounded-xl border border-warn/50 bg-warn-soft px-3 py-2 text-sm text-fg">
                {t("confirm.bannerCustomer")}
              </p>
            )}

            <div className="mt-5">
              <div
                role="progressbar"
                aria-label={t("track.progress")}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.round(progress * 100)}
                className="h-2 overflow-hidden rounded-full bg-surface-3"
              >
                <div
                  className={`h-full rounded-full ${delivered ? "bg-good" : "bg-accent"}`}
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
              <div className="mt-2 flex justify-between gap-4 text-xs text-fg-muted">
                <span>
                  <span className="block font-semibold text-fg">{view.origin.city}</span>
                  {view.origin.country}
                </span>
                <span className="text-right">
                  <span className="block font-semibold text-fg">{view.destination.city}</span>
                  {view.destination.country}
                </span>
              </div>
            </div>

            <dl className="mt-5 grid gap-4 border-t border-line pt-4">
              <div>
                <dt className="text-xs text-fg-muted">
                  {t(delivered ? "track.deliveredAt" : arrival ? "track.eta" : "track.etaOpen")}
                </dt>
                {arrival ? (
                  <dd className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="text-lg font-semibold text-fg">
                      {formatLocal(arrival, lang, zone)}
                    </span>
                    {view.delayMin !== null && view.delayMin > 0 ? (
                      <Pill tone="warn">
                        {t("track.late", { duration: formatDuration(view.delayMin, lang) })}
                      </Pill>
                    ) : (
                      <Pill tone="good">{t("track.onTime")}</Pill>
                    )}
                  </dd>
                ) : (
                  <dd className="mt-0.5 text-sm text-bad-text">{t("track.etaOpenHint")}</dd>
                )}
                {(view.delayMin ?? 0) > 0 || !arrival ? (
                  <dd className="mt-1 text-xs text-fg-muted">
                    {t("track.promised", { time: formatLocal(view.plannedEta, lang, zone) })}
                  </dd>
                ) : null}
              </div>
              {view.position.phase === "before_pickup" && (
                <div>
                  <dt className="text-xs text-fg-muted">{t("track.pickup")}</dt>
                  <dd className="mt-0.5 text-sm font-medium text-fg">
                    {formatLocal(view.pickupAt, lang, view.origin.timeZone)}
                  </dd>
                </div>
              )}
            </dl>
          </>
        )}
      </section>

      {!cancelled && (
        <>
          <Card
            title={
              <span className="flex items-center gap-2">
                <Thermometer className="h-4 w-4 text-accent-text" aria-hidden />
                {t("track.temp.title")}
              </span>
            }
            actions={
              <Pill tone={TEMPERATURE_TONE[temperature.state]}>
                {t(TEMPERATURE_KEY[temperature.state])}
              </Pill>
            }
          >
            <dl className="grid grid-cols-2 gap-4">
              <div>
                <dt className="text-xs text-fg-muted">{t("track.temp.last")}</dt>
                <dd className="mt-0.5 text-2xl font-semibold text-fg">
                  {temperature.lastC === null
                    ? "–"
                    : `${formatNumber(temperature.lastC, lang, 1).replace("-", "−")} °C`}
                </dd>
                {temperature.lastAt && (
                  <dd className="text-xs text-fg-muted">
                    {t("track.temp.measuredAt", {
                      time: formatLocal(temperature.lastAt, lang),
                    })}
                  </dd>
                )}
              </div>
              <div>
                <dt className="text-xs text-fg-muted">{t("track.temp.range")}</dt>
                <dd className="mt-1 text-lg font-semibold text-fg">
                  {formatTempRange(temperature.minC, temperature.maxC)}
                </dd>
              </div>
            </dl>
            {temperature.state === "excursion" && (
              <p role="alert" className="mt-4 rounded-xl bg-bad-soft px-3 py-2 text-sm text-fg">
                {t("track.temp.excursionHint")}
              </p>
            )}
            {temperature.state === "warning" && (
              <p className="mt-4 rounded-xl bg-warn-soft px-3 py-2 text-sm text-fg">
                {t("track.temp.warningHint")}
              </p>
            )}
            {temperature.offline ? (
              <p className="mt-4 text-xs text-fg-muted">{t("track.temp.offline")}</p>
            ) : (
              temperature.flightMode && (
                <p className="mt-4 text-xs text-fg-muted">{t("track.temp.flightMode")}</p>
              )
            )}
          </Card>

          <Card title={t("track.map")} padded={false}>
            <TrackMap
              steps={view.steps}
              originLabel={view.origin.city}
              destinationLabel={view.destination.city}
              position={view.position}
              tone={markerTone(view)}
              label={where}
              className="h-72 w-full rounded-b-2xl"
            />
          </Card>

          <Card title={t("track.milestones")}>
            <ol className="flex flex-col">
              {view.milestones.map((item, index) => {
                const Icon = item.state === "done" ? Check : MILESTONE_ICON[item.kind];
                const last = index === view.milestones.length - 1;
                const circle =
                  item.state === "done"
                    ? "border-good bg-good text-on-accent"
                    : item.state === "next"
                      ? "border-accent bg-surface text-accent-text"
                      : item.state === "open"
                        ? "border-dashed border-bad bg-surface text-bad-text"
                        : "border-line-strong bg-surface text-fg-subtle";
                const named =
                  item.place &&
                  item.kind !== "booked" &&
                  item.kind !== "pickup" &&
                  item.kind !== "delivered";
                return (
                  <li
                    key={`${item.kind}:${index}`}
                    aria-current={item.state === "next" ? "step" : undefined}
                    className="relative flex gap-3 pb-5 last:pb-0"
                  >
                    {!last && (
                      <span
                        aria-hidden
                        className={`absolute left-4 top-8 h-[calc(100%-2rem)] w-0.5 -translate-x-1/2 ${
                          item.state === "done" ? "bg-good" : "bg-line-strong"
                        }`}
                      />
                    )}
                    <span
                      className={`relative flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 ${circle}`}
                    >
                      <Icon className="h-4 w-4" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1 pt-0.5">
                      <p
                        className={`text-sm font-semibold ${
                          item.state === "pending" || item.state === "open"
                            ? "text-fg-muted"
                            : "text-fg"
                        }`}
                      >
                        {t(MILESTONE_LABEL[item.kind])}
                        {named ? ` ${item.place}` : ""}
                        {item.kind === "departure" && item.flightNo ? ` · ${item.flightNo}` : ""}
                      </p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-2 text-xs">
                        <span className="font-mono text-fg-muted">
                          {item.at
                            ? formatLocal(item.at, lang, item.timeZone)
                            : t("milestone.open")}
                        </span>
                        {item.state === "open" ? (
                          <span className="text-bad-text">{t("milestone.noConnection")}</span>
                        ) : item.delayMin > 0 ? (
                          <span className="text-warn-text">
                            +{formatDuration(item.delayMin, lang)}
                          </span>
                        ) : item.state === "done" ? (
                          <span className="text-good-text">{t("milestone.done")}</span>
                        ) : item.state === "next" ? (
                          <span className="text-accent-text">{t("milestone.next")}</span>
                        ) : (
                          <span className="text-fg-subtle">{t("milestone.planned")}</span>
                        )}
                      </p>
                    </div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </>
      )}

      <p
        role="status"
        className="flex flex-wrap items-center gap-x-2 gap-y-1 px-1 text-xs text-fg-muted"
      >
        <span
          className={`inline-flex items-center gap-1.5 font-medium ${
            source === "live" ? "text-good-text" : "text-fg-muted"
          }`}
        >
          <Radio
            className={`h-3.5 w-3.5 ${source === "live" ? "animate-pulse" : ""}`}
            aria-hidden
          />
          {t(SOURCE_KEY[source])}
        </span>
        <span aria-hidden>·</span>
        <span>{t("track.asOf", { time: formatDateTime(view.asOf, lang) })}</span>
      </p>
      {source === "device" && <TrackClock />}
    </>
  );
}

/** Tracking-Ansicht einer Tour, abgerufen über die Buchungsnummer. */
export default function TrackPage() {
  const { number } = useParams<{ number: string }>();
  const { t } = useT();
  const raw = decodeURIComponent(number);
  const bookingNumber = normalizeBookingNumber(raw);
  const state = useTracking(bookingNumber ?? "");

  return (
    <div className="flex flex-col gap-4">
      <BackLink />
      {!bookingNumber ? (
        <Message
          icon={<SearchX className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />}
          title={t("track.invalid")}
        />
      ) : state.status === "loading" ? (
        <div
          className="h-64 animate-pulse rounded-2xl border border-line bg-surface"
          aria-busy
          aria-label={t("track.loading")}
        />
      ) : state.status === "not_found" ? (
        <Message
          icon={<SearchX className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />}
          title={t("track.notFoundTitle", { number: bookingNumber })}
          text={t("track.notFoundText")}
        />
      ) : (
        <Tour view={state.view} source={state.source} />
      )}
    </div>
  );
}
