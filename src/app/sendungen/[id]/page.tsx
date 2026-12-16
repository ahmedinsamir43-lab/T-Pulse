"use client";

import {
  ArrowLeft,
  Ban,
  Check,
  CircleCheck,
  ClipboardCheck,
  FileText,
  Lock,
  MapPin,
  Smartphone,
  TriangleAlert,
} from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useMemo, useState } from "react";

import { AuditTable } from "@/components/audit/AuditTable";
import { AlertList } from "@/components/live/AlertList";
import { MilestoneBar } from "@/components/live/MilestoneBar";
import { TelemetryCard } from "@/components/live/TelemetryCard";
import { liveTone, remainingText, whereText } from "@/components/live/where";
import { RouteMap } from "@/components/map/RouteMap";
import { stepIdLabel, stepTitle } from "@/components/route/describe";
import { CostCard } from "@/components/price/CostCard";
import { DispositionCard } from "@/components/report/DispositionCard";
import { DisruptionPanel } from "@/components/route/DisruptionPanel";
import { HoldBudget } from "@/components/route/HoldBudget";
import { ProposalList } from "@/components/route/ProposalList";
import { RouteTimeline } from "@/components/route/RouteTimeline";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, ReadOnly } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { findDevice, getLoggerType, getPackaging } from "@/data/equipment";
import { getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { milestones, whereabouts } from "@/engine/progress";
import { can } from "@/engine/rbac";
import { buildGdpReport, hasArrived } from "@/engine/report";
import { activeDisruptions, planOf, proposeOptions } from "@/engine/routing";
import { telemetryAt } from "@/engine/telemetry";
import type { PlanIssue, Stage } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatDuration, formatTempRange } from "@/lib/format";
import {
  RISK_KEY,
  RISK_TONE,
  SOURCE_KEY,
  STAGE_KEY,
  STATUS_KEY,
  STATUS_TONE,
  tempTone,
} from "@/lib/labels";
import { type ConfirmError, useApp } from "@/store";
import { useNow } from "@/store/clock";
import { useVisibleAudit, useVisibleShipments } from "@/store/selectors";

export default function ShipmentPage() {
  const { id } = useParams<{ id: string }>();
  const { t, l, lang } = useT();
  const role = useApp((state) => state.session.role);
  const cancel = useApp((state) => state.cancel);
  const confirmBooking = useApp((state) => state.confirmBooking);
  const [confirmError, setConfirmError] = useState<ConfirmError>();
  const shipment = useVisibleShipments().find((item) => item.id === id);
  const audit = useVisibleAudit().filter(
    (entry) => entry.entityType === "shipment" && entry.entityId === id,
  );
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");
  const [focus, setFocus] = useState<Stage | "all">("all");
  const now = useNow();
  // Vorschläge hängen von der Zeit ab; alle fünf Minuten genügt
  const coarseNow = Math.floor(now / 300_000) * 300_000;
  const plan = useMemo(() => (shipment ? planOf(shipment) : undefined), [shipment]);
  const proposals = useMemo(
    () => (shipment ? proposeOptions(shipment, coarseNow) : []),
    [shipment, coarseNow],
  );
  const telemetry = useMemo(
    () => (shipment && plan ? telemetryAt(shipment, plan, now) : undefined),
    [shipment, plan, now],
  );
  const report = useMemo(
    () =>
      shipment && plan && telemetry && hasArrived(shipment.status)
        ? buildGdpReport(shipment, plan, telemetry.readings)
        : undefined,
    [shipment, plan, telemetry],
  );
  const place = useMemo(() => (plan ? whereabouts(plan, now) : undefined), [plan, now]);
  const marks = useMemo(
    () => (shipment && plan ? milestones(shipment, plan, now) : []),
    [shipment, plan, now],
  );
  const legs = useMemo(
    () => (plan?.steps ?? []).map((step) => ({ step, label: stepTitle(step, t) })),
    [plan, t],
  );

  const back = (
    <Link href="/" className="inline-flex items-center gap-1.5 text-sm text-fg-muted hover:text-fg">
      <ArrowLeft className="h-4 w-4" aria-hidden />
      {t("detail.back")}
    </Link>
  );

  if (!shipment) {
    return (
      <div className="flex flex-col gap-4">
        {back}
        <Card>
          <div className="flex items-start gap-3">
            <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />
            <p className="text-sm text-fg-muted">{t("detail.notVisible", { id })}</p>
          </div>
        </Card>
      </div>
    );
  }

  const study = getStudy(shipment.studyId);
  const origin = orgNode(shipment.originOrgId);
  const destination = orgNode(shipment.destOrgId);
  const packaging = getPackaging(shipment.packagingId);
  const loggerType = getLoggerType(shipment.loggerTypeId);
  const device = findDevice(shipment.loggerDeviceId);
  const reference =
    shipment.references.iwrsOrderId ?? shipment.references.sapDeliveryNo ?? undefined;
  const reasonValid = reason.trim().length >= 10;
  const open = shipment.status === "booked" || shipment.status === "in_transit";
  const unconfirmed = shipment.status === "unconfirmed";
  const disrupted = activeDisruptions(shipment).length > 0;
  const alerts = shipment.alerts ?? [];
  const where = plan && place ? whereText(plan, place, now, t, lang) : undefined;
  const remaining = plan && place ? remainingText(plan, place, now, t, lang) : undefined;
  const position =
    plan && place && shipment.status !== "cancelled"
      ? {
          id: shipment.id,
          lat: place.lat,
          lng: place.lng,
          tone: open ? liveTone(shipment, plan) : ("ok" as const),
          label: `${shipment.id} · ${where ?? ""}`,
        }
      : undefined;

  const issueText = (issue: PlanIssue): string => {
    switch (issue.type) {
      case "missed_connection":
        return t("issue.missed_connection", {
          flight: stepIdLabel(issue.stepId, t),
          duration: formatDuration(issue.shortByMin, lang),
        });
      case "flight_cancelled":
        return t("issue.flight_cancelled", { flight: stepIdLabel(issue.stepId, t) });
      case "hold_below_buffer":
        return t("issue.hold_below_buffer", {
          margin: formatDuration(issue.marginMin, lang),
          buffer: formatDuration(plan?.safetyBufferMin ?? 0, lang),
        });
      case "hold_exceeded":
        return t("issue.hold_exceeded", { duration: formatDuration(-issue.marginMin, lang) });
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {back}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">{shipment.id}</h1>
          <Pill tone={STATUS_TONE[shipment.status]}>{t(STATUS_KEY[shipment.status])}</Pill>
          <Pill tone={shipment.source === "manual" ? "idle" : "violet"}>
            {t(SOURCE_KEY[shipment.source])}
          </Pill>
          {plan && open && <Pill tone={RISK_TONE[plan.risk]}>{t(RISK_KEY[plan.risk])}</Pill>}
        </div>
        {plan && shipment.status !== "cancelled" && (
          <Link
            href={`/mobil/tour/${shipment.id}`}
            target="_blank"
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-semibold text-fg transition hover:border-accent"
          >
            <Smartphone className="h-4 w-4 text-accent-text" aria-hidden />
            {t("track.openOnPhone")}
          </Link>
        )}
        {plan && !report && shipment.status === "in_transit" && (
          <Link
            href={`/sendungen/${shipment.id}/bericht`}
            className="inline-flex h-10 items-center gap-2 rounded-xl border border-line-strong bg-surface-2 px-4 text-sm font-semibold text-fg transition hover:border-accent"
          >
            <FileText className="h-4 w-4 text-accent-text" aria-hidden />
            {t("report.openInterim")}
          </Link>
        )}
        {can(role, "shipment.cancel") &&
          (shipment.status === "booked" || unconfirmed) &&
          !cancelling && (
            <Button
              variant="danger"
              icon={<Ban className="h-4 w-4" aria-hidden />}
              onClick={() => setCancelling(true)}
            >
              {t(unconfirmed ? "confirm.decline" : "detail.cancel")}
            </Button>
          )}
      </div>

      {unconfirmed && (
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 rounded-2xl border border-warn/50 bg-warn-soft px-4 py-3">
          <div className="flex min-w-0 items-start gap-3">
            <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />
            <div>
              <p className="text-sm font-semibold text-fg">
                {t(
                  can(role, "booking.confirm") ? "confirm.bannerControl" : "confirm.bannerCustomer",
                )}
              </p>
              {plan && (
                <p className="mt-0.5 text-sm text-fg-muted">
                  {t("confirm.deadline", {
                    until: formatDateTime(plan.pickupAt, lang, origin?.tz),
                  })}
                </p>
              )}
            </div>
          </div>
          {can(role, "booking.confirm") && (
            <Button
              variant="primary"
              icon={<Check className="h-4 w-4" aria-hidden />}
              onClick={() => {
                const outcome = confirmBooking(shipment.id);
                setConfirmError(outcome.ok ? undefined : outcome.error);
              }}
            >
              {t("confirm.action")}
            </Button>
          )}
        </div>
      )}
      {confirmError && (
        <p className="text-sm text-bad-text" role="alert">
          {t(
            confirmError === "pickup_passed"
              ? "confirm.error.pickup_passed"
              : "confirm.error.other",
          )}
        </p>
      )}
      {shipment.confirmation && (
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <CircleCheck className="h-4 w-4 shrink-0 text-good-text" aria-hidden />
          {t("confirm.done", {
            by: shipment.confirmation.confirmedBy,
            at: formatDateTime(shipment.confirmation.confirmedAt, lang),
          })}
        </p>
      )}

      {cancelling && (
        <Card title={t("detail.cancelTitle")} subtitle={t("detail.cancelHint")}>
          <Field label={t("detail.cancelReason")} htmlFor="cancel-reason">
            <textarea
              id="cancel-reason"
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface-2 p-3 text-sm text-fg"
            />
          </Field>
          <div className="mt-4 flex gap-3">
            <Button
              variant="danger"
              disabled={!reasonValid}
              onClick={() => {
                if (cancel(shipment.id, reason)) {
                  setCancelling(false);
                  setReason("");
                }
              }}
            >
              {t("detail.cancelConfirm")}
            </Button>
            <Button variant="ghost" onClick={() => setCancelling(false)}>
              {t("detail.cancelAbort")}
            </Button>
          </div>
        </Card>
      )}

      {shipment.cancelReason && (
        <p className="rounded-xl border border-line bg-surface px-4 py-3 text-sm text-fg-muted">
          <span className="font-semibold text-fg">{t("detail.cancelledBecause")}</span>{" "}
          {shipment.cancelReason}
        </p>
      )}

      {plan && open && plan.risk !== "ok" && (
        <div
          role="alert"
          className={`flex items-start gap-3 rounded-2xl border px-4 py-3 ${
            plan.risk === "at_risk" ? "border-warn/50 bg-warn-soft" : "border-bad/50 bg-bad-soft"
          }`}
        >
          <TriangleAlert
            className={`mt-0.5 h-5 w-5 shrink-0 ${
              plan.risk === "at_risk" ? "text-warn-text" : "text-bad-text"
            }`}
            aria-hidden
          />
          <div>
            <p className="text-sm font-semibold text-fg">{t(RISK_KEY[plan.risk])}</p>
            {plan.issues.map((issue, index) => (
              <p key={index} className="mt-0.5 text-sm text-fg-muted">
                {issueText(issue)}
              </p>
            ))}
          </div>
        </div>
      )}
      {plan && open && plan.risk === "ok" && disrupted && (
        <p className="flex items-start gap-3 rounded-2xl border border-good/40 bg-good-soft px-4 py-3 text-sm text-fg-muted">
          <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-good-text" aria-hidden />
          {t("disruption.absorbed")}
        </p>
      )}

      {plan ? (
        <>
          {shipment.status !== "cancelled" && (
            <Card
              title={t("live.title")}
              subtitle={
                <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                  <MapPin className="h-3.5 w-3.5 text-accent-text" aria-hidden />
                  <span className="font-medium text-fg">{where}</span>
                  {remaining && <span>· {remaining}</span>}
                </span>
              }
              padded={false}
            >
              <MilestoneBar milestones={marks} />
            </Card>
          )}

          {report && <DispositionCard shipment={shipment} report={report} role={role} />}

          {open && plan.risk !== "ok" && (
            <Card title={t("proposal.title")} subtitle={t("proposal.subtitle")}>
              <ProposalList
                shipment={shipment}
                proposals={proposals}
                canDecide={can(role, "route.reroute")}
              />
            </Card>
          )}

          {telemetry && shipment.status !== "cancelled" && (
            <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
              <TelemetryCard
                shipment={shipment}
                plan={plan}
                telemetry={telemetry}
                now={now}
                predicting={alerts.some(
                  (alert) => alert.type === "predictive_temp" && alert.endedAt === undefined,
                )}
              />
              <div className="flex flex-col gap-6">
                <Card title={t("alert.title")} subtitle={t("alert.subtitle")}>
                  <AlertList
                    rows={alerts.map((alert) => ({ shipmentId: shipment.id, alert }))}
                    canAck={can(role, "alert.ack")}
                    empty={t("alert.none")}
                  />
                </Card>
                <Card title={t("disruption.title")} subtitle={t("disruption.subtitle")}>
                  <DisruptionPanel
                    shipment={shipment}
                    plan={plan}
                    now={now}
                    canReport={can(role, "disruption.report")}
                  />
                </Card>
              </div>
            </div>
          )}

          <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Card
              title={t("route.title")}
              subtitle={t("route.subtitle")}
              padded={false}
              actions={
                <Pill tone="idle">
                  {t("route.version", { version: shipment.route?.version ?? 1 })}
                </Pill>
              }
            >
              <dl className="grid gap-x-6 gap-y-3 border-b border-line px-5 py-4 sm:grid-cols-3">
                <ReadOnly
                  label={t(hasArrived(shipment.status) ? "route.deliveredAt" : "route.eta")}
                  mono
                  value={
                    plan.eta ? formatDateTime(plan.eta, lang, destination?.tz) : t("route.etaOpen")
                  }
                />
                <ReadOnly
                  label={t("route.plannedEta")}
                  mono
                  value={formatDateTime(plan.plannedEta, lang, destination?.tz)}
                />
                {shipment.route && shipment.route.originalEta !== plan.plannedEta && (
                  <ReadOnly
                    label={t("route.originalEta")}
                    mono
                    value={formatDateTime(shipment.route.originalEta, lang, destination?.tz)}
                  />
                )}
              </dl>
              <RouteTimeline shipment={shipment} plan={plan} now={now} />
            </Card>
            <div className="flex min-w-0 flex-col gap-6">
              <Card title={t("hold.title")} subtitle={t("hold.subtitle")}>
                <HoldBudget shipment={shipment} plan={plan} />
              </Card>
              {shipment.price && can(role, "price.view") && (
                <CostCard price={shipment.price} cancelled={shipment.status === "cancelled"} />
              )}
            </div>
          </div>

          <Card
            title={t("route.mapTitle")}
            subtitle={t("route.mapNote")}
            padded={false}
            actions={
              <div
                role="radiogroup"
                aria-label={t("route.focus")}
                className="flex rounded-xl border border-line bg-surface-2 p-0.5"
              >
                {(["all", "first_mile", "main_leg", "last_mile"] as const).map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={focus === option}
                    onClick={() => setFocus(option)}
                    className={`h-8 rounded-[10px] px-3 text-xs font-semibold transition ${
                      focus === option
                        ? "bg-surface text-fg shadow-card"
                        : "text-fg-muted hover:text-fg"
                    }`}
                  >
                    {option === "all" ? t("route.focus.all") : t(STAGE_KEY[option])}
                  </button>
                ))}
              </div>
            }
          >
            <RouteMap
              legs={legs}
              focus={focus}
              reicingAt={plan.itinerary.reicingAt}
              hqLabel={t("map.hqLabel")}
              position={position}
              className="h-[24rem] rounded-b-2xl"
            />
          </Card>
        </>
      ) : (
        <Card>
          <p className="text-sm text-fg-muted">{t("route.none")}</p>
        </Card>
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t("detail.dataTitle")}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <ReadOnly label={t("field.study")} value={`${study.protocol} · ${l(study.title)}`} />
            <ReadOnly label={t("field.material")} value={l(study.materialLabel)} />
            <ReadOnly label={t("field.sponsor")} value={getOrg(study.sponsorId).name} />
            <ReadOnly label={t("field.cro")} value={getOrg(study.croId).name} />
            <ReadOnly label={t("booking.kits")} mono value={shipment.kitNumbers.join(", ")} />
            <ReadOnly
              label={t("booking.subject")}
              value={
                shipment.subject ? (
                  <>
                    {shipment.subject.name && (
                      <span className="block">{shipment.subject.name}</span>
                    )}
                    <span className="flex items-center gap-1 font-mono text-[13px] text-fg-muted">
                      {!shipment.subject.name && <Lock className="h-3 w-3" aria-hidden />}
                      {shipment.subject.pseudonym}
                    </span>
                    {!shipment.subject.name && (
                      <span className="mt-0.5 block text-xs text-fg-subtle">
                        {t("shipments.pseudonymized")}
                      </span>
                    )}
                  </>
                ) : (
                  "–"
                )
              }
            />
            {reference && <ReadOnly label={t("field.reference")} mono value={reference} />}
            {shipment.references.bookingRef && (
              <ReadOnly label={t("field.bookingRef")} mono value={shipment.references.bookingRef} />
            )}
            {shipment.remarks && <ReadOnly label={t("booking.remarks")} value={shipment.remarks} />}
            <ReadOnly
              label={t("field.pickup")}
              value={`${origin?.name}, ${origin?.address ?? origin?.city}`}
            />
            <ReadOnly
              label={t("field.delivery")}
              value={`${destination?.name}, ${destination?.address ?? destination?.city}`}
            />
            <ReadOnly
              label={t("booking.readyAt")}
              value={formatDateTime(shipment.readyAt, lang, origin?.tz)}
            />
            <ReadOnly
              label={t("detail.bookedAt")}
              value={formatDateTime(shipment.createdAt, lang)}
            />
          </dl>
        </Card>

        <Card title={t("detail.equipmentTitle")}>
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            <ReadOnly label={t("field.packaging")} value={l(packaging.name)} />
            <ReadOnly
              label={t("field.tempRange")}
              value={
                <Pill tone={tempTone(shipment.maxC)}>
                  {formatTempRange(shipment.minC, shipment.maxC)}
                </Pill>
              }
            />
            <ReadOnly
              label={t("field.holdTime")}
              value={`${shipment.holdTimeH} h${packaging.dryIceKg ? ` · ${packaging.dryIceKg} kg ${t("field.dryIce")}` : ""}`}
            />
            <ReadOnly label={t("field.qualification")} value={l(packaging.qualification)} />
            <ReadOnly label={t("field.loggerType")} value={loggerType.model} />
            <ReadOnly label={t("field.loggerId")} mono value={shipment.loggerDeviceId} />
            <ReadOnly
              label={t("field.interval")}
              value={t("field.intervalValue", {
                measure: loggerType.measureIntervalMin,
                transmit: loggerType.transmitIntervalMin ?? "–",
              })}
            />
            <ReadOnly
              label={t("field.calibration")}
              value={`${l(loggerType.calibration)}${device ? ` (${device.calibrationValidUntil})` : ""}`}
            />
            <ReadOnly label={t("field.connectivity")} value={loggerType.connectivity.join(", ")} />
            <ReadOnly label={t("field.airMode")} value={l(loggerType.airMode)} />
            <ReadOnly label={t("field.firmware")} mono value={device?.firmware ?? "–"} />
          </dl>
        </Card>
      </div>

      <Card title={t("detail.auditTitle")} padded={false}>
        <AuditTable entries={audit} compact />
      </Card>
    </div>
  );
}
