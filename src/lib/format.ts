import type { Iso, Lang } from "@/engine/types";

const LOCALE: Record<Lang, string> = { de: "de-DE", en: "en-GB" };

/** Datum und Uhrzeit in der angegebenen Zeitzone, mit Kürzel der Zone. */
export function formatDateTime(iso: Iso, lang: Lang, timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** Zeitstempel des Audit Trails: sekundengenau in UTC. */
export function formatAuditTime(iso: Iso): string {
  return `${iso.slice(0, 10)} ${iso.slice(11, 19)} UTC`;
}

export function formatNumber(value: number, lang: Lang, digits = 0): string {
  return new Intl.NumberFormat(LOCALE[lang], {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  }).format(value);
}

/** Temperaturbereich mit echtem Minuszeichen, z. B. „2 … 8 °C“ oder „−90 … −60 °C“. */
export function formatTempRange(minC: number, maxC: number): string {
  const sign = (value: number) => (value < 0 ? `−${Math.abs(value)}` : String(value));
  return `${sign(minC)} … ${sign(maxC)} °C`;
}

/** Wert für <input type="datetime-local"> in lokaler Zeit des Browsers. */
export function toLocalInput(iso: Iso): string {
  const date = new Date(iso);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromLocalInput(value: string): Iso | null {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
