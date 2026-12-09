"use client";

import { ArrowLeft, Ban, Lock } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";

import { AuditTable } from "@/components/audit/AuditTable";
import { LaneChain } from "@/components/shipments/LaneChain";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, ReadOnly } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { findDevice, getLoggerType, getPackaging } from "@/data/equipment";
import { getNode, getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { can } from "@/engine/rbac";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatTempRange } from "@/lib/format";
import { SOURCE_KEY, STATUS_KEY, STATUS_TONE, tempTone } from "@/lib/labels";
import { useApp } from "@/store";
import { useVisibleAudit, useVisibleShipments } from "@/store/selectors";

export default function ShipmentPage() {
  const { id } = useParams<{ id: string }>();
  const { t, l, lang } = useT();
  const role = useApp((state) => state.session.role);
  const cancel = useApp((state) => state.cancel);
  const shipment = useVisibleShipments().find((item) => item.id === id);
  const audit = useVisibleAudit().filter(
    (entry) => entry.entityType === "shipment" && entry.entityId === id,
  );
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState("");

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
        </div>
        {can(role, "shipment.cancel") && shipment.status === "booked" && !cancelling && (
          <Button
            variant="danger"
            icon={<Ban className="h-4 w-4" aria-hidden />}
            onClick={() => setCancelling(true)}
          >
            {t("detail.cancel")}
          </Button>
        )}
      </div>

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

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t("detail.chainTitle")} subtitle={t("detail.chainNote")}>
          {origin && destination && (
            <LaneChain
              origin={origin}
              originAirport={getNode(study.lane.originAirportId)}
              destAirport={getNode(study.lane.destAirportId)}
              destination={destination}
              labels={{
                firstMile: t("leg.firstMile"),
                mainLeg: t("leg.mainLeg"),
                lastMile: t("leg.lastMile"),
              }}
            />
          )}
          <dl className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-2">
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
          </dl>
        </Card>

        <Card title={t("detail.equipmentTitle")} className="xl:col-span-2">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2 lg:grid-cols-4">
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
