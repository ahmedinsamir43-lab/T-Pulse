"use client";

import { Download, ShieldAlert, ShieldCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { AuditTable } from "@/components/audit/AuditTable";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { INPUT_CLASS } from "@/components/ui/Field";
import { verifyChain } from "@/engine/audit";
import type { AuditAction, Role } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { formatAuditTime } from "@/lib/format";
import { ACTION_KEY, ROLE_KEY } from "@/lib/labels";
import { useApp } from "@/store";
import { useVisibleAudit } from "@/store/selectors";

const ROLES: (Role | "system")[] = ["site", "sponsor", "control", "system"];

export default function AuditPage() {
  const { t } = useT();
  const audit = useApp((state) => state.audit);
  const visible = useVisibleAudit();
  const [role, setRole] = useState<Role | "system" | "">("");
  const [action, setAction] = useState<AuditAction | "">("");
  const [query, setQuery] = useState("");
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  // Die Prüfung umfasst immer die gesamte Kette, unabhängig von der Sicht der Rolle
  const check = useMemo(() => verifyChain(audit), [audit]);
  const actions = useMemo(() => [...new Set(visible.map((entry) => entry.action))], [visible]);
  const needle = query.trim().toLowerCase();
  const entries = visible.filter(
    (entry) =>
      (!role || entry.actorRole === role) &&
      (!action || entry.action === action) &&
      (!needle ||
        [entry.entityId, entry.actor, entry.reason, entry.hash, ...Object.values(entry.details)]
          .join(" ")
          .toLowerCase()
          .includes(needle)),
  );
  const last = audit[audit.length - 1];

  /** Lädt die gefilterten Einträge als Datei; die Hashes erlauben die Prüfung außerhalb. */
  const download = (format: "json" | "csv") => {
    const rows = [...entries].sort((x, y) => x.seq - y.seq);
    const quote = (value: unknown) => `"${String(value ?? "").replaceAll('"', '""')}"`;
    const content =
      format === "json"
        ? JSON.stringify(rows, null, 2)
        : [
            ["seq", "at", "actorRole", "actor", "action", "entityType", "entityId", "reason"]
              .concat(["details", "prevHash", "hash"])
              .join(";"),
            ...rows.map((entry) =>
              [
                entry.seq,
                entry.at,
                entry.actorRole,
                entry.actor,
                entry.action,
                entry.entityType,
                entry.entityId,
                entry.reason,
                JSON.stringify(entry.details),
                entry.prevHash,
                entry.hash,
              ]
                .map(quote)
                .join(";"),
            ),
          ].join("\r\n");
    const blob = new Blob([format === "csv" ? `\uFEFF${content}` : content], {
      type: format === "json" ? "application/json" : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `coldchain-audit-trail.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{t("audit.title")}</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-muted">{t("audit.subtitle")}</p>
      </div>

      <div
        className={`flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-4 ${
          check.ok ? "border-good/40 bg-good-soft" : "border-bad/40 bg-bad-soft"
        }`}
      >
        <div className="flex items-start gap-3">
          {check.ok ? (
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-good-text" aria-hidden />
          ) : (
            <ShieldAlert className="mt-0.5 h-5 w-5 shrink-0 text-bad-text" aria-hidden />
          )}
          <div>
            <p className={`text-sm font-semibold ${check.ok ? "text-good-text" : "text-bad-text"}`}>
              {check.ok
                ? t("audit.chainOk", { count: check.checked })
                : t("audit.chainBroken", { seq: check.brokenAtSeq ?? 0 })}
            </p>
            {last && (
              <p className="mt-1 break-all font-mono text-xs text-fg-muted">
                {t("audit.lastHash")}: {last.hash}
              </p>
            )}
            <p className="mt-1 text-xs text-fg-muted" aria-live="polite">
              {checkedAt ? t("audit.checkedAt", { time: checkedAt }) : t("audit.checkedLive")}
            </p>
          </div>
        </div>
        <Button
          icon={<ShieldCheck className="h-4 w-4" aria-hidden />}
          onClick={() => setCheckedAt(formatAuditTime(new Date().toISOString()))}
        >
          {t("audit.verify")}
        </Button>
      </div>

      <Card
        title={t("audit.tableTitle")}
        subtitle={t("audit.visibleCount", { visible: visible.length, total: audit.length })}
        padded={false}
        actions={
          <>
            <Button
              className="h-9 px-3"
              icon={<Download className="h-4 w-4" aria-hidden />}
              disabled={entries.length === 0}
              onClick={() => download("csv")}
            >
              CSV
            </Button>
            <Button
              className="h-9 px-3"
              icon={<Download className="h-4 w-4" aria-hidden />}
              disabled={entries.length === 0}
              onClick={() => download("json")}
            >
              JSON
            </Button>
          </>
        }
      >
        <div className="grid gap-3 border-b border-line p-4 sm:grid-cols-3">
          <select
            aria-label={t("audit.filterRole")}
            className={INPUT_CLASS}
            value={role}
            onChange={(event) => setRole(event.target.value as Role | "system" | "")}
          >
            <option value="">{t("audit.filterRole")}</option>
            {ROLES.map((item) => (
              <option key={item} value={item}>
                {t(ROLE_KEY[item])}
              </option>
            ))}
          </select>
          <select
            aria-label={t("audit.filterAction")}
            className={INPUT_CLASS}
            value={action}
            onChange={(event) => setAction(event.target.value as AuditAction | "")}
          >
            <option value="">{t("audit.filterAction")}</option>
            {actions.map((item) => (
              <option key={item} value={item}>
                {t(ACTION_KEY[item])}
              </option>
            ))}
          </select>
          <input
            type="search"
            aria-label={t("audit.search")}
            placeholder={t("audit.search")}
            className={INPUT_CLASS}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
          />
        </div>
        <AuditTable entries={entries} />
      </Card>
    </div>
  );
}
