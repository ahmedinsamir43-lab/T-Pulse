import { FlaskConical, Hospital, Plane, Truck, Warehouse } from "lucide-react";
import { Fragment } from "react";

import type { NetworkNode } from "@/engine/types";

/** Door-to-Door-Kette einer Relation: Versender → Abflughafen → Zielflughafen → Empfänger. */
export function LaneChain({
  origin,
  originAirport,
  destAirport,
  destination,
  labels,
}: {
  origin: NetworkNode;
  originAirport: NetworkNode;
  destAirport: NetworkNode;
  destination: NetworkNode;
  labels: { firstMile: string; mainLeg: string; lastMile: string };
}) {
  const OriginIcon = origin.kind === "site" ? Hospital : Warehouse;
  const stops = [
    { node: origin, icon: OriginIcon, code: origin.city },
    { node: originAirport, icon: Plane, code: originAirport.iata ?? originAirport.city },
    { node: destAirport, icon: Plane, code: destAirport.iata ?? destAirport.city },
    { node: destination, icon: FlaskConical, code: destination.city },
  ];
  const legs = [
    { label: labels.firstMile, icon: Truck },
    { label: labels.mainLeg, icon: Plane },
    { label: labels.lastMile, icon: Truck },
  ];
  return (
    // Auf schmalen Bildschirmen lässt sich die Kette seitlich schieben
    <div className="overflow-x-auto">
      <ol className="grid min-w-[30rem] grid-cols-[auto_1fr_auto_1fr_auto_1fr_auto] items-start gap-x-2">
        {stops.map((stop, index) => {
          const leg = legs[index];
          return (
            <Fragment key={stop.node.id}>
              <li className="flex w-20 flex-col items-center text-center sm:w-24">
                <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-line-strong bg-surface-2 text-accent-text">
                  <stop.icon className="h-4 w-4" aria-hidden />
                </span>
                <span className="mt-1.5 text-xs font-semibold text-fg">{stop.code}</span>
                <span className="mt-0.5 line-clamp-2 text-[11px] leading-tight text-fg-subtle">
                  {stop.node.name}
                </span>
              </li>
              {leg && (
                <li aria-hidden={false} className="flex flex-col items-center pt-2.5">
                  <span className="flex w-full items-center gap-1 text-fg-subtle">
                    <span className="h-px flex-1 bg-line-strong" />
                    <leg.icon className="h-3.5 w-3.5" aria-hidden />
                    <span className="h-px flex-1 bg-line-strong" />
                  </span>
                  <span className="mt-1 text-center text-[11px] leading-tight text-fg-muted">
                    {leg.label}
                  </span>
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
    </div>
  );
}
