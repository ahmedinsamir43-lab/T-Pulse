"use client";

import { Coins, Lock, Repeat, Target, TrendingUp, Wallet } from "lucide-react";
import { useMemo } from "react";

import { AgreementTable } from "@/components/costing/AgreementTable";
import { CustomerTable } from "@/components/costing/CustomerTable";
import { Calculator } from "@/components/costing/Calculator";
import { ConfirmationList } from "@/components/costing/ConfirmationList";
import { CostStructure } from "@/components/costing/CostStructure";
import { EconomicsTable } from "@/components/costing/EconomicsTable";
import { RequestInbox } from "@/components/costing/RequestInbox";
import { TargetControl } from "@/components/costing/TargetControl";
import { TariffTable } from "@/components/costing/TariffTable";
import { Card } from "@/components/ui/Card";
import { Kpi } from "@/components/ui/Kpi";
import { Pill } from "@/components/ui/Pill";
import { TARIFF } from "@/data/tariff";
import { portfolioEconomics } from "@/engine/costing";
import { can } from "@/engine/rbac";
import { useT } from "@/i18n/useT";
import { formatMoney, formatMoneyDelta, formatNumber } from "@/lib/format";
import { useApp } from "@/store";
import { useVisibleShipments } from "@/store/selectors";

/**
 * Kalkulation der Leitstelle: Anfragen der Kunden kalkulieren und freigeben,
 * Wirtschaftlichkeit aller Transporte, Preisvereinbarungen, Kostenstruktur,
 * Transportkalkulator und die Tarifgrundlagen, aus denen jede Position entsteht.
 */
export default function CostingPage() {
  const { t, lang } = useT();
  const role = useApp((state) => state.session.role);
  const targetPct = useApp((state) => state.targetMarginPct);
  const shipments = useVisibleShipments();
  const openRequests = useApp(
    (state) => state.requests.filter((item) => item.status === "open").length,
  );
  const unconfirmed = shipments.filter((item) => item.status === "unconfirmed").length;
  const portfolio = useMemo(() => portfolioEconomics(shipments, targetPct), [shipments, targetPct]);
  const share = (value: number) => formatNumber(value, lang, 1);

  if (!can(role, "cost.view")) {
    return (
      <Card>
        <div className="flex items-start gap-3">
          <Lock className="mt-0.5 h-5 w-5 shrink-0 text-warn-text" aria-hidden />
          <div>
            <h1 className="text-sm font-semibold">{t("costing.forbiddenTitle")}</h1>
            <p className="mt-1 text-sm text-fg-muted">{t("costing.forbiddenText")}</p>
          </div>
        </div>
      </Card>
    );
  }

  const count = portfolio.rows.length;
  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">{t("costing.title")}</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">{t("costing.subtitle")}</p>
        </div>
        <TargetControl />
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Kpi
          label={t("costing.col.revenue")}
          value={formatMoney(portfolio.revenue, lang)}
          hint={t("kpi.spendHint", { count })}
          icon={<Wallet className="h-4 w-4" aria-hidden />}
        />
        <Kpi
          label={t("price.cost")}
          value={formatMoney(portfolio.cost, lang)}
          hint={t("costing.shareOfRevenue", {
            pct: `${share(portfolio.revenue > 0 ? (portfolio.cost / portfolio.revenue) * 100 : 0)} %`,
          })}
          icon={<Coins className="h-4 w-4" aria-hidden />}
        />
        <Kpi
          label={t("price.margin")}
          value={formatMoney(portfolio.margin, lang)}
          hint={t("costing.kpi.marginHint", { pct: share(portfolio.marginPct), target: targetPct })}
          icon={<TrendingUp className="h-4 w-4 text-accent-text" aria-hidden />}
        />
        <Kpi
          label={t("costing.kpi.changes")}
          value={formatMoneyDelta(portfolio.changes.revenue, lang)}
          hint={
            portfolio.changes.count > 0
              ? t("costing.kpi.changesHint", {
                  count: portfolio.changes.count,
                  cost: formatMoneyDelta(portfolio.changes.cost, lang),
                })
              : t("costing.kpi.changesNone")
          }
          icon={<Repeat className="h-4 w-4" aria-hidden />}
        />
        <Kpi
          label={t("costing.kpi.below", { target: targetPct })}
          value={portfolio.belowTarget}
          hint={t(portfolio.belowTarget > 0 ? "costing.kpi.belowHint" : "costing.kpi.belowNone", {
            count,
          })}
          icon={
            <Target
              className={`h-4 w-4 ${portfolio.belowTarget > 0 ? "text-warn-text" : "text-good-text"}`}
              aria-hidden
            />
          }
        />
      </div>

      <Card
        title={t("request.inbox")}
        subtitle={t("request.inboxHint", { pct: targetPct })}
        actions={
          openRequests > 0 && (
            <Pill tone="accent">{t("request.openCount", { count: openRequests })}</Pill>
          )
        }
      >
        <RequestInbox targetPct={targetPct} />
      </Card>

      {/* Nur sichtbar, solange eine Buchung wartet: so bleibt die Seite überschaubar */}
      {unconfirmed > 0 && (
        <div id="bestaetigung" className="scroll-mt-48">
          <Card
            title={t("confirm.title")}
            subtitle={t("confirm.subtitle")}
            actions={<Pill tone="warn">{t("request.openCount", { count: unconfirmed })}</Pill>}
          >
            <ConfirmationList shipments={shipments} targetPct={targetPct} />
          </Card>
        </div>
      )}

      <Card
        title={t("costing.shipments.title")}
        subtitle={
          portfolio.cancelled > 0
            ? t("costing.shipments.subtitleCancelled", { count: portfolio.cancelled })
            : t("costing.shipments.subtitle")
        }
        padded={false}
      >
        <EconomicsTable portfolio={portfolio} shipments={shipments} targetPct={targetPct} />
      </Card>

      <Card title={t("customer.title")} subtitle={t("customer.subtitle")} padded={false}>
        <CustomerTable shipments={shipments} />
      </Card>

      <Card title={t("agreement.title")} subtitle={t("agreement.subtitle")} padded={false}>
        <AgreementTable shipments={shipments} targetPct={targetPct} />
      </Card>

      {count > 0 && (
        <Card
          title={t("costing.structure.title")}
          subtitle={t("costing.structure.subtitle")}
          padded={false}
        >
          <CostStructure
            groups={portfolio.groups}
            revenue={portfolio.revenue}
            cost={portfolio.cost}
          />
        </Card>
      )}

      <Card title={t("costing.calc.title")} subtitle={t("costing.calc.subtitle")}>
        <Calculator targetPct={targetPct} />
      </Card>

      <Card
        title={t("tariff.title")}
        subtitle={t("tariff.subtitle", { tariff: TARIFF.id })}
        padded={false}
      >
        <TariffTable />
      </Card>
    </div>
  );
}
