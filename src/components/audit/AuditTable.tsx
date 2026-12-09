"use client";

import { Fragment, useState } from "react";

import { Pill, type Tone } from "@/components/ui/Pill";
import type { AuditEntry, Role } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatAuditTime } from "@/lib/format";
import { ACTION_KEY, ROLE_KEY } from "@/lib/labels";

const ROLE_TONE: Record<Role | "system", Tone> = {
  site: "good",
  sponsor: "violet",
  control: "accent",
  system: "idle",
};

export function AuditTable({
  entries,
  compact = false,
}: {
  entries: AuditEntry[];
  compact?: boolean;
}) {
  const { t } = useT();
  const [openSeq, setOpenSeq] = useState<number | null>(null);
  if (entries.length === 0) {
    return <p className="px-5 py-10 text-center text-sm text-fg-muted">{t("audit.empty")}</p>;
  }
  const head = "px-4 py-2.5 text-left text-xs font-medium text-fg-subtle";
  const cell = "px-4 py-3 align-top text-sm";
  return (
    <div className="overflow-x-auto">
      <table className={`w-full border-collapse ${compact ? "min-w-[640px]" : "min-w-[1040px]"}`}>
        <thead>
          <tr className="border-b border-line">
            <th className={head}>#</th>
            <th className={head}>{t("audit.col.time")}</th>
            <th className={head}>{t("audit.col.actor")}</th>
            <th className={head}>{t("audit.col.action")}</th>
            {!compact && <th className={head}>{t("audit.col.entity")}</th>}
            <th className={head}>{t("audit.col.reason")}</th>
            {!compact && <th className={head}>{t("audit.col.hash")}</th>}
          </tr>
        </thead>
        <tbody>
          {entries.map((entry) => {
            const open = openSeq === entry.seq;
            const details = Object.entries(entry.details).filter(([, value]) => value !== null);
            return (
              <Fragment key={entry.seq}>
                <tr
                  className={`border-b border-line hover:bg-surface-2/60 ${open ? "bg-surface-2/60" : ""}`}
                >
                  <td className={`${cell} font-mono text-[13px] text-fg-subtle`}>{entry.seq}</td>
                  <td className={`${cell} whitespace-nowrap font-mono text-[13px] text-fg-muted`}>
                    {formatAuditTime(entry.at)}
                  </td>
                  <td className={cell}>
                    <Pill tone={ROLE_TONE[entry.actorRole]}>{t(ROLE_KEY[entry.actorRole])}</Pill>
                    <span className="mt-1 block text-xs text-fg-muted">{entry.actor}</span>
                  </td>
                  <td className={cell}>
                    <button
                      type="button"
                      aria-expanded={open}
                      disabled={details.length === 0}
                      onClick={() => setOpenSeq(open ? null : entry.seq)}
                      className="text-left font-medium text-fg enabled:hover:text-accent-text"
                    >
                      {t(ACTION_KEY[entry.action])}
                    </button>
                    {details.length > 0 && (
                      <span className="mt-1 block text-xs text-fg-subtle">
                        {open ? t("audit.hideDetails") : t("audit.showDetails")}
                      </span>
                    )}
                  </td>
                  {!compact && (
                    <td className={`${cell} font-mono text-[13px] text-fg-muted`}>
                      {entry.entityId}
                    </td>
                  )}
                  <td className={`${cell} max-w-xs text-fg-muted`}>{entry.reason}</td>
                  {!compact && (
                    <td
                      className={`${cell} font-mono text-[13px] text-fg-subtle`}
                      title={entry.hash}
                    >
                      {entry.hash.slice(0, 12)}…
                    </td>
                  )}
                </tr>
                {open && (
                  <tr className="border-b border-line bg-surface-2/60">
                    <td />
                    <td colSpan={compact ? 4 : 6} className="px-4 pb-4">
                      <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-2 lg:grid-cols-3">
                        {details.map(([key, value]) => (
                          <div key={key} className="min-w-0">
                            <dt className="text-xs text-fg-subtle">{key}</dt>
                            <dd className="break-words font-mono text-[13px] text-fg">
                              {String(value)}
                            </dd>
                          </div>
                        ))}
                        <div className="min-w-0 sm:col-span-2 lg:col-span-3">
                          <dt className="text-xs text-fg-subtle">prevHash → hash</dt>
                          <dd className="break-all font-mono text-xs text-fg-muted">
                            {entry.prevHash} → {entry.hash}
                          </dd>
                        </div>
                      </dl>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
