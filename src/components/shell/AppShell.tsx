"use client";

import { Eye, Lock } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";

import { actorLabel } from "@/engine/rbac";
import type { Role } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";
import { useSimDriver } from "@/store/driver";

import { Header } from "./Header";

const SCOPE: Record<Role, TKey> = {
  site: "scope.site",
  sponsor: "scope.sponsor",
  control: "scope.control",
};

/** Lädt den gespeicherten Zustand aus dem Browser, bevor Inhalte erscheinen. */
function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void Promise.resolve(useApp.persist.rehydrate()).then(() => {
      if (cancelled) return;
      useApp.getState().ensureSeeded();
      setHydrated(true);
    });
    return () => {
      cancelled = true;
    };
  }, []);
  return hydrated;
}

export function AppShell({ children }: { children: ReactNode }) {
  const hydrated = useHydrated();
  useSimDriver(hydrated);
  const { t, lang } = useT();
  const session = useApp((state) => state.session);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6">
        {hydrated ? (
          <>
            <p className="no-print mb-5 flex flex-wrap items-center gap-x-2 gap-y-1 rounded-xl border border-line bg-surface px-4 py-2.5 text-xs text-fg-muted">
              {session.role === "control" ? (
                <Eye className="h-3.5 w-3.5 text-accent-text" aria-hidden />
              ) : (
                <Lock className="h-3.5 w-3.5 text-accent-text" aria-hidden />
              )}
              <span className="font-semibold text-fg">{actorLabel(session)}</span>
              <span aria-hidden>·</span>
              <span>{t(SCOPE[session.role])}</span>
            </p>
            {children}
          </>
        ) : (
          <div className="h-64 animate-pulse rounded-2xl border border-line bg-surface" aria-busy />
        )}
      </main>
      <footer className="no-print border-t border-line px-4 py-4 text-center text-xs text-fg-subtle sm:px-6">
        {t("shell.footer")}
      </footer>
    </>
  );
}
