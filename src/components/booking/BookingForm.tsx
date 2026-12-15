"use client";

import {
  CheckCircle2,
  CircleAlert,
  Lock,
  MessageSquareText,
  PlugZap,
  Send,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";

import { OfferList } from "@/components/booking/OfferList";
import { RequestList } from "@/components/booking/RequestList";
import { LaneChain } from "@/components/shipments/LaneChain";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, INPUT_CLASS, ReadOnly } from "@/components/ui/Field";
import { JsonBlock } from "@/components/ui/JsonBlock";
import { Pill } from "@/components/ui/Pill";
import { getOrg, orgNode } from "@/data/network";
import { TARIFF } from "@/data/tariff";
import { DEMO_SUBJECTS } from "@/data/studies";
import {
  defaultReadyAt,
  draftShipment,
  prefill,
  suggestKitNumber,
  type BookingError,
  type BookingInput,
} from "@/engine/booking";
import { economics } from "@/engine/costing";
import { offersFor, QUOTE_STEP_MS, quoteTime } from "@/engine/offers";
import { withoutCost } from "@/engine/pricing";
import { can, visibleStudies } from "@/engine/rbac";
import { directBooking } from "@/engine/requests";
import type { Study } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import {
  DEMO_CLOCK_HEADER,
  type ApiProblem,
  type BookingAck,
  type InboundBookingOrder,
} from "@/integrations/booking";
import {
  formatLocal,
  formatMoney,
  formatTempRange,
  fromLocalInput,
  toLocalInput,
} from "@/lib/format";
import { simDate, useNow } from "@/store/clock";
import { useApp } from "@/store";

type ErrorCode = BookingError | "forbidden" | "unreachable";

/** Ergebnis einer Buchung, gleich ob hier oder in der Leitstelle gebucht wurde. */
export type BookingOutcome =
  { ok: true; id: string; logger: string; total?: number } | { ok: false; errors: ErrorCode[] };

/** Buchungsauftrag, den die Handy-App an die Leitstelle übergibt. */
export interface RemoteBookingRequest {
  input: BookingInput;
  reason: string;
  quotedTotal: number;
}

export interface BookingFormProps {
  /** Schlanke Fassung für die Handy-App: ohne Schnittstellen-Buchung und Gerätedetails */
  mobile?: boolean;
  /** Bucht in der Leitstelle statt im Speicher dieses Geräts */
  remote?: (request: RemoteBookingRequest) => Promise<BookingOutcome>;
  /** Zeit der Leitstelle; ohne Angabe gilt die Uhr dieses Geräts */
  nowMs?: number;
  onBooked?: (booking: { id: string; total: number; from: string; to: string }) => void;
}

const ERROR_KEY: Record<ErrorCode, TKey> = {
  origin_not_in_study: "booking.error.origin_not_in_study",
  subject_required: "booking.error.subject_required",
  kits_required: "booking.error.kits_required",
  no_logger_available: "booking.error.no_logger_available",
  ready_in_past: "booking.error.ready_in_past",
  offer_unavailable: "booking.error.offer_unavailable",
  price_on_request: "booking.error.price_on_request",
  below_target: "booking.error.below_target",
  forbidden: "booking.error.forbidden",
  unreachable: "booking.error.unreachable",
};

const REASONS: TKey[] = [
  "booking.reason.scheduled",
  "booking.reason.unscheduled",
  "booking.reason.onBehalf",
];

interface Exchange {
  request: InboundBookingOrder;
  status: number;
  response: BookingAck | ApiProblem | { message: string };
}

export function BookingForm(props: BookingFormProps = {}) {
  const { t } = useT();
  const session = useApp((state) => state.session);
  const studies = useMemo(() => visibleStudies(session), [session]);
  const [studyId, setStudyId] = useState<string | undefined>(undefined);
  const [originOverride, setOriginOverride] = useState<string | undefined>(undefined);

  if (!can(session.role, "shipment.book")) {
    return (
      <Card>
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />
          <div>
            <h2 className="text-sm font-semibold">{t("booking.forbiddenTitle")}</h2>
            <p className="mt-1 text-sm text-fg-muted">{t("booking.forbiddenText")}</p>
          </div>
        </div>
      </Card>
    );
  }

  const study = studies.find((item) => item.id === studyId) ?? studies[0];
  if (!study) {
    return (
      <Card>
        <p className="text-sm text-fg-muted">{t("booking.noStudies")}</p>
      </Card>
    );
  }
  const origins =
    session.role === "site"
      ? study.originOrgIds.filter((id) => id === session.siteOrgId)
      : study.originOrgIds;
  const originOrgId =
    originOverride && origins.includes(originOverride) ? originOverride : (origins[0] ?? "");

  return (
    <div className="flex flex-col gap-6">
      {!props.mobile && session.role !== "control" && <RequestList />}
      <Card title={t("booking.step1")} subtitle={t("booking.step1Hint")}>
        <div
          role="radiogroup"
          aria-label={t("booking.step1")}
          className="grid gap-3 md:grid-cols-3"
        >
          {studies.map((item) => (
            <StudyOption
              key={item.id}
              study={item}
              selected={item.id === study.id}
              onSelect={() => {
                setStudyId(item.id);
                setOriginOverride(undefined);
              }}
            />
          ))}
        </div>
        {origins.length > 1 && (
          <div className="mt-4 max-w-sm">
            <Field label={t("booking.origin")} htmlFor="origin">
              <select
                id="origin"
                className={INPUT_CLASS}
                value={originOrgId}
                onChange={(event) => setOriginOverride(event.target.value)}
              >
                {origins.map((id) => (
                  <option key={id} value={id}>
                    {getOrg(id).name}
                  </option>
                ))}
              </select>
            </Field>
          </div>
        )}
      </Card>

      {/* key: Vorbelegung neu aufbauen, sobald Studie oder Versender wechseln */}
      <BookingDetails
        key={`${study.id}:${originOrgId}`}
        study={study}
        originOrgId={originOrgId}
        {...props}
      />
    </div>
  );
}

function StudyOption({
  study,
  selected,
  onSelect,
}: {
  study: Study;
  selected: boolean;
  onSelect: () => void;
}) {
  const { l } = useT();
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      onClick={onSelect}
      className={`rounded-xl border p-4 text-left transition ${
        selected
          ? "border-accent bg-accent-soft"
          : "border-line bg-surface-2 hover:border-line-strong"
      }`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="font-mono text-sm font-semibold text-fg">{study.protocol}</span>
        <Pill tone={study.bookingSystem === "SAP" ? "violet" : "cold"}>{study.bookingSystem}</Pill>
      </span>
      <span className="mt-2 block text-sm text-fg">{l(study.title)}</span>
      <span className="mt-1 block text-xs text-fg-muted">
        {getOrg(study.sponsorId).name} · {l(study.materialLabel)}
      </span>
    </button>
  );
}

function BookingDetails({
  study,
  originOrgId,
  mobile = false,
  remote,
  nowMs,
  onBooked,
}: { study: Study; originOrgId: string } & BookingFormProps) {
  const { t, l, lang } = useT();
  const session = useApp((state) => state.session);
  const shipments = useApp((state) => state.shipments);
  const book = useApp((state) => state.book);
  const bookFromApi = useApp((state) => state.bookFromApi);
  const requestTransport = useApp((state) => state.requestTransport);
  const agreements = useApp((state) => state.agreements);
  const targetPct = useApp((state) => state.targetMarginPct);

  const subjects = DEMO_SUBJECTS[originOrgId] ?? [];
  const showNames = can(session.role, "patient.view");

  // Vorbelegung zum Zeitpunkt des Öffnens (einmalig je Studie und Versender, siehe key)
  const [readyAt, setReadyAt] = useState(() =>
    toLocalInput(defaultReadyAt(nowMs === undefined ? simDate() : new Date(nowMs))),
  );
  const [kits, setKits] = useState(() => suggestKitNumber(study, useApp.getState().shipments));
  const [subjectId, setSubjectId] = useState(() => {
    const count = useApp.getState().shipments.filter((s) => s.studyId === study.id).length;
    return subjects[count % (subjects.length || 1)]?.pseudonym ?? "";
  });
  const [reasonKey, setReasonKey] = useState<TKey>(
    session.role === "control" ? "booking.reason.onBehalf" : "booking.reason.scheduled",
  );
  const [remarks, setRemarks] = useState("");
  const [result, setResult] = useState<BookingOutcome | null>(null);
  const [exchange, setExchange] = useState<Exchange | null>(null);
  const [busy, setBusy] = useState(false);
  const [offerChoice, setOfferChoice] = useState<string | undefined>(undefined);
  const [requested, setRequested] = useState<string | null>(null);

  // Angebote zur Anfrage; der Preis gilt je Fünf-Minuten-Fenster der Simulationsuhr
  const deviceNow = useNow(QUOTE_STEP_MS);
  const quoteNow = nowMs === undefined ? deviceNow : quoteTime(nowMs);
  const readyIso = fromLocalInput(readyAt);
  const seeCost = can(session.role, "cost.view");
  const draft = useMemo(
    () =>
      readyIso && new Date(readyIso).getTime() >= quoteNow
        ? draftShipment(study.id, originOrgId, readyIso, new Date(quoteNow))
        : undefined,
    [study, originOrgId, readyIso, quoteNow],
  );
  // Jedes Angebot wird gegen den Ziel-Deckungsbeitrag geprüft, bevor Kunden es sehen
  const priced = useMemo(
    () =>
      draft
        ? offersFor(draft, quoteNow).map((item) => ({
            offer: seeCost ? item : { ...item, quote: withoutCost(item.quote) },
            inTarget: economics(item.quote.total, item.quote.cost ?? 0, targetPct).meetsTarget,
          }))
        : [],
    [draft, quoteNow, seeCost, targetPct],
  );
  // Kunden sehen nur wirtschaftliche Angebote; die Leitstelle sieht alle, bucht aber keine
  // unter dem Ziel
  const offers = useMemo(
    () => (seeCost ? priced : priced.filter((item) => item.inTarget)).map((item) => item.offer),
    [priced, seeCost],
  );
  const offer = offers.find((item) => item.id === offerChoice) ?? offers[0];
  // Hinweis, sobald eine Kette wegen kurzen Vorlaufs einen Zuschlag trägt
  const shortLead = priced.some((item) =>
    item.offer.quote.lines.some((line) => line.code === "short_notice" || line.code === "express"),
  );
  const belowTarget =
    offer !== undefined && !priced.find((item) => item.offer.id === offer.id)?.inTarget;
  // Ohne Preisvereinbarung, oder wenn kein Angebot das Ziel erreicht, stellt der Kunde eine
  // Anfrage; die Leitstelle kalkuliert und gibt ein Angebot frei
  const direct = directBooking(session.role, agreements, { studyId: study.id, originOrgId });
  const requestMode =
    session.role !== "control" && (!direct || (priced.length > 0 && offers.length === 0));

  const info = useMemo(
    () => prefill(study.id, originOrgId, shipments),
    [study, originOrgId, shipments],
  );
  const subject = subjects.find((item) => item.pseudonym === subjectId);
  const kitNumbers = kits
    .split(/[,;\n]/)
    .map((kit) => kit.trim())
    .filter(Boolean);

  const local = (outcome: ReturnType<typeof book>): BookingOutcome =>
    outcome.ok
      ? {
          ok: true,
          id: outcome.shipment.id,
          logger: outcome.shipment.loggerDeviceId,
          total: outcome.shipment.price?.total,
        }
      : outcome;

  const afterBooking = (outcome: BookingOutcome, quoted?: number) => {
    setResult(outcome);
    if (outcome.ok) {
      const current = useApp.getState().shipments;
      setKits(suggestKitNumber(study, current));
      setRemarks("");
      onBooked?.({
        id: outcome.id,
        total: outcome.total ?? quoted ?? 0,
        from: info.originNode.city,
        to: info.destinationNode.city,
      });
    }
  };

  const sendRequest = () => {
    setExchange(null);
    setRequested(null);
    const iso = fromLocalInput(readyAt);
    if (!iso) return setResult({ ok: false, errors: ["ready_in_past"] });
    const outcome = requestTransport(
      {
        studyId: study.id,
        originOrgId,
        readyAt: iso,
        kitNumbers,
        subject:
          study.subjectBased && subjectId
            ? { pseudonym: subjectId, name: showNames ? subject?.name : undefined }
            : undefined,
        remarks,
        source: "manual",
      },
      t(reasonKey),
    );
    if (!outcome.ok) return setResult(outcome);
    setResult(null);
    setRequested(outcome.request.id);
    setKits(suggestKitNumber(study, useApp.getState().shipments));
    setRemarks("");
  };

  const submit = async () => {
    setExchange(null);
    const iso = fromLocalInput(readyAt);
    if (!iso) return setResult({ ok: false, errors: ["ready_in_past"] });
    const input: BookingInput = {
      studyId: study.id,
      originOrgId,
      readyAt: iso,
      kitNumbers,
      subject:
        study.subjectBased && subjectId
          ? // An die Leitstelle geht nur das Pseudonym, nie der Klarname
            { pseudonym: subjectId, name: showNames && !remote ? subject?.name : undefined }
          : undefined,
      remarks,
      source: "manual",
      offerId: offer?.id,
    };
    if (!remote) return afterBooking(local(book(input, t(reasonKey))), offer?.quote.total);
    if (!offer) return;
    setBusy(true);
    setResult(null);
    try {
      afterBooking(
        await remote({ input, reason: t(reasonKey), quotedTotal: offer.quote.total }),
        offer.quote.total,
      );
    } finally {
      setBusy(false);
    }
  };

  const autoBook = async () => {
    setBusy(true);
    setResult(null);
    const iso = fromLocalInput(readyAt) ?? defaultReadyAt(simDate());
    const serial = shipments.length + 1;
    const order: InboundBookingOrder = {
      sourceSystem: study.bookingSystem,
      externalOrderId:
        study.bookingSystem === "SAP"
          ? String(80014522 + serial)
          : `IWRS-${simDate().getFullYear()}-${118204 + serial}`,
      protocol: study.protocol,
      originCode: getOrg(originOrgId).externalCode ?? "",
      subjectId: study.subjectBased ? subjectId || undefined : undefined,
      kitNumbers,
      readyAt: iso,
      remarks: remarks || undefined,
      offerId: offer?.id,
    };
    try {
      const response = await fetch("/api/v1/bookings", {
        method: "POST",
        // Die Demo rechnet in Simulationszeit; der Server prüft „abholbereit ab“ gegen sie
        headers: {
          "Content-Type": "application/json",
          [DEMO_CLOCK_HEADER]: simDate().toISOString(),
        },
        body: JSON.stringify(order),
      });
      const body = (await response.json()) as BookingAck | ApiProblem;
      setExchange({ request: order, status: response.status, response: body });
      if (response.status === 201) {
        afterBooking(local(bookFromApi(body as BookingAck)), offer?.quote.total);
      }
    } catch (error) {
      setExchange({
        request: order,
        status: 0,
        response: { message: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setBusy(false);
    }
  };

  const errors = result && !result.ok ? result.errors : [];

  return (
    <>
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
        <Card title={t("booking.step2")} subtitle={t("booking.step2Hint")}>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field
              label={t("booking.readyAt")}
              htmlFor="readyAt"
              hint={t("booking.readyAtHint")}
              error={errors.includes("ready_in_past") ? t(ERROR_KEY.ready_in_past) : undefined}
            >
              <input
                id="readyAt"
                type="datetime-local"
                className={INPUT_CLASS}
                value={readyAt}
                onChange={(event) => setReadyAt(event.target.value)}
              />
            </Field>
            <Field
              label={t("booking.kits")}
              htmlFor="kits"
              hint={t("booking.kitsHint")}
              error={errors.includes("kits_required") ? t(ERROR_KEY.kits_required) : undefined}
            >
              <input
                id="kits"
                className={`${INPUT_CLASS} font-mono`}
                value={kits}
                onChange={(event) => setKits(event.target.value)}
              />
            </Field>
            {study.subjectBased && (
              <Field
                label={t("booking.subject")}
                htmlFor="subject"
                hint={showNames ? t("booking.subjectHintSite") : t("booking.subjectHintOther")}
                error={
                  errors.includes("subject_required") ? t(ERROR_KEY.subject_required) : undefined
                }
              >
                <select
                  id="subject"
                  className={INPUT_CLASS}
                  value={subjectId}
                  onChange={(event) => setSubjectId(event.target.value)}
                >
                  <option value="">{t("booking.subjectNone")}</option>
                  {subjects.map((item) => (
                    <option key={item.pseudonym} value={item.pseudonym}>
                      {showNames ? `${item.name} · ${item.pseudonym}` : item.pseudonym}
                    </option>
                  ))}
                </select>
              </Field>
            )}
            <Field label={t("booking.reason")} htmlFor="reason" hint={t("booking.reasonHint")}>
              <select
                id="reason"
                className={INPUT_CLASS}
                value={reasonKey}
                onChange={(event) => setReasonKey(event.target.value as TKey)}
              >
                {REASONS.map((key) => (
                  <option key={key} value={key}>
                    {t(key)}
                  </option>
                ))}
              </select>
            </Field>
            <div className="sm:col-span-2">
              <Field label={t("booking.remarks")} htmlFor="remarks">
                <input
                  id="remarks"
                  className={INPUT_CLASS}
                  value={remarks}
                  maxLength={500}
                  onChange={(event) => setRemarks(event.target.value)}
                />
              </Field>
            </div>
          </div>
        </Card>

        <div className="flex min-w-0 flex-col gap-6">
          <Card title={t("booking.prefillTitle")} subtitle={t("booking.prefillHint")}>
            <LaneChain
              origin={info.originNode}
              originAirport={info.originAirport}
              destAirport={info.destAirport}
              destination={info.destinationNode}
              labels={{
                firstMile: t("leg.firstMile"),
                mainLeg: t("leg.mainLeg"),
                lastMile: t("leg.lastMile"),
              }}
            />
            <dl className="mt-6 grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <ReadOnly
                label={t("field.pickup")}
                value={info.originNode.address ?? info.originNode.city}
              />
              <ReadOnly
                label={t("field.delivery")}
                value={`${info.destination.name}, ${info.destinationNode.address ?? info.destinationNode.city}`}
              />
              <ReadOnly label={t("field.material")} value={l(study.materialLabel)} />
              <ReadOnly label={t("field.packaging")} value={l(info.packaging.name)} />
              <ReadOnly
                label={t("field.tempRange")}
                value={
                  <Pill tone={info.packaging.maxC < 0 ? "cold" : "accent"}>
                    {formatTempRange(info.packaging.minC, info.packaging.maxC)}
                  </Pill>
                }
              />
              <ReadOnly
                label={t("field.holdTime")}
                value={`${info.packaging.holdTimeH} h${
                  info.packaging.dryIceKg
                    ? ` · ${info.packaging.dryIceKg} kg ${t("field.dryIce")}`
                    : ""
                }`}
              />
              <ReadOnly label={t("field.loggerType")} value={info.loggerType.model} />
              {!mobile && (
                <>
                  <ReadOnly
                    label={t("field.loggerId")}
                    mono
                    value={
                      info.device ? (
                        info.device.id
                      ) : (
                        <span className="font-sans text-bad-text">
                          {t(ERROR_KEY.no_logger_available)}
                        </span>
                      )
                    }
                  />
                  <ReadOnly
                    label={t("field.interval")}
                    value={t("field.intervalValue", {
                      measure: info.loggerType.measureIntervalMin,
                      transmit: info.loggerType.transmitIntervalMin ?? "–",
                    })}
                  />
                  <ReadOnly
                    label={t("field.calibration")}
                    value={
                      info.device
                        ? new Date(info.device.calibrationValidUntil).toLocaleDateString(
                            lang === "de" ? "de-DE" : "en-GB",
                          )
                        : "–"
                    }
                  />
                </>
              )}
            </dl>
          </Card>
        </div>
      </div>

      <Card
        title={t(requestMode ? "request.step" : "booking.step3")}
        subtitle={t(requestMode ? "request.stepHint" : "booking.step3Hint")}
        actions={
          !requestMode &&
          offer && <Pill tone="idle">{t("offer.tariff", { tariff: offer.quote.tariffId })}</Pill>
        }
      >
        {shortLead && (
          <div
            role="note"
            className="mb-4 flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-4 text-sm"
          >
            <Timer className="mt-0.5 h-5 w-5 shrink-0 text-accent-text" aria-hidden />
            <div>
              <p className="font-semibold text-fg">{t("booking.lead.title")}</p>
              <p className="mt-1 text-fg-muted">
                {t("booking.lead.text", {
                  shortH: TARIFF.shortNotice.withinH,
                  shortPrice: formatMoney(TARIFF.shortNotice.price, lang),
                  expressH: TARIFF.express.withinH,
                  expressPrice: formatMoney(TARIFF.express.price, lang),
                  from: formatLocal(
                    new Date(quoteNow + TARIFF.shortNotice.withinH * 3_600_000).toISOString(),
                    lang,
                    orgNode(originOrgId)?.tz,
                  ),
                })}
              </p>
            </div>
          </div>
        )}
        {requestMode ? (
          <>
            <div className="flex items-start gap-3 rounded-xl border border-line bg-surface-2 p-4">
              <MessageSquareText className="mt-0.5 h-5 w-5 shrink-0 text-accent-text" aria-hidden />
              <div className="text-sm">
                <p className="font-semibold text-fg">
                  {t(direct ? "request.infoTitleTarget" : "request.infoTitle")}
                </p>
                <p className="mt-1 text-fg-muted">{t("request.infoText")}</p>
              </div>
            </div>
            {mobile ? (
              <p className="mt-4 text-sm text-fg-muted">{t("request.mobileHint")}</p>
            ) : (
              <div className="mt-6">
                <Button
                  variant="primary"
                  icon={<Send className="h-4 w-4" aria-hidden />}
                  onClick={sendRequest}
                  disabled={!draft}
                >
                  {t("request.submit")}
                </Button>
              </div>
            )}
          </>
        ) : (
          <>
            {offers.length > 0 && draft ? (
              <OfferList
                draft={draft}
                offers={offers}
                selectedId={offer?.id}
                onSelect={setOfferChoice}
              />
            ) : (
              <p className="text-sm text-fg-muted">
                {t(draft ? "offer.none" : "offer.needReadyAt")}
              </p>
            )}
            <p className="mt-3 text-xs text-fg-subtle">{t("offer.note")}</p>
            {belowTarget && (
              <p className="mt-3 text-sm text-warn-text" role="status">
                {t("booking.error.below_target")}
              </p>
            )}

            <div className="mt-6 flex flex-wrap gap-3">
              <Button
                variant="primary"
                icon={<Send className="h-4 w-4" aria-hidden />}
                onClick={() => void submit()}
                disabled={busy || (!remote && !info.device) || !offer || belowTarget}
                className={mobile ? "h-12! w-full text-base" : ""}
              >
                {busy && remote
                  ? t("booking.sending")
                  : offer
                    ? t("booking.submitPrice", { price: formatMoney(offer.quote.total, lang) })
                    : t("booking.submit")}
              </Button>
              {!mobile && (
                <Button
                  icon={<PlugZap className="h-4 w-4 text-violet-text" aria-hidden />}
                  onClick={autoBook}
                  disabled={busy || !info.device || !offer || belowTarget}
                >
                  {t("booking.auto")}
                </Button>
              )}
            </div>
            {!mobile && (
              <p className="mt-2 text-xs text-fg-subtle">
                {t("booking.autoHint", { system: study.bookingSystem })}
              </p>
            )}
          </>
        )}

        <div aria-live="polite" className="mt-4 flex flex-col gap-3">
          {result?.ok && <BookingSuccess id={result.id} logger={result.logger} mobile={mobile} />}
          {requested && (
            <div className="flex items-start gap-2 rounded-xl border border-good/40 bg-good-soft p-3 text-sm text-good-text">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <p>{t("request.sent", { id: requested })}</p>
            </div>
          )}
          {errors.length > 0 && (
            <div className="flex items-start gap-2 rounded-xl border border-bad/40 bg-bad-soft p-3 text-sm text-bad-text">
              <CircleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <ul>
                {errors.map((code) => (
                  <li key={code}>{t(ERROR_KEY[code])}</li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </Card>

      {exchange && (
        <Card
          title={t("booking.exchangeTitle")}
          subtitle="POST /api/v1/bookings"
          actions={
            <Pill tone={exchange.status === 201 ? "good" : "bad"}>
              HTTP {exchange.status || "–"}
            </Pill>
          }
        >
          <div className="grid gap-4 lg:grid-cols-2">
            <JsonBlock
              label={t("booking.exchangeRequest", { system: exchange.request.sourceSystem })}
              value={exchange.request}
            />
            <JsonBlock label={t("booking.exchangeResponse")} value={exchange.response} />
          </div>
        </Card>
      )}
    </>
  );
}

function BookingSuccess({ id, logger, mobile }: { id: string; logger: string; mobile: boolean }) {
  const { t } = useT();
  return (
    <div className="flex items-start gap-2 rounded-xl border border-good/40 bg-good-soft p-3 text-sm text-good-text">
      <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <p>
        {t("booking.success", { id, logger })}{" "}
        <Link
          href={mobile ? `/mobil/tour/${id}` : `/sendungen/${id}`}
          className="font-semibold underline"
        >
          {t(mobile ? "mobile.trackBooked" : "booking.successLink")}
        </Link>
      </p>
    </div>
  );
}
