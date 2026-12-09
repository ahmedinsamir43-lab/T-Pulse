"use client";

import {
  BatteryWarning,
  CheckCheck,
  PackageOpen,
  PlaneTakeoff,
  ThermometerSun,
  TimerOff,
  TrendingUp,
  Vibrate,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/Button";
import { Pill } from "@/components/ui/Pill";
import type { Alert, AlertType } from "@/engine/types";
import { useT } from "@/i18n/useT";
import { ALERT_KEY, alertText, SEVERITY_KEY, SEVERITY_TONE } from "@/lib/alertText";
import { formatDateTime } from "@/lib/format";
import { useApp } from "@/store";

const ICON: Record<AlertType, LucideIcon> = {
  predictive_temp: TrendingUp,
  excursion: ThermometerSun,
  hold_time: TimerOff,
  missed_connection: PlaneTakeoff,
  box_opened: PackageOpen,
  shock: Vibrate,
  battery: BatteryWarning,
};

export interface AlertRow {
  shipmentId: string;
  alert: Alert;
}

/**
 * Warnungen, neueste zuerst. Gelb warnt vor dem Ereignis, Rot meldet Exkursion oder
 * verlorene Kette. Die Leitstelle quittiert mit Begründung; die Quittierung steht im Audit Trail.
 */
export function AlertList({
  rows,
  canAck,
  showShipment = false,
  empty,
}: {
  rows: AlertRow[];
  canAck: boolean;
  /** Sendungsnummer je Zeile zeigen (Übersicht über mehrere Sendungen) */
  showShipment?: boolean;
  empty: string;
}) {
  const { t, lang } = useT();
  const acknowledge = useApp((state) => state.acknowledgeAlert);
  const [editing, setEditing] = useState<string | null>(null);
  const [note, setNote] = useState("");

  if (rows.length === 0) return <p className="text-sm text-fg-muted">{empty}</p>;
  const sorted = [...rows].sort((a, b) => b.alert.at.localeCompare(a.alert.at));

  return (
    <ul className="flex flex-col gap-2">
      {sorted.map(({ shipmentId, alert }) => {
        const Icon = ICON[alert.type];
        const key = `${shipmentId}:${alert.id}`;
        const active = alert.endedAt === undefined;
        const pending = alert.severity !== "info" && !alert.ackAt;
        const frame =
          !pending && !active
            ? "border-line bg-surface-2/50"
            : alert.severity === "critical"
              ? "border-bad/50 bg-bad-soft"
              : alert.severity === "warning"
                ? "border-warn/50 bg-warn-soft"
                : "border-line bg-surface-2/50";
        const ink =
          alert.severity === "critical"
            ? "text-bad-text"
            : alert.severity === "warning"
              ? "text-warn-text"
              : "text-fg-subtle";
        return (
          <li key={key} className={`rounded-xl border px-3 py-2.5 ${frame}`}>
            <div className="flex items-start gap-3">
              <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${ink}`} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm font-semibold text-fg">
                  {t(ALERT_KEY[alert.type])}
                  <Pill tone={SEVERITY_TONE[alert.severity]}>
                    {t(SEVERITY_KEY[alert.severity])}
                  </Pill>
                  {!active && <Pill tone="idle">{t("alert.ended")}</Pill>}
                </p>
                <p className="mt-1 text-sm text-fg-muted">{alertText(alert, t, lang)}</p>
                <p className="mt-1 text-xs text-fg-subtle">
                  {showShipment && (
                    <>
                      <Link
                        href={`/sendungen/${shipmentId}`}
                        className="font-mono font-semibold text-accent-text hover:underline"
                      >
                        {shipmentId}
                      </Link>
                      {" · "}
                    </>
                  )}
                  {formatDateTime(alert.at, lang)}
                  {alert.endedAt &&
                    alert.endedAt !== alert.at &&
                    ` – ${formatDateTime(alert.endedAt, lang)}`}
                </p>
                {alert.ackAt && (
                  <p className="mt-1.5 flex items-start gap-1.5 text-xs text-fg-muted">
                    <CheckCheck
                      className="mt-0.5 h-3.5 w-3.5 shrink-0 text-good-text"
                      aria-hidden
                    />
                    <span>
                      {t("alert.ackedBy", {
                        actor: alert.ackBy ?? "",
                        time: formatDateTime(alert.ackAt, lang),
                      })}
                      {alert.ackNote ? ` · ${alert.ackNote}` : ""}
                    </span>
                  </p>
                )}
              </div>
              {pending && canAck && editing !== key && (
                <button
                  type="button"
                  onClick={() => {
                    setEditing(key);
                    setNote("");
                  }}
                  className="shrink-0 rounded-lg px-2 py-1 text-xs font-semibold text-fg hover:bg-surface-3"
                >
                  {t("alert.ack")}
                </button>
              )}
            </div>
            {editing === key && (
              <div className="mt-3 border-t border-line pt-3">
                <label htmlFor={`ack-${key}`} className="text-xs font-medium text-fg-muted">
                  {t("alert.ackNote")}
                </label>
                <textarea
                  id={`ack-${key}`}
                  rows={2}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  className="mt-1 w-full rounded-xl border border-line-strong bg-surface p-2.5 text-sm text-fg"
                />
                <div className="mt-2 flex gap-2">
                  <Button
                    disabled={note.trim().length < 10}
                    onClick={() => {
                      if (acknowledge(shipmentId, alert.id, note)) setEditing(null);
                    }}
                  >
                    {t("alert.ackConfirm")}
                  </Button>
                  <Button variant="ghost" onClick={() => setEditing(null)}>
                    {t("detail.cancelAbort")}
                  </Button>
                </div>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
