"use client";

import { Fragment } from "react";

import { LOGGER_TYPES, PACKAGING } from "@/data/equipment";
import { type Rate, TARIFF } from "@/data/tariff";
import type { PriceGroup } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { formatMoney, formatNumber } from "@/lib/format";
import { GROUP_KEY, GROUP_ORDER } from "@/lib/priceText";

interface Row {
  key: string;
  group: PriceGroup;
  item: string;
  rule: string;
  /** Pauschale: Preis und Einstand; sonst Einstand als Anteil des Preises */
  rate?: Rate;
  costShare?: number;
}

/**
 * Tarifgrundlagen: die Sätze, aus denen jede Preisposition entsteht, mit dem angenommenen
 * Einstand. Zusammen mit dem Rechenweg an den Positionen lässt sich jeder Betrag einer
 * Kalkulation nachrechnen.
 */
export function TariffTable() {
  const { t, l, lang } = useT();
  const money = (value: number) => formatMoney(value, lang);
  const flat = (key: string, group: PriceGroup, item: TKey, rule: TKey, rate: Rate): Row => ({
    key,
    group,
    item: t(item),
    rule: t(rule),
    rate,
  });

  const rows: Row[] = [
    ...PACKAGING.flatMap((item): Row[] => {
      const rate = TARIFF.packaging[item.id];
      return rate
        ? [
            {
              key: item.id,
              group: "equipment",
              item: l(item.name),
              rule: t("tariff.rule.perShipment"),
              rate,
            },
          ]
        : [];
    }),
    ...LOGGER_TYPES.flatMap((item): Row[] => {
      const rate = TARIFF.logger[item.id];
      return rate
        ? [
            {
              key: item.id,
              group: "equipment",
              item: t("tariff.logger", { model: item.model }),
              rule: t("tariff.rule.perShipment"),
              rate,
            },
          ]
        : [];
    }),
    {
      key: "road",
      group: "road",
      item: t("tariff.road"),
      rule: t("tariff.rule.road", {
        base: money(TARIFF.road.base),
        rate: money(TARIFF.road.perKm),
        min: money(TARIFF.road.min),
      }),
      costShare: TARIFF.road.costShare,
    },
    flat("night", "road", "price.line.night_pickup", "tariff.rule.perPickup", TARIFF.nightPickup),
    flat(
      "weekend",
      "road",
      "price.line.weekend_pickup",
      "tariff.rule.perPickup",
      TARIFF.weekendPickup,
    ),
    ...TARIFF.air.bands.map((band, index): Row => {
      const previous = TARIFF.air.bands[index - 1];
      return {
        key: `air-${index}`,
        group: "air",
        item: Number.isFinite(band.maxKm)
          ? t("tariff.airUpTo", { km: formatNumber(band.maxKm, lang) })
          : t("tariff.airOver", { km: formatNumber(previous?.maxKm ?? 0, lang) }),
        rule: t("tariff.rule.air", { rate: money(band.perKg), min: money(band.min) }),
        costShare: TARIFF.air.costShare,
      };
    }),
    {
      key: "fuel",
      group: "air",
      item: t("tariff.fuel"),
      rule: t("tariff.rule.fuel", { rate: money(TARIFF.fuelSecurity.perKg) }),
      costShare: TARIFF.fuelSecurity.costShare,
    },
    flat("dg", "air", "tariff.dg", "tariff.rule.perFlight", TARIFF.dryIceDg),
    flat("export", "handling", "tariff.export", "tariff.rule.perOrigin", TARIFF.exportHandling),
    flat("transfer", "handling", "tariff.transfer", "tariff.rule.perTransfer", TARIFF.transfer),
    flat(
      "reicing-pcm",
      "handling",
      "tariff.reicingPcm",
      "tariff.rule.perEvent",
      TARIFF.reicing.pcm,
    ),
    flat(
      "reicing-ice",
      "handling",
      "tariff.reicingDryIce",
      "tariff.rule.perEvent",
      TARIFF.reicing.dry_ice,
    ),
    flat(
      "import",
      "handling",
      "tariff.import",
      "tariff.rule.perDestination",
      TARIFF.importClearance,
    ),
    flat(
      "monitoring",
      "service",
      "price.line.monitoring",
      "tariff.rule.perShipment",
      TARIFF.monitoring,
    ),
    flat(
      "short_notice",
      "service",
      "price.line.short_notice",
      "tariff.rule.perShipment",
      TARIFF.shortNotice,
    ),
    flat("express", "service", "price.line.express", "tariff.rule.perShipment", TARIFF.express),
    flat(
      "rebooking",
      "service",
      "tariff.rebooking",
      "tariff.rule.perChangedFlight",
      TARIFF.rebooking,
    ),
  ];

  const head = "px-4 py-2.5 text-xs font-medium text-fg-subtle";
  const num = "whitespace-nowrap px-4 py-2.5 text-right font-mono text-[13px]";
  const share = (value: number) => `${formatNumber(value, lang, 0)} %`;

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] border-collapse">
        <thead>
          <tr className="border-b border-line">
            <th scope="col" className={`${head} text-left`}>
              {t("price.col.item")}
            </th>
            <th scope="col" className={`${head} text-left`}>
              {t("tariff.col.rule")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("price.col.amount")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("price.col.cost")}
            </th>
            <th scope="col" className={`${head} text-right`}>
              {t("costing.col.marginPct")}
            </th>
          </tr>
        </thead>
        <tbody>
          {GROUP_ORDER.map((group) => (
            <Fragment key={group}>
              <tr className="bg-surface-2">
                <th
                  scope="colgroup"
                  colSpan={5}
                  className="px-4 py-2 text-left text-[11px] font-semibold uppercase tracking-wide text-fg-subtle"
                >
                  {t(GROUP_KEY[group])}
                </th>
              </tr>
              {rows
                .filter((row) => row.group === group)
                .map((row) => {
                  const marginPct = row.rate
                    ? ((row.rate.price - row.rate.cost) / row.rate.price) * 100
                    : (1 - (row.costShare ?? 0)) * 100;
                  return (
                    <tr key={row.key} className="border-b border-line">
                      <th scope="row" className="px-4 py-2.5 text-left text-sm font-normal text-fg">
                        {row.item}
                      </th>
                      <td className="px-4 py-2.5 text-sm text-fg-muted">{row.rule}</td>
                      <td className={`${num} text-fg`}>
                        {row.rate ? money(row.rate.price) : t("tariff.byRule")}
                      </td>
                      <td className={`${num} text-fg-muted`}>
                        {row.rate
                          ? money(row.rate.cost)
                          : t("tariff.costShare", { pct: share((row.costShare ?? 0) * 100) })}
                      </td>
                      <td className={`${num} text-fg-muted`}>{share(marginPct)}</td>
                    </tr>
                  );
                })}
            </Fragment>
          ))}
        </tbody>
      </table>
    </div>
  );
}
