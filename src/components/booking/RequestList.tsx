"use client";

import { ArrowRight, Check, X } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { PriceBreakdown } from "@/components/price/PriceBreakdown";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field } from "@/components/ui/Field";
import { Pill, type Tone } from "@/components/ui/Pill";
import { getService } from "@/data/flights";
import { getOrg, orgNode } from "@/data/network";
import { getStudy } from "@/data/studies";
import { draftShipment, type BookingError } from "@/engine/booking";
import { visibleRequests } from "@/engine/requests";
import { routeSummary } from "@/engine/routing";
import type { RequestStatus, TransportRequest } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { formatDateTime, formatLocal, formatMoney } from "@/lib/format";
import { useApp } from "@/store";

export const REQUEST_STATUS_KEY: Record<RequestStatus, TKey> = {
  open: "request.status.open",
  offered: "request.status.offered",
  booked: "request.status.booked",
  declined: "request.status.declined",
  rejected: "request.status.rejected",
  expired: "request.status.expired",
};

export const REQUEST_STATUS_TONE: Record<RequestStatus, Tone> = {
  open: "cold",
  offered: "accent",
  booked: "good",
  declined: "idle",
  rejected: "bad",
  expired: "idle",
};

/** Relation einer Anfrage in Worten, z. B. „HLX-CGT-220 · Frankfurt am Main → Tokyo“. */
export function requestLane(request: Pick<TransportRequest, "studyId" | "originOrgId">): string {
  const study = getStudy(request.studyId);
  const city = (orgId: string) => orgNode(orgId)?.city ?? getOrg(orgId).name;
  return `${study.protocol} · ${city(request.originOrgId)} → ${city(study.destOrgId)}`;
}

/**
 * Anfragen des Kunden mit ihrem Stand. Liegt ein freigegebenes Angebot vor, zeigt die Karte
 * Weg, Zeiten und den verbindlichen Preis; der Kunde bucht es oder lehnt es mit Begründung ab.
 */
export function RequestList() {
  const { t } = useT();
  const session = useApp((state) => state.session);
  const all = useApp((state) => state.requests);
  const requests = useMemo(() => visibleRequests(session, all), [session, all]);
  if (requests.length === 0) return null;
  const waiting = requests.filter((item) => item.status === "offered").length;

  return (
    <Card
      title={t("request.mine")}
      subtitle={t(waiting > 0 ? "request.mineOffered" : "request.mineHint", { count: waiting })}
    >
      <ul className="flex flex-col gap-3">
        {requests.map((request) => (
          <RequestItem key={request.id} request={request} />
        ))}
      </ul>
    </Card>
  );
}

function RequestItem({ request }: { request: TransportRequest }) {
  const { t, lang } = useT();
  const accept = useApp((state) => state.acceptRequest);
  // Ohne Preisvereinbarung wartet die Buchung auf die Bestätigung der Leitstelle
  const awaiting = useApp((state) =>
    state.shipments.some((item) => item.id === request.shipmentId && item.status === "unconfirmed"),
  );
  const decline = useApp((state) => state.declineRequest);
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState("");
  const [errors, setErrors] = useState<(BookingError | "forbidden")[]>([]);
  const offer = request.offer;
  const originTz = orgNode(request.originOrgId)?.tz;
  const destTz = orgNode(getStudy(request.studyId).destOrgId)?.tz;
  const draft = useMemo(
    () =>
      draftShipment(
        request.studyId,
        request.originOrgId,
        request.readyAt,
        new Date(request.createdAt),
      ),
    [request],
  );
  const offered = request.status === "offered" && offer;

  return (
    <li
      className={`rounded-2xl border p-4 ${
        offered ? "border-accent bg-accent-soft" : "border-line bg-surface-2"
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[13px] font-semibold text-fg">{request.id}</span>
            <Pill tone={REQUEST_STATUS_TONE[request.status]}>
              {t(REQUEST_STATUS_KEY[request.status])}
            </Pill>
          </p>
          <p className="mt-1 text-sm text-fg">{requestLane(request)}</p>
          <p className="mt-0.5 text-xs text-fg-muted">
            {t("request.meta", {
              ready: formatLocal(request.readyAt, lang, originTz),
              created: formatDateTime(request.createdAt, lang),
              kits: request.kitNumbers.join(", "),
            })}
          </p>
        </div>
        {offer && (
          <p className="text-right">
            <span className="block text-xl font-semibold tracking-tight text-fg">
              {formatMoney(offer.quote.total, lang)}
            </span>
            <span className="block text-xs text-fg-subtle">{t("price.net")}</span>
          </p>
        )}
      </div>

      {request.status === "open" && (
        <p className="mt-3 text-sm text-fg-muted">{t("request.waiting")}</p>
      )}

      {offer && (
        <div className="mt-3 border-t border-line pt-3">
          <p className="text-sm font-semibold leading-snug text-fg">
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
            <span>{formatLocal(offer.eta, lang, destTz)}</span>
          </p>
          <p className="mt-2 text-xs text-fg-muted">
            {t("request.released", {
              by: offer.releasedBy,
              until: formatDateTime(offer.validUntil, lang),
            })}
          </p>
          {offer.note && (
            <p className="mt-1 text-xs text-fg-muted">{t("request.note", { note: offer.note })}</p>
          )}
          <details className="mt-2 text-sm">
            <summary className="cursor-pointer select-none text-xs font-semibold text-accent-text">
              {t("offer.breakdown", { count: offer.quote.lines.length })}
            </summary>
            <div className="mt-2 max-w-3xl pb-1">
              <PriceBreakdown
                lines={offer.quote.lines}
                caption={t("offer.breakdownCaption", { id: offer.offerId })}
              />
            </div>
          </details>
        </div>
      )}

      {offered && !declining && (
        <div className="mt-4 flex flex-wrap gap-3">
          <Button
            variant="primary"
            icon={<Check className="h-4 w-4" aria-hidden />}
            onClick={() => {
              const outcome = accept(request.id);
              setErrors(outcome.ok ? [] : outcome.errors);
            }}
          >
            {t("booking.submitPrice", { price: formatMoney(offer.quote.total, lang) })}
          </Button>
          <Button icon={<X className="h-4 w-4" aria-hidden />} onClick={() => setDeclining(true)}>
            {t("request.decline")}
          </Button>
        </div>
      )}
      {offered && declining && (
        <div className="mt-4">
          <Field label={t("request.declineReason")} htmlFor={`decline-${request.id}`}>
            <textarea
              id={`decline-${request.id}`}
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface p-3 text-sm text-fg"
            />
          </Field>
          <div className="mt-3 flex gap-3">
            <Button
              variant="danger"
              disabled={reason.trim().length < 10}
              onClick={() => decline(request.id, reason)}
            >
              {t("request.declineConfirm")}
            </Button>
            <Button variant="ghost" onClick={() => setDeclining(false)}>
              {t("proposal.abort")}
            </Button>
          </div>
        </div>
      )}
      {errors.length > 0 && (
        <p className="mt-3 text-sm text-bad-text" role="alert">
          {t(
            errors.includes("no_logger_available")
              ? "booking.error.no_logger_available"
              : errors.includes("below_target")
                ? "request.error.recalc"
                : "request.error.unavailable",
          )}
        </p>
      )}

      {request.status === "booked" && request.shipmentId && (
        <p className={`mt-3 text-sm ${awaiting ? "text-warn-text" : "text-good-text"}`}>
          {t(awaiting ? "request.bookedPending" : "request.booked", { id: request.shipmentId })}{" "}
          <Link href={`/sendungen/${request.shipmentId}`} className="font-semibold underline">
            {t("booking.successLink")}
          </Link>
        </p>
      )}
      {(request.status === "rejected" || request.status === "declined") && request.closedNote && (
        <p className="mt-3 text-sm text-fg-muted">
          {t("request.closedNote", { note: request.closedNote })}
        </p>
      )}
      {request.status === "expired" && (
        <p className="mt-3 text-sm text-fg-muted">{t("request.expired")}</p>
      )}
    </li>
  );
}
