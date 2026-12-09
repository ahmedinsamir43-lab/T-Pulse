import { stepIdLabel } from "@/components/route/describe";
import { getNode } from "@/data/network";
import { SHOCK_ALARM_G } from "@/engine/telemetry";
import type { Alert, AlertSeverity, AlertType, Lang } from "@/engine/types";
import type { TKey, TVars } from "@/i18n";

import type { Tone } from "@/components/ui/Pill";

import { formatDuration, formatNumber } from "./format";

type T = (key: TKey, vars?: TVars) => string;

export const ALERT_KEY: Record<AlertType, TKey> = {
  predictive_temp: "alert.type.predictive_temp",
  excursion: "alert.type.excursion",
  hold_time: "alert.type.hold_time",
  missed_connection: "alert.type.missed_connection",
  box_opened: "alert.type.box_opened",
  shock: "alert.type.shock",
  battery: "alert.type.battery",
};

export const SEVERITY_KEY: Record<AlertSeverity, TKey> = {
  info: "alert.severity.info",
  warning: "alert.severity.warning",
  critical: "alert.severity.critical",
};

/** Gelb = Warnung vor dem Ereignis, Rot = Exkursion oder verlorene Kette. */
export const SEVERITY_TONE: Record<AlertSeverity, Tone> = {
  info: "idle",
  warning: "warn",
  critical: "bad",
};

const temp = (value: unknown, lang: Lang) => formatNumber(Number(value), lang, 1).replace("-", "−");

/** Meldungstext einer Warnung aus ihren Werten; dient Oberfläche und Audit Trail. */
export function alertText(alert: Alert, t: T, lang: Lang): string {
  const { data } = alert;
  const node = typeof data.nodeId === "string" ? getNode(data.nodeId) : undefined;
  const place = node ? (node.iata ?? node.city) : "–";
  switch (alert.type) {
    case "predictive_temp":
      return t(data.side === "low" ? "alert.text.predictive.low" : "alert.text.predictive.high", {
        slope: formatNumber(Math.abs(Number(data.slopeCPerH)), lang, 1),
        limit: temp(data.limitC, lang),
        current: temp(data.currentC, lang),
        lead: formatDuration(Number(data.leadMin), lang),
      });
    case "excursion":
      return t(data.side === "low" ? "alert.text.excursion.low" : "alert.text.excursion.high", {
        limit: temp(data.limitC, lang),
        peak: temp(data.peakC, lang),
        duration: formatDuration(Number(data.durationMin), lang),
      });
    case "hold_time":
      return Number(data.marginMin) < 0
        ? t("alert.text.hold.breach", { duration: formatDuration(-Number(data.marginMin), lang) })
        : t("alert.text.hold.at_risk", {
            margin: formatDuration(Number(data.marginMin), lang),
            buffer: formatDuration(Number(data.bufferMin), lang),
          });
    case "missed_connection":
      return data.cancelled
        ? t("alert.text.cancelled", { flight: stepIdLabel(String(data.stepId), t) })
        : t("alert.text.missed", {
            flight: stepIdLabel(String(data.stepId), t),
            duration: formatDuration(Number(data.shortByMin), lang),
          });
    case "box_opened":
      return t(data.planned ? "alert.text.box.planned" : "alert.text.box.unplanned", {
        lux: formatNumber(Number(data.lux), lang),
        node: place,
      });
    case "shock":
      return t("alert.text.shock", {
        g: formatNumber(Number(data.g), lang, 1),
        limit: formatNumber(SHOCK_ALARM_G, lang),
      });
    case "battery":
      return t("alert.text.battery", { pct: Number(data.batteryPct) });
  }
}
