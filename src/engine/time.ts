/**
 * Zeitzonenrechnung ohne Bibliothek (Intl). Flugpläne und Warenannahme sind in Ortszeit
 * definiert; gerechnet wird durchgehend in UTC-Millisekunden.
 */

export const MIN = 60_000;
export const HOUR = 60 * MIN;
export const DAY = 24 * HOUR;

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string): Intl.DateTimeFormat {
  let format = formatters.get(timeZone);
  if (!format) {
    format = new Intl.DateTimeFormat("en-US", {
      timeZone,
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });
    formatters.set(timeZone, format);
  }
  return format;
}

export interface LocalTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

/** Wanduhrzeit einer Zeitzone zu einem UTC-Zeitpunkt. */
export function localTime(timeZone: string, at: number): LocalTime {
  const values: Record<string, number> = {};
  for (const part of formatter(timeZone).formatToParts(new Date(at))) {
    if (part.type !== "literal") values[part.type] = Number(part.value);
  }
  return {
    year: values.year ?? 0,
    month: values.month ?? 1,
    day: values.day ?? 1,
    hour: values.hour ?? 0,
    minute: values.minute ?? 0,
  };
}

/** Abstand der Zeitzone zu UTC in Minuten (östlich positiv) zum angegebenen Zeitpunkt. */
export function tzOffsetMin(timeZone: string, at: number): number {
  const local = localTime(timeZone, at);
  const asUtc = Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute);
  return Math.round((asUtc - Math.floor(at / MIN) * MIN) / MIN);
}

/** UTC-Zeitpunkt einer Wanduhrzeit; Tagesüberläufe (z. B. day = 32) werden normalisiert. */
export function zonedToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): number {
  const guess = Date.UTC(year, month - 1, day, hour, minute);
  // Zweiter Durchlauf fängt den Wechsel zwischen Sommer- und Winterzeit ab
  const first = guess - tzOffsetMin(timeZone, guess) * MIN;
  return guess - tzOffsetMin(timeZone, first) * MIN;
}

export function parseHm(value: string): { hour: number; minute: number } {
  const [hour, minute] = value.split(":").map(Number);
  return { hour: hour ?? 0, minute: minute ?? 0 };
}

/** Zeitpunkte, an denen es in der Zeitzone hh:mm ist, ab dem Vortag von `from` für `days` Tage. */
export function dailyOccurrences(
  timeZone: string,
  hm: string,
  from: number,
  days: number,
): number[] {
  const { hour, minute } = parseHm(hm);
  const start = localTime(timeZone, from);
  const result: number[] = [];
  for (let offset = -1; offset < days; offset++) {
    result.push(zonedToUtc(timeZone, start.year, start.month, start.day + offset, hour, minute));
  }
  return result;
}

/**
 * Frühester Zeitpunkt ab `at` innerhalb eines täglichen Zeitfensters in Ortszeit.
 * Liegt `at` im Fenster, bleibt es unverändert; sonst gilt die nächste Öffnung.
 */
export function nextWithinWindow(
  timeZone: string,
  at: number,
  open: string,
  close: string,
): number {
  const local = localTime(timeZone, at);
  const from = parseHm(open);
  const to = parseHm(close);
  const opens = zonedToUtc(timeZone, local.year, local.month, local.day, from.hour, from.minute);
  const closes = zonedToUtc(timeZone, local.year, local.month, local.day, to.hour, to.minute);
  if (at < opens) return opens;
  if (at <= closes) return at;
  return zonedToUtc(timeZone, local.year, local.month, local.day + 1, from.hour, from.minute);
}
