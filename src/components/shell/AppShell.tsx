"use client";

import { Eye, Lock } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { useLeitstelleStatus } from "@/components/mobile/leitstelle";
import { MobileHeader } from "@/components/mobile/MobileHeader";
import { MobileNav } from "@/components/mobile/MobileNav";
import { actorLabel } from "@/engine/rbac";
import type { Role } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";
import { useSimDriver } from "@/store/driver";
import { useLeitstelleSync } from "@/store/leitstelleSync";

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
  const pathname = usePathname();
  // Die Handy-App ist eine eigene, schlanke Oberfläche: verfolgen und buchen, sonst nichts
  const mobile = pathname === "/mobil" || pathname.startsWith("/mobil/");
  useSimDriver(hydrated);
  // Die Hauptanwendung ist das führende System, die Handy-App ihr Gegenstück
  useLeitstelleSync(hydrated && !mobile);
  useLeitstelleStatus(hydrated && mobile);
  const { t, lang } = useT();
  const session = useApp((state) => state.session);

  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);

  if (mobile) {
    return (
      <>
        <MobileHeader />
        <main className="mx-auto w-full max-w-xl flex-1 px-4 py-4">
          {hydrated ? (
            children
          ) : (
            <div
              className="h-64 animate-pulse rounded-2xl border border-line bg-surface"
              aria-busy
            />
          )}
        </main>
        <footer className="px-4 py-4 text-center text-xs text-fg-subtle">
          {t("mobile.footer")}
        </footer>
        <MobileNav />
      </>
    );
  }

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
