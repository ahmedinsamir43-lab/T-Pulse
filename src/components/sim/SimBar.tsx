"use client";

import { BellRing, Clock, FastForward, Pause, Play, RotateCcw, SkipForward } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { useT } from "@/i18n/useT";
import { ALERT_KEY } from "@/lib/alertText";
import { formatDateTime } from "@/lib/format";
import { useApp } from "@/store";
import { SPEEDS, useNow, useSim } from "@/store/clock";
import { jumpBy, jumpToNextEvent, pause, play, setSpeed } from "@/store/driver";

/**
 * Player der Live-Simulation: Uhr, Start/Pause, Geschwindigkeit und Sprünge. Bei 1× vergeht
 * je Sekunde eine simulierte Minute.
 */
export function SimBar() {
  const { t, lang } = useT();
  const now = useNow();
  const running = useSim((state) => state.running);
  const speed = useSim((state) => state.speed);
  const notice = useSim((state) => state.notice);
  const ready = useApp((state) => state.simNow !== null);
  const resetDemo = useApp((state) => state.resetDemo);
  const noticeAlert = useApp((state) =>
    notice
      ? state.shipments
          .find((shipment) => shipment.id === notice.shipmentId)
          ?.alerts?.find((alert) => alert.id === notice.alertId)
      : undefined,
  );
  const [confirmReset, setConfirmReset] = useState(false);
  if (!ready || now === 0) return null;

  const button =
    "inline-flex h-8 items-center gap-1.5 rounded-[10px] px-2.5 text-xs font-semibold transition disabled:opacity-45";

  return (
    <div className="border-t border-line bg-surface-2/60">
      <div
        role="group"
        aria-label={t("sim.title")}
        className="mx-auto flex max-w-[1440px] flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2 sm:px-6"
      >
        <div className="flex items-center gap-2 text-xs text-fg-muted">
          <Clock className="h-4 w-4 text-accent-text" aria-hidden />
          <span className="font-medium">{t("sim.clock")}</span>
          <time
            dateTime={new Date(now).toISOString()}
            className="font-mono text-[13px] font-semibold text-fg"
          >
            {formatDateTime(new Date(now).toISOString(), lang)}
          </time>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-semibold ${
              running ? "bg-good-soft text-good-text" : "bg-idle-soft text-fg-muted"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${running ? "animate-pulse bg-good" : "bg-fg-subtle"}`}
              aria-hidden
            />
            {running ? t("sim.running", { speed }) : t("sim.paused")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => (running ? pause() : play())}
            className={`${button} bg-accent text-on-accent hover:bg-accent-hover`}
          >
            {running ? (
              <Pause className="h-3.5 w-3.5" aria-hidden />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden />
            )}
            {running ? t("sim.pause") : t("sim.play")}
          </button>
          <div
            role="radiogroup"
            aria-label={t("sim.speed")}
            className="flex rounded-xl border border-line bg-surface p-0.5"
          >
            {SPEEDS.map((option) => (
              <button
                key={option}
                type="button"
                role="radio"
                aria-checked={speed === option}
                aria-label={t("sim.speedOption", { speed: option })}
                onClick={() => setSpeed(option)}
                className={`h-7 min-w-9 rounded-[10px] px-2 font-mono text-xs font-semibold transition ${
                  speed === option
                    ? "bg-accent-soft text-accent-text"
                    : "text-fg-muted hover:text-fg"
                }`}
              >
                {option}×
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => jumpBy(60)}
            className={`${button} border border-line bg-surface text-fg-muted hover:text-fg`}
          >
            <FastForward className="h-3.5 w-3.5" aria-hidden />
            {t("sim.plusHour")}
          </button>
          <button
            type="button"
            onClick={jumpToNextEvent}
            className={`${button} border border-line bg-surface text-fg-muted hover:text-fg`}
          >
            <SkipForward className="h-3.5 w-3.5" aria-hidden />
            {t("sim.nextEvent")}
          </button>
        </div>

        {notice && noticeAlert && (
          <p
            role="status"
            className="flex items-center gap-2 rounded-xl border border-warn/50 bg-warn-soft px-3 py-1.5 text-xs text-fg"
          >
            <BellRing className="h-3.5 w-3.5 shrink-0 text-warn-text" aria-hidden />
            <span>
              {t("sim.autoPaused")} <span className="font-mono">{notice.shipmentId}</span> ·{" "}
              {t(ALERT_KEY[noticeAlert.type])}
            </span>
            <Link
              href={`/sendungen/${notice.shipmentId}`}
              className="font-semibold text-accent-text hover:underline"
            >
              {t("sim.show")}
            </Link>
          </p>
        )}

        <div className="ml-auto flex items-center gap-2">
          {confirmReset ? (
            <>
              <span className="text-xs text-fg-muted">{t("sim.resetConfirm")}</span>
              <button
                type="button"
                onClick={() => {
                  resetDemo();
                  setConfirmReset(false);
                }}
                className={`${button} bg-bad-soft text-bad-text hover:brightness-110`}
              >
                {t("sim.resetYes")}
              </button>
              <button
                type="button"
                onClick={() => setConfirmReset(false)}
                className={`${button} text-fg-muted hover:text-fg`}
              >
                {t("sim.resetNo")}
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={() => setConfirmReset(true)}
              className={`${button} text-fg-subtle hover:text-fg`}
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden />
              {t("sim.reset")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
