/**
 * Auftragseingang der Handy-App im Arbeitsspeicher des Servers.
 *
 * Die App legt Buchungsaufträge ab, die Leitstelle holt sie ab, bucht und meldet das Ergebnis.
 * Ausgelegt auf eine Instanz; nach einem Neustart ist der Eingang leer. Für den Produktivbetrieb
 * gehört an diese Stelle eine Datenbank mit Anmeldung der Nutzer.
 */
import type {
  MobileOrder,
  MobileOrderResult,
  MobileOrderStatus,
} from "@/integrations/mobileOrders";

interface Entry {
  order: MobileOrder;
  receivedAt: number;
  result?: MobileOrderResult;
}

const MAX_ENTRIES = 200;
/** Aufträge und Ergebnisse verfallen nach dieser Zeit. */
const TTL_MS = 15 * 60_000;

// Next.js lädt Module im Entwicklungsmodus mehrfach; der Eingang hängt deshalb an globalThis.
const holder = globalThis as typeof globalThis & { __coldchainOrders?: Map<string, Entry> };
const inbox: Map<string, Entry> = (holder.__coldchainOrders ??= new Map());

function prune(now: number): void {
  for (const [id, entry] of inbox) {
    if (now - entry.receivedAt > TTL_MS) inbox.delete(id);
  }
}

/** Nimmt einen Auftrag an. Dieselbe Auftragskennung wird nicht doppelt aufgenommen. */
export function submitOrder(order: MobileOrder, now = Date.now()): "accepted" | "known" | "full" {
  prune(now);
  if (inbox.has(order.orderId)) return "known";
  if (inbox.size >= MAX_ENTRIES) return "full";
  inbox.set(order.orderId, { order, receivedAt: now });
  return "accepted";
}

export function pendingOrders(now = Date.now()): MobileOrder[] {
  prune(now);
  return [...inbox.values()].filter((entry) => !entry.result).map((entry) => entry.order);
}

/** Trägt das Ergebnis der Leitstelle ein; das erste Ergebnis gilt. */
export function resolveOrder(orderId: string, result: MobileOrderResult): boolean {
  const entry = inbox.get(orderId);
  if (!entry) return false;
  entry.result ??= result;
  return true;
}

export function orderStatus(orderId: string, now = Date.now()): MobileOrderStatus | undefined {
  prune(now);
  const entry = inbox.get(orderId);
  if (!entry) return undefined;
  return entry.result
    ? { orderId, status: "done", result: entry.result }
    : { orderId, status: "pending" };
}

export function clearOrders(): void {
  inbox.clear();
}
