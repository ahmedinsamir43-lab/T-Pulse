/**
 * Veröffentlichter Stand der Sendungsverfolgung im Arbeitsspeicher des Servers.
 *
 * Die Leitstelle meldet die Sichten ihrer Sendungen, die Tracking-App liest sie über die
 * Buchungsnummer. Ausgelegt auf eine Instanz; nach einem Neustart ist der Stand leer, bis die
 * Leitstelle wieder meldet. Für den Produktivbetrieb gehört an diese Stelle eine Datenbank.
 */
import type { TrackingView } from "@/engine/tracking";
import type { Iso } from "@/engine/types";

interface Published {
  views: Map<string, TrackingView>;
  publishedAt: Iso | null;
  asOf: Iso | null;
}

/** Älter als dies gilt die Leitstelle als nicht verbunden. */
export const LIVE_WINDOW_MS = 15_000;

// Next.js lädt Module im Entwicklungsmodus mehrfach; der Stand hängt deshalb an globalThis.
const holder = globalThis as typeof globalThis & { __coldchainTracking?: Published };
const store: Published = (holder.__coldchainTracking ??= {
  views: new Map(),
  publishedAt: null,
  asOf: null,
});

/** Ersetzt den veröffentlichten Stand vollständig. */
export function replaceViews(
  views: readonly TrackingView[],
  publishedAt: Iso,
  asOf: Iso = publishedAt,
): number {
  store.views = new Map(views.map((view) => [view.bookingNumber, view]));
  store.publishedAt = publishedAt;
  store.asOf = asOf;
  return store.views.size;
}

/** Ob eine Leitstelle laufend meldet, und mit welcher Zeit sie rechnet. */
export function publishStatus(now = Date.now()): {
  live: boolean;
  asOf: Iso | null;
  ageMs: number | null;
  shipments: number;
} {
  const ageMs = store.publishedAt ? Math.max(0, now - new Date(store.publishedAt).getTime()) : null;
  return {
    live: ageMs !== null && ageMs <= LIVE_WINDOW_MS,
    asOf: store.asOf,
    ageMs,
    shipments: store.views.size,
  };
}

export function getView(
  bookingNumber: string,
): { view: TrackingView; publishedAt: Iso } | undefined {
  const view = store.views.get(bookingNumber);
  return view && store.publishedAt ? { view, publishedAt: store.publishedAt } : undefined;
}

export function clearViews(): void {
  store.views = new Map();
  store.publishedAt = null;
  store.asOf = null;
}
