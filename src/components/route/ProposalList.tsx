"use client";

import { Check, Sparkles } from "lucide-react";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Pill } from "@/components/ui/Pill";
import { getService, hubNode } from "@/data/flights";
import { orgNode } from "@/data/network";
import { economics } from "@/engine/costing";
import { proposalCharge } from "@/engine/offers";
import { currentTotal } from "@/engine/pricing";
import { routeSummary } from "@/engine/routing";
import type { Proposal, Shipment } from "@/engine/types";
import { useT } from "@/i18n/useT";
import {
  formatDuration,
  formatLocal,
  formatMoney,
  formatMoneyDelta,
  formatNumber,
} from "@/lib/format";
import { RISK_KEY, RISK_TONE, TAG_KEY } from "@/lib/labels";
import { useApp } from "@/store";

/**
 * Handlungsoptionen der Engine. Die Leitstelle übernimmt eine Option mit Begründung;
 * erst dann ändert sich der Planstand. Trägt der Preis Einstandskosten (Leitstelle), steht
 * je Option auch, was sie im Einstand kostet und welcher Deckungsbeitrag danach bleibt.
 */
export function ProposalList({
  shipment,
  proposals,
  canDecide,
}: {
  shipment: Shipment;
  proposals: Proposal[];
  canDecide: boolean;
}) {
  const { t, lang } = useT();
  const accept = useApp((state) => state.acceptProposal);
  const targetPct = useApp((state) => state.targetMarginPct);
  const booked = shipment.price?.cost === undefined ? undefined : currentTotal(shipment.price);
  const [selected, setSelected] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const origin = orgNode(shipment.originOrgId);
  const destination = orgNode(shipment.destOrgId);
  const originalEta = shipment.route?.originalEta;
  // Flüge des aktuellen Plans; angezeigt wird der Abflug des ersten geänderten Flugs
  const current = new Set(
    (shipment.route?.itinerary.flights ?? []).map((flight) => flight.serviceId + flight.dep),
  );

  if (proposals.length === 0) {
    return <p className="text-sm text-bad-text">{t("proposal.none")}</p>;
  }

  const delta = (eta: string): string => {
    if (!originalEta) return "";
    const minutes = Math.round((new Date(eta).getTime() - new Date(originalEta).getTime()) / 60000);
    if (minutes === 0) return t("proposal.sameEta");
    return t(minutes > 0 ? "proposal.later" : "proposal.earlier", {
      duration: formatDuration(Math.abs(minutes), lang),
    });
  };

  const row = "flex items-baseline justify-between gap-3 text-sm";
  return (
    <div className="flex flex-col gap-4">
      <ul className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        {proposals.map((proposal, index) => {
          const recommended = index === 0 && proposal.plan.risk === "ok";
          const isSelected = selected === proposal.id;
          const firstFlight = proposal.itinerary.flights.find(
            (flight) => !current.has(flight.serviceId + flight.dep),
          );
          const charge = proposalCharge(shipment, proposal, proposal.pickupAt);
          const after =
            booked && charge
              ? economics(booked.total + charge.total, booked.cost + (charge.cost ?? 0), targetPct)
              : undefined;
          return (
            <li
              key={proposal.id}
              className={`flex flex-col rounded-2xl border p-4 ${
                isSelected ? "border-accent bg-accent-soft" : "border-line bg-surface-2"
              }`}
            >
              <div className="flex flex-wrap items-center gap-1.5">
                {recommended && (
                  <Pill tone="accent" icon={<Sparkles className="h-3 w-3" aria-hidden />}>
                    {t("proposal.recommended")}
                  </Pill>
                )}
                {proposal.tags.map((tag) => (
                  <Pill key={tag} tone={tag === "reicing" ? "cold" : "idle"}>
                    {t(TAG_KEY[tag])}
                  </Pill>
                ))}
              </div>
              <p className="mt-3 text-sm font-semibold leading-snug text-fg">
                {routeSummary(shipment, proposal.itinerary, t("route.step.reicing"))}
              </p>
              <dl className="mt-3 flex flex-1 flex-col gap-1.5">
                <div className={row}>
                  <dt className="text-fg-subtle">{t("proposal.flights")}</dt>
                  <dd className="text-right">
                    <span className="block font-mono text-[13px] text-fg">
                      {proposal.itinerary.flights
                        .map((flight) => getService(flight.serviceId).flightNo)
                        .join(" · ")}
                    </span>
                    {firstFlight && (
                      <span className="block text-xs text-fg-subtle">
                        {t("proposal.departure", {
                          time: formatLocal(
                            firstFlight.dep,
                            lang,
                            hubNode(getService(firstFlight.serviceId).fromIata).tz,
                          ),
                        })}
                      </span>
                    )}
                  </dd>
                </div>
                {proposal.tags.includes("later_pickup") && (
                  <div className={row}>
                    <dt className="text-fg-subtle">{t("proposal.pickup")}</dt>
                    <dd className="text-right font-mono text-[13px] text-fg">
                      {formatLocal(proposal.pickupAt, lang, origin?.tz)}
                    </dd>
                  </div>
                )}
                <div className={row}>
                  <dt className="text-fg-subtle">{t("proposal.eta")}</dt>
                  <dd className="text-right">
                    <span className="block font-mono text-[13px] text-fg">
                      {proposal.plan.eta && formatLocal(proposal.plan.eta, lang, destination?.tz)}
                    </span>
                    <span className="block text-xs text-fg-subtle">
                      {proposal.plan.eta && delta(proposal.plan.eta)}
                    </span>
                  </dd>
                </div>
                <div className={row}>
                  <dt className="text-fg-subtle">{t("proposal.margin")}</dt>
                  <dd className="text-right font-mono text-[13px] text-fg">
                    {formatDuration(proposal.plan.holdMarginMin ?? 0, lang)}
                  </dd>
                </div>
                {charge && (
                  <div className={row}>
                    <dt className="text-fg-subtle">
                      {t(after ? "proposal.customerPrice" : "proposal.cost")}
                    </dt>
                    <dd
                      className={`text-right font-mono text-[13px] font-semibold ${
                        charge.total > 0 ? "text-warn-text" : "text-good-text"
                      }`}
                    >
                      {charge.total === 0
                        ? t("proposal.costNone")
                        : formatMoneyDelta(charge.total, lang)}
                    </dd>
                  </div>
                )}
                {charge && after && (
                  <>
                    <div className={row}>
                      <dt className="text-fg-subtle">{t("proposal.ownCost")}</dt>
                      <dd className="text-right font-mono text-[13px] text-fg">
                        {formatMoneyDelta(charge.cost ?? 0, lang)}
                      </dd>
                    </div>
                    <div className={row}>
                      <dt className="text-fg-subtle">{t("proposal.marginAfter")}</dt>
                      <dd
                        className={`text-right font-mono text-[13px] ${
                          after.meetsTarget ? "text-fg" : "font-semibold text-warn-text"
                        }`}
                      >
                        {formatMoney(after.margin, lang)} · {formatNumber(after.marginPct, lang, 1)}{" "}
                        %
                      </dd>
                    </div>
                  </>
                )}
              </dl>
              <div className="mt-3 flex items-center justify-between gap-2">
                <Pill tone={RISK_TONE[proposal.plan.risk]}>{t(RISK_KEY[proposal.plan.risk])}</Pill>
                {canDecide && !isSelected && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelected(proposal.id);
                      setReason("");
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-accent-text hover:bg-accent-soft"
                  >
                    {t("proposal.accept")}
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {canDecide && selected && (
        <div className="rounded-2xl border border-accent bg-surface-2 p-4">
          <Field label={t("proposal.reason")} htmlFor="reroute-reason">
            <textarea
              id="reroute-reason"
              rows={2}
              value={reason}
              onChange={(event) => setReason(event.target.value)}
              className="w-full rounded-xl border border-line-strong bg-surface p-3 text-sm text-fg"
            />
          </Field>
          <div className="mt-3 flex gap-3">
            <Button
              variant="primary"
              icon={<Check className="h-4 w-4" aria-hidden />}
              disabled={reason.trim().length < 10}
              onClick={() => {
                if (accept(shipment.id, selected, reason)) {
                  setSelected(null);
                  setReason("");
                }
              }}
            >
              {t("proposal.confirm")}
            </Button>
            <Button variant="ghost" onClick={() => setSelected(null)}>
              {t("proposal.abort")}
            </Button>
          </div>
        </div>
      )}
      {!canDecide && <p className="text-xs text-fg-subtle">{t("proposal.readOnly")}</p>}
    </div>
  );
}
