"use client";

import { Route } from "lucide-react";
import { useState } from "react";

import { Card } from "@/components/ui/Card";
import { HQ_ROUTES } from "@/data/hqRoutes";
import { getNode, HQ_NODE_ID } from "@/data/network";
import { useT } from "@/i18n/useT";
import { formatNumber } from "@/lib/format";

import type { LivePoint } from "./leaflet";
import { NetworkMap, ROUTE_STYLE, type MapView } from "./NetworkMap";

/**
 * Karte mit der Zentrale Frankfurt und den Straßenrouten zum Frankfurter Flughafen; in der Weltansicht
 * zusätzlich die Relationen und die aktuellen Positionen der Sendungen.
 */
export function NetworkPanel({
  initialView = "rheinMain",
  live,
}: {
  initialView?: MapView;
  live?: LivePoint[];
}) {
  const { t, lang } = useT();
  const [view, setView] = useState<MapView>(initialView);
  const [activeRouteId, setActiveRouteId] = useState<string | undefined>(undefined);
  const hq = getNode(HQ_NODE_ID);

  return (
    <Card
      title={t("map.title")}
      subtitle={`${hq.name} · ${hq.address}`}
      padded={false}
      actions={
        <div
          role="radiogroup"
          aria-label={t("map.view")}
          className="flex rounded-xl border border-line bg-surface-2 p-0.5"
        >
          {(["rheinMain", "world"] as const).map((option) => (
            <button
              key={option}
              type="button"
              role="radio"
              aria-checked={view === option}
              onClick={() => setView(option)}
              className={`h-8 rounded-[10px] px-3 text-xs font-semibold transition ${
                view === option ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
              }`}
            >
              {t(option === "rheinMain" ? "map.viewRheinMain" : "map.viewWorld")}
            </button>
          ))}
        </div>
      }
    >
      <div className="grid lg:grid-cols-[minmax(0,1fr)_20rem]">
        <NetworkMap
          view={view}
          activeRouteId={activeRouteId}
          hqLabel={t("map.hqLabel")}
          live={live}
          className="h-[26rem] rounded-bl-2xl max-lg:rounded-none lg:h-full lg:min-h-[28rem]"
        />
        <div className="border-t border-line p-4 lg:border-l lg:border-t-0">
          <h3 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">
            <Route className="h-3.5 w-3.5" aria-hidden />
            {t("map.routesTitle")}
          </h3>
          <ul className="mt-3 flex flex-col gap-2">
            {HQ_ROUTES.map((route) => {
              const style = ROUTE_STYLE[route.id];
              const active = route.id === activeRouteId;
              return (
                <li key={route.id}>
                  <button
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setActiveRouteId(active ? undefined : route.id);
                      setView("rheinMain");
                    }}
                    className={`w-full rounded-xl border px-3 py-2.5 text-left transition ${
                      active
                        ? "border-accent bg-accent-soft"
                        : "border-line bg-surface-2 hover:border-line-strong"
                    }`}
                  >
                    <span className="flex items-center gap-2 text-xs font-semibold text-fg">
                      <svg width="26" height="6" aria-hidden>
                        <line
                          x1="1"
                          y1="3"
                          x2="25"
                          y2="3"
                          stroke={style?.color}
                          strokeWidth="3"
                          strokeLinecap="round"
                          strokeDasharray={style?.dash ? "5 5" : undefined}
                        />
                      </svg>
                      {getNode(route.toNodeId).name.replace("Flughafen Frankfurt · ", "FRA · ")}
                    </span>
                    <span className="mt-1 block text-xs text-fg-muted">{route.via}</span>
                    <span className="mt-1 block font-mono text-xs text-fg">
                      {formatNumber(route.distanceKm, lang, 1)} km · {route.freeFlowMin} min
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
          <p className="mt-3 text-xs leading-relaxed text-fg-subtle">{t("map.routesNote")}</p>
        </div>
      </div>
    </Card>
  );
}
