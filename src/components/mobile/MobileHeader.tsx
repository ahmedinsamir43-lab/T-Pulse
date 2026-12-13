"use client";

import Link from "next/link";

import { Logo } from "@/components/shell/Logo";
import { ThemeToggle } from "@/components/shell/ThemeToggle";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";

/** Kopf der Handy-App: Marke, Sprache und Design; keine Navigation in die Leitstelle. */
export function MobileHeader() {
  const { t, lang } = useT();
  const setLang = useApp((state) => state.setLang);
  return (
    <header className="no-print border-b border-line bg-surface">
      <div className="mx-auto flex max-w-xl items-center justify-between gap-3 px-4 py-3">
        <Link href="/mobil" className="flex min-w-0 items-center gap-2.5">
          <Logo className="h-9 w-9 shrink-0" />
          <span className="flex min-w-0 flex-col leading-tight">
            <span className="whitespace-nowrap text-base font-bold tracking-tight text-fg min-[380px]:text-lg">
              ColdChain <span className="text-accent-text">Control</span>
            </span>
            <span className="text-[11px] font-medium tracking-wide text-fg-muted">
              {t("mobile.app")}
            </span>
          </span>
        </Link>
        <div className="flex shrink-0 items-center gap-2">
          <div
            role="radiogroup"
            aria-label={t("shell.language")}
            className="flex rounded-xl border border-line bg-surface-2 p-0.5"
          >
            {(["de", "en"] as const).map((code) => (
              <button
                key={code}
                type="button"
                role="radio"
                aria-checked={lang === code}
                onClick={() => setLang(code)}
                className={`h-8 rounded-[10px] px-2.5 text-xs font-semibold uppercase transition ${
                  lang === code ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
                }`}
              >
                {code}
              </button>
            ))}
          </div>
          <ThemeToggle />
        </div>
      </div>
    </header>
  );
}
