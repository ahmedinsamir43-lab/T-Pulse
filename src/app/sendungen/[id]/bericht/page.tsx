"use client";

import { ArrowLeft, Lock, Printer } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, type ReactNode } from "react";

import { ReportChart } from "@/components/report/ReportChart";
import { stepIdLabel, stepTitle } from "@/components/route/describe";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Pill } from "@/components/ui/Pill";
import { findDevice, getLoggerType, getPackaging } from "@/data/equipment";
import { getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { verifyChain } from "@/engine/audit";
import { buildGdpReport } from "@/engine/report";
import { planOf, routeSummary } from "@/engine/routing";
import { telemetryAt } from "@/engine/telemetry";
import { useT } from "@/i18n/useT";
import { ALERT_KEY, alertText, SEVERITY_KEY } from "@/lib/alertText";
import {
  formatAuditTime,
  formatDateTime,
  formatDuration,
  formatLocal,
  formatNumber,
  formatTempRange,
} from "@/lib/format";
import { DISRUPTION_KEY, STATUS_KEY } from "@/lib/labels";
import {
  ASSESSMENT_KEY,
  ASSESSMENT_TONE,
  DECISION_KEY,
  DECISION_TONE,
  RECOMMENDATION_KEY,
} from "@/lib/reportText";
import { useApp } from "@/store";
import { useNow } from "@/store/clock";
import { useVisibleShipments } from "@/store/selectors";

const TONE_BOX = {
  idle: "border-line-strong bg-surface-2",
  good: "border-good bg-good-soft",
  warn: "border-warn bg-warn-soft",
  bad: "border-bad bg-bad-soft",
  cold: "border-line-strong bg-surface-2",
  accent: "border-line-strong bg-surface-2",
  violet: "border-line-strong bg-surface-2",
} as const;

function Section({
  number,
  title,
  children,
}: {
  number: number;
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="mt-6">
      <h2 className="border-b border-line-strong pb-1 text-[13px] font-semibold uppercase tracking-wide text-fg">
        {number} · {title}
      </h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

function Item({ label, value, mono }: { label: string; value: ReactNode; mono?: boolean }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-fg-subtle">{label}</dt>
      <dd className={`break-words text-[13px] text-fg ${mono ? "font-mono text-xs" : ""}`}>
        {value}
      </dd>
    </div>
  );
}

const TH =
  "border-b border-line-strong px-2 py-1.5 text-left text-[11px] font-medium text-fg-subtle";
const TD = "border-b border-line px-2 py-1.5 align-top text-xs text-fg";

export default function ReportPage() {
  const { id } = useParams<{ id: string }>();
  const { t, l, lang } = useT();
  const now = useNow();
  const session = useApp((state) => state.session);
  const audit = useApp((state) => state.audit);
  const logExport = useApp((state) => state.logReportExport);
  const shipment = useVisibleShipments().find((item) => item.id === id);
  const plan = useMemo(() => (shipment ? planOf(shipment) : undefined), [shipment]);
  const readings = useMemo(
    () => (shipment && plan ? telemetryAt(shipment, plan, now).readings : []),
    [shipment, plan, now],
  );
  const report = useMemo(
    () => (shipment && plan ? buildGdpReport(shipment, plan, readings) : undefined),
    [shipment, plan, readings],
  );
  const chain = useMemo(() => verifyChain(audit), [audit]);

  const back = (
    <Link
      href={`/sendungen/${id}`}
      className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {t("report.back")}
    </Link>
  );

  if (!shipment || !plan || !report) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Card>
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />
            <p className="text-sm text-fg-muted">
              {t(shipment ? "report.noPlan" : "detail.notVisible", { id })}
            </p>
          </div>
        </Card>
      </div>
    );
  }

  const study = getStudy(shipment.studyId);
  const origin = getOrg(shipment.originOrgId);
  const destination = getOrg(shipment.destOrgId);
  const originTz = orgNode(shipment.originOrgId)?.tz;
  const destTz = orgNode(shipment.destOrgId)?.tz;
  const packaging = getPackaging(shipment.packagingId);
  const loggerType = getLoggerType(shipment.loggerTypeId);
  const device = findDevice(shipment.loggerDeviceId);
  const reference =
    shipment.references.iwrsOrderId ??
    shipment.references.sapDeliveryNo ??
    shipment.references.bookingRef;
  const stats = report.temperature;
  const decision = report.dispositions[report.dispositions.length - 1];
  const lastEntry = [...audit]
    .reverse()
    .find((entry) => entry.entityType === "shipment" && entry.entityId === shipment.id);
  const temp = (value: number) => `${formatNumber(value, lang, 1).replace("-", "−")} °C`;
  const when = (iso: string | null, tz?: string) => (iso ? formatDateTime(iso, lang, tz) : "–");
  const tone = ASSESSMENT_TONE[report.assessment];
  const dash = "–";

  return (
    <div className="flex flex-col gap-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3">
        {back}
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-xs text-fg-subtle">{t("report.printHint")}</p>
          <Button
            variant="primary"
            icon={<Printer className="h-4 w-4" aria-hidden />}
            onClick={() => {
              logExport(shipment.id);
              // Erst nach dem Neuzeichnen drucken, damit der Bericht den Vermerk schon kennt
              window.setTimeout(() => window.print(), 50);
            }}
          >
            {t("report.print")}
          </Button>
        </div>
      </div>

      {/* Das Blatt ist unabhängig vom gewählten Farbschema hell, wie der Ausdruck */}
      <article
        data-theme="light"
        className="report-paper mx-auto w-full max-w-[210mm] rounded-xl border border-line bg-surface p-6 text-fg shadow-card sm:p-10"
      >
        <header className="flex flex-wrap items-start justify-between gap-4 border-b-2 border-fg pb-4">
          <div className="min-w-0">
            <p className="text-lg font-semibold tracking-tight">T°Pulse</p>
            <p className="text-[11px] text-fg-muted">
              TSafe Logistics GmbH · Am Kronberger Hang 3 · 65824 Schwalbach am Taunus
            </p>
            <h1 className="mt-4 text-xl font-semibold leading-tight tracking-tight">
              GDP Temperature Excursion &amp; Delivery Report
            </h1>
            <p className="mt-0.5 text-sm text-fg-muted">{t("report.subtitle")}</p>
          </div>
          <dl className="grid gap-1.5 sm:shrink-0 sm:text-right">
            <div>
              <dt className="text-[11px] text-fg-subtle">{t("report.number")}</dt>
              <dd className="font-mono text-sm font-semibold">
                GDP-{shipment.id}-{report.checksum.slice(0, 6).toUpperCase()}
              </dd>
            </div>
            <div>
              <dd>
                <Pill tone={report.kind === "final" ? "accent" : "warn"}>
                  {t(report.kind === "final" ? "report.kind.final" : "report.kind.interim")}
                </Pill>
              </dd>
            </div>
            <div>
              <dt className="text-[11px] text-fg-subtle">{t("report.generatedAt")}</dt>
              <dd className="font-mono text-xs">{formatAuditTime(new Date(now).toISOString())}</dd>
            </div>
          </dl>
        </header>

        <section className={`report-keep mt-5 rounded-lg border-l-4 p-4 ${TONE_BOX[tone]}`}>
          <p className="text-[11px] font-semibold uppercase tracking-wide text-fg-muted">
            {t("report.result")}
          </p>
          <p className="mt-1 text-base font-semibold text-fg">
            {t(ASSESSMENT_KEY[report.assessment])}
          </p>
          <p className="mt-1 text-[13px] text-fg-muted">
            {t(`report.assessmentText.${report.assessment}`, {
              count: report.excursions.length,
              duration: formatDuration(report.excursionTotalMin, lang),
              alerts: report.alerts.length,
            })}
          </p>
          <dl className="mt-3 grid gap-3 sm:grid-cols-2">
            <Item
              label={t("report.recommendation")}
              value={t(RECOMMENDATION_KEY[report.recommendation])}
            />
            <Item
              label={t("report.decision")}
              value={
                decision ? (
                  <span className="flex flex-wrap items-center gap-2">
                    <Pill tone={DECISION_TONE[decision.decision]}>
                      {t(DECISION_KEY[decision.decision])}
                    </Pill>
                    <span>
                      {decision.by} · {when(decision.at)}
                    </span>
                  </span>
                ) : (
                  t(report.kind === "final" ? "report.decisionOpen" : "report.decisionInterim")
                )
              }
            />
          </dl>
        </section>

        <Section number={1} title={t("report.section.shipment")}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
            <Item label={t("report.shipmentId")} value={shipment.id} mono />
            <Item label={t("field.status")} value={t(STATUS_KEY[shipment.status])} />
            <Item label={t("report.reference")} value={reference ?? dash} mono />
            <Item label={t("field.study")} value={`${study.protocol} · ${l(study.title)}`} />
            <Item label={t("field.sponsor")} value={getOrg(study.sponsorId).name} />
            <Item label={t("field.material")} value={l(study.materialLabel)} />
            <Item
              label={t("field.pickup")}
              value={`${origin.name}, ${orgNode(shipment.originOrgId)?.city ?? ""}`}
            />
            <Item
              label={t("field.delivery")}
              value={`${destination.name}, ${orgNode(shipment.destOrgId)?.city ?? ""}`}
            />
            <Item label={t("field.kits")} value={shipment.kitNumbers.join(", ") || dash} mono />
            <Item
              label={t("report.subject")}
              value={shipment.subject?.pseudonym ?? t("report.subjectNone")}
              mono
            />
            <Item label={t("field.packaging")} value={l(packaging.name)} />
            <Item
              label={t("field.tempRange")}
              value={formatTempRange(shipment.minC, shipment.maxC)}
            />
            <Item label={t("field.loggerType")} value={loggerType.model} />
            <Item label={t("field.loggerId")} value={shipment.loggerDeviceId} mono />
            <Item
              label={t("report.calibration")}
              value={
                device
                  ? new Date(device.calibrationValidUntil).toLocaleDateString(
                      lang === "de" ? "de-DE" : "en-GB",
                    )
                  : dash
              }
            />
          </dl>
        </Section>

        <Section number={2} title={t("report.section.transport")}>
          <p className="text-[13px] text-fg">
            {routeSummary(shipment, plan.itinerary, t("route.step.reicing"))}
            <span className="text-fg-muted">
              {" "}
              · {t("route.version", { version: report.planVersion })}
            </span>
          </p>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-3">
            <Item
              label={t("report.pickupPlanned")}
              value={when(report.timing.pickupPlanned, originTz)}
            />
            <Item
              label={t("report.pickupActual")}
              value={when(report.timing.pickupActual, originTz)}
            />
            <Item
              label={t("report.transit")}
              value={
                report.timing.transitMin === null
                  ? dash
                  : formatDuration(report.timing.transitMin, lang)
              }
            />
            <Item
              label={t("report.deliveryPlanned")}
              value={when(report.timing.deliveryPlanned, destTz)}
            />
            <Item
              label={t("report.deliveryActual")}
              value={
                report.timing.deliveryActual
                  ? when(report.timing.deliveryActual, destTz)
                  : t("report.deliveryOpen", { time: when(plan.eta, destTz) })
              }
            />
            <Item
              label={t("report.delay")}
              value={
                report.timing.delayMin === null
                  ? dash
                  : report.timing.delayMin > 0
                    ? t("report.delayLate", {
                        duration: formatDuration(report.timing.delayMin, lang),
                      })
                    : t("report.delayNone")
              }
            />
          </dl>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr>
                  <th className={TH}>{t("report.col.step")}</th>
                  <th className={TH}>{t("report.col.plannedEnd")}</th>
                  <th className={TH}>{t("report.col.actualEnd")}</th>
                  <th className={`${TH} text-right`}>{t("report.col.deviation")}</th>
                </tr>
              </thead>
              <tbody>
                {plan.steps.map((step) => {
                  const tz = orgNode(shipment.destOrgId)?.tz;
                  const done = step.end !== null && new Date(step.end).getTime() <= now;
                  return (
                    <tr key={step.id}>
                      <td className={TD}>{stepTitle(step, t)}</td>
                      <td className={`${TD} whitespace-nowrap font-mono`}>
                        {formatLocal(step.plannedEnd, lang, tz)}
                      </td>
                      <td className={`${TD} whitespace-nowrap font-mono`}>
                        {step.end ? formatLocal(step.end, lang, tz) : t("route.etaOpen")}
                        {!done && step.end && (
                          <span className="font-sans text-fg-subtle">
                            {" "}
                            ({t("report.forecast")})
                          </span>
                        )}
                      </td>
                      <td className={`${TD} text-right font-mono`}>
                        {step.delayMin > 0 ? `+${formatDuration(step.delayMin, lang)}` : dash}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-1.5 text-[11px] text-fg-subtle">
            {t("report.timesNote", { zone: destTz ?? "UTC" })}
          </p>
        </Section>

        <Section number={3} title={t("report.section.temperature")}>
          {stats ? (
            <>
              <ReportChart
                readings={readings}
                excursions={report.excursions}
                minC={shipment.minC}
                maxC={shipment.maxC}
                lang={lang}
                labels={{
                  title: t("report.chartTitle", {
                    range: formatTempRange(shipment.minC, shipment.maxC),
                  }),
                  upper: t("telemetry.upper", { value: temp(shipment.maxC) }),
                  lower: t("telemetry.lower", { value: temp(shipment.minC) }),
                  axis: t("report.chartAxis"),
                  excursion: t("alert.type.excursion"),
                }}
              />
              <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-4">
                <Item label={t("report.stat.min")} value={temp(stats.minC)} />
                <Item label={t("report.stat.max")} value={temp(stats.maxC)} />
                <Item label={t("report.stat.mean")} value={temp(stats.meanC)} />
                <Item label={t("report.stat.mkt")} value={temp(stats.mktC)} />
                <Item
                  label={t("report.stat.readings")}
                  value={t("report.stat.readingsValue", {
                    count: formatNumber(stats.readings, lang),
                    interval: stats.intervalMin,
                  })}
                />
                <Item
                  label={t("report.stat.inRange")}
                  value={`${formatNumber(stats.inRangePct, lang, 1)} %`}
                />
                <Item label={t("report.stat.above")} value={formatDuration(stats.aboveMin, lang)} />
                <Item label={t("report.stat.below")} value={formatDuration(stats.belowMin, lang)} />
                <Item label={t("report.stat.first")} value={formatAuditTime(stats.firstAt)} mono />
                <Item label={t("report.stat.last")} value={formatAuditTime(stats.lastAt)} mono />
              </dl>
            </>
          ) : (
            <p className="text-[13px] text-fg-muted">{t("report.noReadings")}</p>
          )}
        </Section>

        <Section number={4} title={t("report.section.excursions")}>
          {report.excursions.length === 0 ? (
            <p className="text-[13px] text-fg">
              {t(stats ? "report.noExcursion" : "report.noReadings")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={TH}>{t("report.col.from")}</th>
                    <th className={TH}>{t("report.col.to")}</th>
                    <th className={TH}>{t("report.col.duration")}</th>
                    <th className={TH}>{t("report.col.limit")}</th>
                    <th className={TH}>{t("report.col.peak")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.excursions.map((item) => (
                    <tr key={item.from}>
                      <td className={`${TD} font-mono`}>{formatAuditTime(item.from)}</td>
                      <td className={`${TD} font-mono`}>
                        {item.ongoing ? t("report.ongoing") : formatAuditTime(item.to)}
                      </td>
                      <td className={TD}>{formatDuration(item.durationMin, lang)}</td>
                      <td className={TD}>
                        {t(item.side === "high" ? "telemetry.upper" : "telemetry.lower", {
                          value: temp(item.limitC),
                        })}
                      </td>
                      <td className={`${TD} font-semibold text-bad-text`}>{temp(item.peakC)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Section>

        <Section number={5} title={t("report.section.alerts")}>
          {report.alerts.length === 0 ? (
            <p className="text-[13px] text-fg">{t("report.noAlerts")}</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={TH}>{t("report.col.time")}</th>
                    <th className={TH}>{t("report.col.event")}</th>
                    <th className={TH}>{t("report.col.ack")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.alerts.map((alert) => (
                    <tr key={alert.id}>
                      <td className={`${TD} whitespace-nowrap font-mono`}>
                        {formatAuditTime(alert.at)}
                      </td>
                      <td className={TD}>
                        <span className="font-semibold">
                          {t(ALERT_KEY[alert.type])} ({t(SEVERITY_KEY[alert.severity])})
                        </span>
                        <span className="block text-fg-muted">{alertText(alert, t, lang)}</span>
                      </td>
                      <td className={TD}>
                        {alert.ackAt ? (
                          <>
                            {alert.ackBy} · {formatAuditTime(alert.ackAt)}
                            <span className="block text-fg-muted">{alert.ackNote}</span>
                          </>
                        ) : (
                          <span className="font-semibold text-warn-text">
                            {t("report.ackOpen")}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {(shipment.disruptions ?? []).length > 0 && (
            <>
              <h3 className="mt-4 text-xs font-semibold text-fg">{t("report.disruptions")}</h3>
              <ul className="mt-1 list-disc pl-5 text-xs text-fg">
                {(shipment.disruptions ?? []).map((item) => (
                  <li key={item.id}>
                    {t(DISRUPTION_KEY[item.kind])} · {stepIdLabel(item.stepId, t)} ·{" "}
                    {formatAuditTime(item.reportedAt)}
                    {item.clearedAt &&
                      ` · ${t("report.cleared", { time: formatAuditTime(item.clearedAt) })}`}
                  </li>
                ))}
              </ul>
            </>
          )}
        </Section>

        <Section number={6} title={t("report.section.hold")}>
          <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 sm:grid-cols-4">
            <Item label={t("report.hold.qualified")} value={`${shipment.holdTimeH} h`} />
            <Item label={t("report.hold.used")} value={formatDuration(report.hold.usedMin, lang)} />
            <Item
              label={t("report.hold.margin")}
              value={
                report.hold.marginMin < 0
                  ? t("hold.over", { duration: formatDuration(-report.hold.marginMin, lang) })
                  : formatDuration(report.hold.marginMin, lang)
              }
            />
            <Item label={t("report.hold.reicings")} value={report.hold.reicings} />
          </dl>
        </Section>

        <Section number={7} title={t("report.section.decision")}>
          {report.dispositions.length === 0 ? (
            <p className="text-[13px] text-fg">
              {t(report.kind === "final" ? "report.decisionOpen" : "report.decisionInterim")}
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={TH}>{t("report.col.time")}</th>
                    <th className={TH}>{t("report.decision")}</th>
                    <th className={TH}>{t("report.col.by")}</th>
                    <th className={TH}>{t("report.col.reason")}</th>
                  </tr>
                </thead>
                <tbody>
                  {report.dispositions.map((item) => (
                    <tr key={item.at + item.decision}>
                      <td className={`${TD} whitespace-nowrap font-mono`}>
                        {formatAuditTime(item.at)}
                      </td>
                      <td className={`${TD} font-semibold`}>{t(DECISION_KEY[item.decision])}</td>
                      <td className={TD}>{item.by}</td>
                      <td className={TD}>{item.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="report-keep mt-8 grid gap-8 sm:grid-cols-2">
            {[t("report.sign.prepared"), t("report.sign.approved")].map((label) => (
              <div key={label}>
                <div className="h-10 border-b border-fg" />
                <p className="mt-1 text-[11px] text-fg-muted">{label}</p>
                <p className="text-[11px] text-fg-subtle">{t("report.sign.fields")}</p>
              </div>
            ))}
          </div>
        </Section>

        <footer className="report-keep mt-8 border-t border-line-strong pt-3 text-[11px] leading-relaxed text-fg-muted">
          <p>
            <span className="font-semibold text-fg">{t("report.checksum")}:</span>{" "}
            <span className="break-all font-mono">{report.checksum}</span>
          </p>
          <p>
            <span className="font-semibold text-fg">{t("report.audit")}:</span>{" "}
            {chain.ok
              ? t("audit.chainOk", { count: chain.checked })
              : t("audit.chainBroken", { seq: chain.brokenAtSeq ?? 0 })}
            {lastEntry && (
              <>
                {" "}
                · {t("report.auditLast", { seq: lastEntry.seq })}{" "}
                <span className="break-all font-mono">{lastEntry.hash.slice(0, 16)}…</span>
              </>
            )}
          </p>
          <p>
            {t("report.generatedBy", {
              actor:
                session.role === "control"
                  ? "TSafe Logistics GmbH · Control Tower"
                  : getOrg(session.role === "site" ? session.siteOrgId : session.sponsorOrgId).name,
            })}
          </p>
          <p className="mt-2">{t("report.disclaimer")}</p>
        </footer>
      </article>
    </div>
  );
}
