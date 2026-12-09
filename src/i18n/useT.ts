"use client";

import { useCallback } from "react";

import type { L10n } from "@/engine/types";
import { useApp } from "@/store";

import { translate, type TKey, type TVars } from "./index";

/** Übersetzungsfunktionen für die aktuell gewählte Sprache. */
export function useT() {
  const lang = useApp((state) => state.lang);
  const t = useCallback((key: TKey, vars?: TVars) => translate(lang, key, vars), [lang]);
  const l = useCallback((value: L10n) => value[lang], [lang]);
  return { t, l, lang };
}
