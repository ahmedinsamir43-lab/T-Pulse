"use client";

import { FileText, ShieldAlert, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { dispositionOptions, type GdpReport } from "@/engine/report";
import type { DispositionDecision, Role, Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatDuration, formatNumber } from "@/lib/format";
import {
  ASSESSMENT_KEY,
  ASSESSMENT_TONE,
  DECISION_KEY,
  DECISION_TONE,
  RECOMMENDATION_KEY,
} from "@/lib/reportText";
import { useApp } from "@/store";

/**
 * Ergebnis der Sendung nach der Zustellung: Bewertung aus dem GDP-Bericht, Empfehlung und
 * die Entscheidung über Freigabe oder Quarantäne. Wer entscheiden darf, regelt die Rolle.
 */
export function DispositionCard({
  shipment,
  report,
  role,
}: {
  shipment: Shipment;
  report: GdpReport;
  role: Role;
}) {
  const { t, lang } = useT();
  const decide = useApp((state) => state.decideDisposition);
  const options = dispositionOptions(role, shipment.status);
  const [choice, setChoice] = useState<DispositionDecision | null>(null);
  const [reason, setReason] = useState("");
  const stats = report.temperature;
  const temp = (value: number) => `${formatNumber(value, lang, 1).replace("-", "−")} °C`;
  const against = choice === "released" && report.recommendation !== "release";

  return (
    <Card
      title={t("disposition.title")}
      subtitle={t("disposition.subtitle")}
      actions={
        <Link
          href={`/sendungen/${shipment.id}/bericht`}
          className="inline-flex h-9 items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-3 text-sm font-semibold text-fg transition hover:border-accent"
        >
          <FileText className="h-4 w-4 text-accent-text" aria-hidden />
          {t("report.open")}
        </Link>
      }
    >
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={ASSESSMENT_TONE[report.assessment]}>
              {t(ASSESSMENT_KEY[report.assessment])}
            </Pill>
            <span className="text-sm text-fg-muted">
              {t("report.recommendation")}:{" "}
              <span className="font-semibold text-fg">
                {t(RECOMMENDATION_KEY[report.recommendation])}
              </span>
            </span>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-xs text-fg-subtle">{t("report.stat.min")}</dt>
              <dd className="font-mono text-fg">{stats ? temp(stats.minC) : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t("report.stat.max")}</dt>
              <dd className="font-mono text-fg">{stats ? temp(stats.maxC) : "–"}</dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t("report.section.excursions")}</dt>
              <dd className={`font-mono ${report.excursions.length ? "text-bad-text" : "text-fg"}`}>
                {report.excursions.length === 0
                  ? t("disposition.none")
                  : `${report.excursions.length} · ${formatDuration(report.excursionTotalMin, lang)}`}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-fg-subtle">{t("disposition.openAlerts")}</dt>
              <dd className={`font-mono ${report.unacknowledged ? "text-warn-text" : "text-fg"}`}>
                {report.unacknowledged === 0 ? t("disposition.none") : report.unacknowledged}
              </dd>
            </div>
          </dl>

          {report.dispositions.length > 0 && (
            <ul className="mt-5 flex flex-col gap-2">
              {report.dispositions.map((item) => (
                <li
                  key={item.at + item.decision}
                  className="rounded-xl border border-line bg-surface-2 p-3 text-sm"
                >
                  <span className="flex flex-wrap items-center gap-2">
                    <Pill tone={DECISION_TONE[item.decision]}>
                      {t(DECISION_KEY[item.decision])}
                    </Pill>
                    <span className="text-xs text-fg-muted">
                      {item.by} · {formatDateTime(item.at, lang)}
                    </span>
                  </span>
                  <span className="mt-1.5 block text-fg-muted">{item.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div>
          {options.length === 0 ? (
            <p className="rounded-xl border border-line bg-surface-2 p-3 text-sm text-fg-muted">
              {t(
                shipment.status === "released"
                  ? "disposition.final"
                  : role === "site"
                    ? "disposition.readOnlySite"
                    : "disposition.readOnlyControl",
              )}
            </p>
          ) : (
            <>
              <div
                role="radiogroup"
                aria-label={t("disposition.choose")}
                className="flex flex-wrap gap-2"
              >
                {options.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={choice === option}
                    onClick={() => setChoice(option)}
                    className={`inline-flex h-10 items-center gap-2 rounded-xl border px-3 text-sm font-semibold transition ${
                      choice === option
                        ? option === "released"
                          ? "border-good bg-good-soft text-good-text"
                          : "border-bad bg-bad-soft text-bad-text"
                        : "border-line-strong bg-surface-2 text-fg hover:border-accent"
                    }`}
                  >
                    {option === "released" ? (
                      <ShieldCheck className="h-4 w-4" aria-hidden />
                    ) : (
                      <ShieldAlert className="h-4 w-4" aria-hidden />
                    )}
                    {t(option === "released" ? "disposition.release" : "disposition.quarantine")}
                  </button>
                ))}
              </div>
              {role === "control" && (
                <p className="mt-2 text-xs text-fg-subtle">{t("disposition.controlHint")}</p>
              )}
              {choice && (
                <div className="mt-4">
                  {against && (
                    <p
                      role="alert"
                      className="mb-3 rounded-xl border border-warn/50 bg-warn-soft p-3 text-sm text-fg"
                    >
                      {t("disposition.against")}
                    </p>
                  )}
                  <Field label={t("disposition.reason")} htmlFor="disposition-reason">
                    <textarea
                      id="disposition-reason"
                      rows={3}
                      value={reason}
                      onChange={(event) => setReason(event.target.value)}
                      className="w-full rounded-xl border border-line-strong bg-surface-2 p-3 text-sm text-fg"
                    />
                  </Field>
                  <div className="mt-3 flex gap-3">
                    <Button
                      variant={choice === "released" ? "primary" : "danger"}
                      disabled={reason.trim().length < 10}
                      onClick={() => {
                        if (decide(shipment.id, choice, reason)) {
                          setChoice(null);
                          setReason("");
                        }
                      }}
                    >
                      {t("disposition.confirm")}
                    </Button>
                    <Button variant="ghost" onClick={() => setChoice(null)}>
                      {t("proposal.abort")}
                    </Button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </Card>
  );
}
