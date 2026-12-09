"use client";

import { Building2, Hospital, RadioTower } from "lucide-react";

import { SITES, SPONSORS } from "@/data/network";
import type { Role } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import { useApp } from "@/store";

const ROLES: { role: Role; label: TKey; icon: typeof Hospital }[] = [
  { role: "site", label: "role.site", icon: Hospital },
  { role: "sponsor", label: "role.sponsor", icon: Building2 },
  { role: "control", label: "role.control", icon: RadioTower },
];

/** Globaler Rollen-Umschalter; jeder Wechsel wird im Audit Trail protokolliert. */
export function RoleSwitcher() {
  const { t } = useT();
  const session = useApp((state) => state.session);
  const setRole = useApp((state) => state.setRole);
  const setIdentity = useApp((state) => state.setIdentity);

  const identities = session.role === "site" ? SITES : session.role === "sponsor" ? SPONSORS : [];
  const identity = session.role === "site" ? session.siteOrgId : session.sponsorOrgId;

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div
        role="radiogroup"
        aria-label={t("shell.roleSwitch")}
        className="flex rounded-xl border border-line bg-surface-2 p-0.5"
      >
        {ROLES.map(({ role, label, icon: Icon }) => {
          const active = session.role === role;
          return (
            <button
              key={role}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setRole(role)}
              className={`flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition ${
                active ? "bg-accent text-on-accent" : "text-fg-muted hover:text-fg"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden />
              {t(label)}
            </button>
          );
        })}
      </div>
      {identities.length > 0 && (
        <select
          aria-label={t("shell.identity")}
          value={identity}
          onChange={(event) => setIdentity(event.target.value)}
          className="h-9 max-w-[15rem] rounded-xl border border-line bg-surface-2 px-2 text-xs text-fg"
        >
          {identities.map((org) => (
            <option key={org.id} value={org.id}>
              {org.name}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
