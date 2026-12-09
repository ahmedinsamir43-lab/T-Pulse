import type { L10n, Lang } from "@/engine/types";

import { de } from "./de";
import { en } from "./en";

export type TKey = keyof typeof de;
export type TVars = Record<string, string | number>;

const DICTIONARIES: Record<Lang, Record<TKey, string>> = { de, en };

/** Übersetzt einen Schlüssel; Platzhalter in der Form {name}. */
export function translate(lang: Lang, key: TKey, vars?: TVars): string {
  const text = DICTIONARIES[lang][key];
  if (!vars) return text;
  return text.replace(/\{(\w+)\}/g, (match, name: string) =>
    name in vars ? String(vars[name]) : match,
  );
}

export function localized(lang: Lang, value: L10n): string {
  return value[lang];
}
