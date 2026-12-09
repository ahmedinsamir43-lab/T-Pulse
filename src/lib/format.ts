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

/** Kompakte Ortszeit für Zeitpläne, z. B. „10.12., 06:45 MEZ“. */
export function formatLocal(iso: Iso, lang: Lang, timeZone = "Europe/Berlin"): string {
  return new Intl.DateTimeFormat(LOCALE[lang], {
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    timeZone,
    timeZoneName: "short",
  }).format(new Date(iso));
}

/** Dauer in Minuten als „45 min“, „27 h 35 min“ oder ab drei Tagen „3 T 18 h“. */
export function formatDuration(totalMin: number, lang: Lang): string {
  const minutes = Math.abs(Math.round(totalMin));
  const sign = totalMin < 0 ? "−" : "";
  if (minutes < 60) return `${sign}${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours >= 72) {
    const days = Math.floor(hours / 24);
    const dayUnit = lang === "de" ? "T" : "d";
    return `${sign}${days} ${dayUnit}${hours % 24 ? ` ${hours % 24} h` : ""}`;
  }
  return `${sign}${hours} h${rest ? ` ${rest} min` : ""}`;
}

/** Geldbetrag, z. B. „1.496,13 €“. */
export function formatMoney(value: number, lang: Lang, currency = "EUR"): string {
  return new Intl.NumberFormat(LOCALE[lang], { style: "currency", currency }).format(value);
}

/** Mehr- oder Minderbetrag mit Vorzeichen, z. B. „+185,00 €“ oder „−40,00 €“. */
export function formatMoneyDelta(value: number, lang: Lang, currency = "EUR"): string {
  const amount = formatMoney(Math.abs(value), lang, currency);
  if (value === 0) return `±${amount}`;
  return `${value > 0 ? "+" : "−"}${amount}`;
}
