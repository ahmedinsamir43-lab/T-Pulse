"use client";

import { Calculator, ClipboardPlus, Database, LayoutDashboard, ShieldCheck } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import { can, type Permission } from "@/engine/rbac";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { SimBar } from "@/components/sim/SimBar";
import { useApp } from "@/store";

import { Logo } from "./Logo";
import { RoleSwitcher } from "./RoleSwitcher";
import { ThemeToggle } from "./ThemeToggle";

const NAV: { href: string; label: TKey; icon: typeof Database; permission?: Permission }[] = [
  { href: "/", label: "nav.controlTower", icon: LayoutDashboard },
  { href: "/buchung", label: "nav.booking", icon: ClipboardPlus },
  // Einstandskosten und Deckungsbeiträge sieht nur die Leitstelle
  { href: "/kalkulation", label: "nav.costing", icon: Calculator, permission: "cost.view" },
  { href: "/stammdaten", label: "nav.masterData", icon: Database },
  { href: "/audit", label: "nav.audit", icon: ShieldCheck },
];

export function Header() {
  const { t, lang } = useT();
  const setLang = useApp((state) => state.setLang);
  const role = useApp((state) => state.session.role);
  const pathname = usePathname();
  const isActive = (href: string) =>
    href === "/"
      ? pathname === "/" || pathname.startsWith("/sendungen")
      : pathname.startsWith(href);

  return (
    <header className="glass no-print relative z-[1100] border-b border-line md:sticky md:top-0">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-4 py-3 sm:px-6">
        <Link href="/" className="flex items-center gap-3">
          <Logo className="h-10 w-10 shrink-0" />
          <span className="flex flex-col leading-tight">
            <span className="text-xl font-bold tracking-tight text-fg">
              ColdChain <span className="text-accent-text">Control</span>
            </span>
            <span className="text-[11px] font-medium tracking-wide text-fg-muted">
              Intelligent Cold-Chain &amp; Routing Engine
            </span>
          </span>
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <RoleSwitcher />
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

      <nav
        aria-label={t("shell.navigation")}
        className="mx-auto flex max-w-[1440px] gap-1 overflow-x-auto px-4 sm:px-6"
      >
        {NAV.filter((item) => !item.permission || can(role, item.permission)).map(
          ({ href, label, icon: Icon }) => {
            const active = isActive(href);
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-3 py-2.5 text-sm font-medium transition ${
                  active
                    ? "border-accent text-fg"
                    : "border-transparent text-fg-muted hover:text-fg"
                }`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {t(label)}
              </Link>
            );
          },
        )}
      </nav>
      <SimBar />
    </header>
  );
}
