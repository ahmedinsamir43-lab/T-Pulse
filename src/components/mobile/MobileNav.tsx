"use client";

import { ClipboardPlus, MapPinned } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";

const TABS: { href: string; label: TKey; icon: typeof MapPinned }[] = [
  { href: "/mobil", label: "mobile.tab.track", icon: MapPinned },
  { href: "/mobil/buchen", label: "mobile.tab.book", icon: ClipboardPlus },
];

/** Untere Navigation der Handy-App: Verfolgen und Buchen. */
export function MobileNav() {
  const { t } = useT();
  const pathname = usePathname();
  const booking = pathname.startsWith("/mobil/buchen");
  return (
    <nav
      aria-label={t("shell.navigation")}
      className="no-print sticky bottom-0 z-10 border-t border-line bg-surface pb-[env(safe-area-inset-bottom)]"
    >
      <div className="mx-auto grid max-w-xl grid-cols-2">
        {TABS.map(({ href, label, icon: Icon }) => {
          const active = href === "/mobil/buchen" ? booking : !booking;
          return (
            <Link
              key={href}
              href={href}
              aria-current={active ? "page" : undefined}
              className={`flex h-14 flex-col items-center justify-center gap-0.5 text-xs font-semibold transition ${
                active ? "text-accent-text" : "text-fg-muted hover:text-fg"
              }`}
            >
              <Icon className="h-5 w-5" aria-hidden />
              {t(label)}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
