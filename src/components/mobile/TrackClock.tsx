"use client";

import { Clock, FastForward, Pause, Play } from "lucide-react";

import { useT } from "@/i18n/useT";
import { formatDateTime } from "@/lib/format";
import { useNow, useSim } from "@/store/clock";
import { jumpBy, pause, play } from "@/store/driver";

/**
 * Demo-Uhr für ein Gerät, das die Tour aus seinen eigenen Demodaten zeigt. Meldet die
 * Leitstelle den Stand, läuft deren Uhr; dann entfällt diese Leiste.
 */
export function TrackClock() {
  const { t, lang } = useT();
  const now = useNow();
  const running = useSim((state) => state.running);
  if (now === 0) return null;
  const button =
    "inline-flex h-10 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold transition";
  return (
    <div
      role="group"
      aria-label={t("track.clock")}
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-line-strong px-4 py-3"
    >
      <div className="flex min-w-0 flex-col text-xs text-fg-muted">
        <span className="flex items-center gap-1.5 font-medium">
          <Clock className="h-3.5 w-3.5 text-accent-text" aria-hidden />
          {t("track.clock")}
        </span>
        <time dateTime={new Date(now).toISOString()} className="font-mono text-[13px] text-fg">
          {formatDateTime(new Date(now).toISOString(), lang)}
        </time>
      </div>
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={() => (running ? pause() : play())}
          className={`${button} bg-accent text-on-accent hover:bg-accent-hover`}
        >
          {running ? (
            <Pause className="h-4 w-4" aria-hidden />
          ) : (
            <Play className="h-4 w-4" aria-hidden />
          )}
          {running ? t("sim.pause") : t("sim.play")}
        </button>
        <button
          type="button"
          onClick={() => jumpBy(60)}
          className={`${button} border border-line bg-surface text-fg-muted hover:text-fg`}
        >
          <FastForward className="h-4 w-4" aria-hidden />
          {t("sim.plusHour")}
        </button>
      </div>
    </div>
  );
}
