"use client";

import { Cpu, Lock, Radio, Send, Snowflake, Thermometer, Usb } from "lucide-react";
import { useMemo, useState } from "react";

import { NetworkPanel } from "@/components/map/NetworkPanel";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ReadOnly } from "@/components/ui/Field";
import { JsonBlock } from "@/components/ui/JsonBlock";
import { Pill } from "@/components/ui/Pill";
import { LOGGER_DEVICES, LOGGER_TYPES, PACKAGING, getPackaging } from "@/data/equipment";
import { FLIGHT_SERVICES, hubNode } from "@/data/flights";
import { getNode, getOrg, NODES, ORGANIZATIONS } from "@/data/network";
import { can, visibleStudies } from "@/engine/rbac";
import type { OrgKind, SensorKind } from "@/engine/types";
import type { TKey } from "@/i18n";
import { useT } from "@/i18n/useT";
import type { TelemetryMessage } from "@/integrations/logger";
import { localTime, parseHm, zonedToUtc } from "@/engine/time";
import { formatDuration, formatTempRange } from "@/lib/format";
import { NODE_KIND_KEY } from "@/lib/labels";
import { useApp } from "@/store";

type Tab = "studies" | "network" | "packaging" | "loggers" | "interfaces";
const TABS: { id: Tab; label: TKey }[] = [
  { id: "studies", label: "md.tab.studies" },
  { id: "network", label: "md.tab.network" },
  { id: "packaging", label: "md.tab.packaging" },
  { id: "loggers", label: "md.tab.loggers" },
  { id: "interfaces", label: "md.tab.interfaces" },
];

const ORG_KIND_KEY: Record<OrgKind, TKey> = {
  sponsor: "org.sponsor",
  cro: "org.cro",
  site: "org.site",
  lab: "org.lab",
  logistics: "org.logistics",
};

const SENSOR_KEY: Record<SensorKind, TKey> = {
  temperature: "sensor.temperature",
  light: "sensor.light",
  shock: "sensor.shock",
  battery: "sensor.battery",
  location: "sensor.location",
  humidity: "sensor.humidity",
};

const head = "px-4 py-2.5 text-left text-xs font-medium text-fg-subtle";
const cell = "px-4 py-3 align-top text-sm";

export function MasterData() {
  const { t } = useT();
  const [tab, setTab] = useState<Tab>("studies");
  return (
    <div className="flex flex-col gap-6">
      <div role="tablist" aria-label={t("md.title")} className="flex gap-1 overflow-x-auto">
        {TABS.map((item) => (
          <button
            key={item.id}
            type="button"
            role="tab"
            aria-selected={tab === item.id}
            onClick={() => setTab(item.id)}
            className={`whitespace-nowrap rounded-xl px-3.5 py-2 text-sm font-medium transition ${
              tab === item.id
                ? "bg-accent-soft text-accent-text"
                : "text-fg-muted hover:bg-surface-2 hover:text-fg"
            }`}
          >
            {t(item.label)}
          </button>
        ))}
      </div>
      {tab === "studies" && <Studies />}
      {tab === "network" && <Network />}
      {tab === "packaging" && <Packaging />}
      {tab === "loggers" && <Loggers />}
      {tab === "interfaces" && <Interfaces />}
    </div>
  );
}

function Studies() {
  const { t, l } = useT();
  const session = useApp((state) => state.session);
  const studies = useMemo(() => visibleStudies(session), [session]);
  if (studies.length === 0) {
    return (
      <Card>
        <p className="text-sm text-fg-muted">{t("booking.noStudies")}</p>
      </Card>
    );
  }
  return (
    <div className="grid gap-6 xl:grid-cols-2">
      {studies.map((study) => {
        const packaging = getPackaging(study.packagingId);
        return (
          <Card
            key={study.id}
            title={<span className="font-mono">{study.protocol}</span>}
            subtitle={l(study.title)}
            actions={
              <>
                <Pill tone="idle">Phase {study.phase}</Pill>
                <Pill tone={study.bookingSystem === "SAP" ? "violet" : "cold"}>
                  {study.bookingSystem}
                </Pill>
              </>
            }
          >
            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
              <ReadOnly label={t("field.sponsor")} value={getOrg(study.sponsorId).name} />
              <ReadOnly label={t("field.cro")} value={getOrg(study.croId).name} />
              <ReadOnly
                label={t("field.origins")}
                value={study.originOrgIds.map((id) => getOrg(id).name).join(" · ")}
              />
              <ReadOnly label={t("field.destination")} value={getOrg(study.destOrgId).name} />
              <ReadOnly label={t("field.material")} value={l(study.materialLabel)} />
              <ReadOnly
                label={t("field.lane")}
                value={`${getNode(study.lane.originAirportId).iata} → ${getNode(study.lane.destAirportId).iata}`}
              />
              <ReadOnly label={t("field.packaging")} value={l(packaging.name)} />
              <ReadOnly
                label={t("field.loggerType")}
                value={LOGGER_TYPES.find((type) => type.id === study.loggerTypeId)?.model}
              />
            </dl>
          </Card>
        );
      })}
    </div>
  );
}

function Network() {
  const { t } = useT();
  const session = useApp((state) => state.session);
  const all = can(session.role, "network.view_all");
  const studies = useMemo(() => visibleStudies(session), [session]);
  const orgs = useMemo(() => {
    if (all) return ORGANIZATIONS;
    const ids = new Set<string>(["org-hq"]);
    for (const study of studies) {
      [study.sponsorId, study.croId, study.destOrgId, ...study.originOrgIds].forEach((id) =>
        ids.add(id),
      );
    }
    return ORGANIZATIONS.filter((org) => ids.has(org.id));
  }, [all, studies]);

  return (
    <div className="flex flex-col gap-6">
      <NetworkPanel initialView="world" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title={t("md.orgs")} subtitle={all ? undefined : t("md.orgsScoped")} padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[480px] border-collapse">
              <thead>
                <tr className="border-b border-line">
                  <th className={head}>{t("md.col.name")}</th>
                  <th className={head}>{t("md.col.type")}</th>
                  <th className={head}>{t("md.col.code")}</th>
                </tr>
              </thead>
              <tbody>
                {orgs.map((org) => (
                  <tr key={org.id} className="border-b border-line last:border-0">
                    <td className={cell}>
                      {org.name}
                      <span className="ml-2 text-xs text-fg-subtle">{org.country}</span>
                    </td>
                    <td className={cell}>
                      <Pill tone={org.kind === "logistics" ? "accent" : "idle"}>
                        {t(ORG_KIND_KEY[org.kind])}
                      </Pill>
                    </td>
                    <td className={`${cell} font-mono text-[13px] text-fg-muted`}>
                      {org.externalCode ?? "–"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card title={t("md.nodes")} padded={false}>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] border-collapse">
              <thead>
                <tr className="border-b border-line">
                  <th className={head}>{t("md.col.location")}</th>
                  <th className={head}>{t("md.col.type")}</th>
                  <th className={head}>{t("md.col.handling")}</th>
                </tr>
              </thead>
              <tbody>
                {NODES.map((node) => (
                  <tr key={node.id} className="border-b border-line last:border-0">
                    <td className={cell}>
                      {node.name}
                      <span className="mt-0.5 block text-xs text-fg-subtle">
                        {node.address ?? `${node.city}, ${node.country}`}
                      </span>
                    </td>
                    <td className={cell}>
                      <Pill tone={node.kind === "hq" ? "accent" : "idle"}>
                        {t(NODE_KIND_KEY[node.kind])}
                      </Pill>
                      {node.capabilities.includes("reicing") && (
                        <span className="mt-1 block">
                          <Pill tone="cold" icon={<Snowflake className="h-3 w-3" aria-hidden />}>
                            Re-Icing
                          </Pill>
                        </span>
                      )}
                    </td>
                    <td className={`${cell} whitespace-nowrap text-xs text-fg-muted`}>
                      {node.handling ? (
                        <>
                          {t("md.export")}: {node.handling.exportMin} min
                          <br />
                          {t("md.import")}: {node.handling.importMin} min
                          {node.handling.transferMin && (
                            <>
                              <br />
                              {t("md.transfer")}: {node.handling.transferMin} min
                            </>
                          )}
                          {node.handling.reicingMin && (
                            <>
                              <br />
                              {t("md.reicing")}: {node.handling.reicingMin} min
                            </>
                          )}
                        </>
                      ) : node.receiving ? (
                        t("md.receiving", node.receiving)
                      ) : (
                        "–"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
      <FlightSchedule />
    </div>
  );
}

/** Demo-Flugplan mit Ankunft in Ortszeit des Zielflughafens. */
function FlightSchedule() {
  const { t, lang } = useT();
  const head = "px-4 py-2.5 text-left text-xs font-medium text-fg-subtle";
  const cell = "px-4 py-2.5 align-top text-sm";
  const today = new Date();
  const pad = (value: number) => String(value).padStart(2, "0");
  return (
    <Card title={t("md.flights")} subtitle={t("md.flightsHint")} padded={false}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] border-collapse">
          <thead>
            <tr className="border-b border-line">
              <th className={head}>{t("md.col.flight")}</th>
              <th className={head}>{t("md.col.route")}</th>
              <th className={head}>{t("md.col.dep")}</th>
              <th className={head}>{t("md.col.arr")}</th>
              <th className={head}>{t("md.col.duration")}</th>
            </tr>
          </thead>
          <tbody>
            {FLIGHT_SERVICES.map((service) => {
              const from = hubNode(service.fromIata);
              const to = hubNode(service.toIata);
              const { hour, minute } = parseHm(service.depLocal);
              const dep = zonedToUtc(
                from.tz,
                today.getFullYear(),
                today.getMonth() + 1,
                today.getDate(),
                hour,
                minute,
              );
              const arr = localTime(to.tz, dep + service.durationMin * 60_000);
              const depDay = localTime(from.tz, dep).day;
              return (
                <tr key={service.id} className="border-b border-line last:border-0">
                  <td className={`${cell} whitespace-nowrap font-mono text-[13px] font-semibold`}>
                    {service.flightNo}
                  </td>
                  <td className={`${cell} whitespace-nowrap`}>
                    {service.fromIata} → {service.toIata}
                    <span className="mt-0.5 block text-xs text-fg-subtle">
                      {from.city} → {to.city}
                    </span>
                  </td>
                  <td className={`${cell} font-mono text-[13px]`}>{service.depLocal}</td>
                  <td className={`${cell} whitespace-nowrap font-mono text-[13px]`}>
                    {pad(arr.hour)}:{pad(arr.minute)}
                    {arr.day !== depDay && <span className="text-fg-subtle"> +1</span>}
                  </td>
                  <td className={`${cell} whitespace-nowrap text-fg-muted`}>
                    {formatDuration(service.durationMin, lang)}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function Packaging() {
  const { t, l } = useT();
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      {PACKAGING.map((item) => {
        const frozen = item.maxC < 0;
        return (
          <Card
            key={item.id}
            title={l(item.name)}
            actions={
              <Pill
                tone={frozen ? "cold" : "accent"}
                icon={
                  frozen ? (
                    <Snowflake className="h-3 w-3" aria-hidden />
                  ) : (
                    <Thermometer className="h-3 w-3" aria-hidden />
                  )
                }
              >
                {formatTempRange(item.minC, item.maxC)}
              </Pill>
            }
          >
            <p className="text-4xl font-semibold tracking-tight">
              {item.holdTimeH}
              <span className="ml-1 text-base font-medium text-fg-muted">
                h {t("field.holdTime")}
              </span>
            </p>
            <dl className="mt-5 grid gap-y-3">
              <ReadOnly
                label={t("md.coolant")}
                value={
                  item.coolant === "dry_ice"
                    ? `${t("field.dryIce")} · ${item.dryIceKg} kg`
                    : t("md.coolantPcm")
                }
              />
              <ReadOnly label={t("md.payload")} value={`${item.payloadL} l`} />
              <ReadOnly
                label="Re-Icing"
                value={item.reicable ? t("md.reicable") : t("md.notReicable")}
              />
              <ReadOnly label={t("field.qualification")} value={l(item.qualification)} />
            </dl>
          </Card>
        );
      })}
    </div>
  );
}

function Loggers() {
  const { t, l } = useT();
  const role = useApp((state) => state.session.role);
  const shipments = useApp((state) => state.shipments);
  const assigned = useMemo(() => {
    const map = new Map<string, string>();
    for (const shipment of shipments) {
      if (
        shipment.status === "unconfirmed" ||
        shipment.status === "booked" ||
        shipment.status === "in_transit"
      ) {
        map.set(shipment.loggerDeviceId, shipment.id);
      }
    }
    return map;
  }, [shipments]);

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 xl:grid-cols-3">
        {LOGGER_TYPES.map((type) => (
          <Card
            key={type.id}
            title={type.model}
            subtitle={type.connectivity.join(" · ")}
            actions={
              <Pill
                tone={type.mode === "realtime" ? "good" : "idle"}
                icon={
                  type.mode === "realtime" ? (
                    <Radio className="h-3 w-3" aria-hidden />
                  ) : (
                    <Usb className="h-3 w-3" aria-hidden />
                  )
                }
              >
                {t(type.mode === "realtime" ? "md.realtime" : "md.offline")}
              </Pill>
            }
          >
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b border-line">
                  <th className="py-1.5 text-left text-xs font-medium text-fg-subtle">
                    {t("md.sensor")}
                  </th>
                  <th className="py-1.5 text-left text-xs font-medium text-fg-subtle">
                    {t("md.range")}
                  </th>
                  <th className="py-1.5 text-right text-xs font-medium text-fg-subtle">
                    {t("md.accuracy")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {type.sensors.map((sensor) => (
                  <tr key={sensor.kind} className="border-b border-line last:border-0">
                    <td className="py-1.5 pr-2 text-fg">{t(SENSOR_KEY[sensor.kind])}</td>
                    <td className="py-1.5 pr-2 text-xs text-fg-muted">{sensor.range}</td>
                    <td className="whitespace-nowrap py-1.5 text-right font-mono text-xs text-fg-muted">
                      {sensor.accuracy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <dl className="mt-4 grid gap-y-3">
              <ReadOnly
                label={t("field.interval")}
                value={t("field.intervalValue", {
                  measure: type.measureIntervalMin,
                  transmit: type.transmitIntervalMin ?? "–",
                })}
              />
              <ReadOnly
                label={t("md.battery")}
                value={t("md.batteryValue", { days: type.batteryDays })}
              />
              <ReadOnly label={t("field.calibration")} value={l(type.calibration)} />
              <ReadOnly label={t("field.airMode")} value={l(type.airMode)} />
            </dl>
          </Card>
        ))}
      </div>

      {can(role, "network.view_all") ? (
        <Card
          title={t("md.pool")}
          subtitle={t("md.poolHint", {
            free: LOGGER_DEVICES.length - assigned.size,
            total: LOGGER_DEVICES.length,
          })}
        >
          <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {LOGGER_DEVICES.map((device) => {
              const shipmentId = assigned.get(device.id);
              return (
                <li
                  key={device.id}
                  className={`rounded-xl border px-3 py-2 ${
                    shipmentId ? "border-accent/50 bg-accent-soft" : "border-line bg-surface-2"
                  }`}
                >
                  <span className="flex items-center gap-1.5 font-mono text-[13px] font-semibold text-fg">
                    <Cpu className="h-3 w-3 text-fg-subtle" aria-hidden />
                    {device.id}
                  </span>
                  <span className="mt-0.5 block text-xs text-fg-muted">
                    {shipmentId ?? t("md.deviceFree")}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      ) : (
        <p className="flex items-center gap-2 text-xs text-fg-subtle">
          <Lock className="h-3.5 w-3.5" aria-hidden />
          {t("md.poolRestricted")}
        </p>
      )}
    </div>
  );
}

const ENDPOINTS: { method: "GET" | "POST"; path: string; label: TKey }[] = [
  { method: "POST", path: "/api/v1/bookings", label: "api.bookings" },
  { method: "POST", path: "/api/v1/telemetry", label: "api.telemetryPost" },
  { method: "GET", path: "/api/v1/telemetry/{deviceId}?since=", label: "api.telemetryGet" },
  { method: "GET", path: "/api/v1/openapi", label: "api.openapi" },
  { method: "GET", path: "/api/health", label: "api.health" },
];

function Interfaces() {
  const { t } = useT();
  const role = useApp((state) => state.session.role);
  const deviceId = LOGGER_DEVICES[0]?.id ?? "";
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{
    request: TelemetryMessage;
    status: number;
    response: unknown;
    buffered?: number;
  } | null>(null);

  const sendTest = async () => {
    setBusy(true);
    const now = new Date();
    const message: TelemetryMessage = {
      deviceId,
      messageId: `test-${now.getTime()}`,
      sentAt: now.toISOString(),
      readings: [
        {
          seq: Math.floor(now.getTime() / 1000),
          recordedAt: now.toISOString(),
          temperatureC: 5.2,
          ambientC: 19.4,
          lightLux: 0,
          shockG: 0.1,
          batteryPct: 96,
          location: { lat: 50.1591608, lng: 8.5363859, accuracyM: 12, source: "gnss" },
        },
      ],
    };
    try {
      const response = await fetch("/api/v1/telemetry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(message),
      });
      const body: unknown = await response.json();
      const list = await fetch(`/api/v1/telemetry/${deviceId}`, { cache: "no-store" });
      const buffered = list.ok ? ((await list.json()) as { count: number }).count : undefined;
      setResult({ request: message, status: response.status, response: body, buffered });
    } catch (error) {
      setResult({
        request: message,
        status: 0,
        response: { message: error instanceof Error ? error.message : String(error) },
      });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <Card title={t("api.title")} subtitle={t("api.subtitle")} padded={false}>
        <ul>
          {ENDPOINTS.map((endpoint) => (
            <li
              key={endpoint.method + endpoint.path}
              className="flex flex-wrap items-baseline gap-x-3 gap-y-1 border-b border-line px-5 py-3 last:border-0"
            >
              <Pill tone={endpoint.method === "POST" ? "violet" : "good"}>{endpoint.method}</Pill>
              <code className="font-mono text-[13px] text-fg">{endpoint.path}</code>
              <span className="text-sm text-fg-muted">{t(endpoint.label)}</span>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title={t("api.testTitle")}
        subtitle={t("api.testHint", { device: deviceId })}
        actions={
          can(role, "interfaces.test") ? (
            <Button
              icon={<Send className="h-4 w-4" aria-hidden />}
              onClick={sendTest}
              disabled={busy}
            >
              {t("api.testSend")}
            </Button>
          ) : (
            <Pill tone="idle" icon={<Lock className="h-3 w-3" aria-hidden />}>
              {t("api.testRestricted")}
            </Pill>
          )
        }
      >
        {result ? (
          <div className="flex flex-col gap-4">
            <p
              className="flex flex-wrap items-center gap-2 text-sm text-fg-muted"
              aria-live="polite"
            >
              <Pill tone={result.status === 202 ? "good" : "bad"}>HTTP {result.status || "–"}</Pill>
              {result.buffered !== undefined && t("api.testBuffered", { count: result.buffered })}
            </p>
            <div className="grid gap-4 lg:grid-cols-2">
              <JsonBlock label={t("api.request")} value={result.request} />
              <JsonBlock label={t("api.response")} value={result.response} />
            </div>
          </div>
        ) : (
          <JsonBlock
            label="curl"
            value={`curl -X POST "$BASE_URL/api/v1/telemetry" \\
  -H "Content-Type: application/json" \\
  -H "X-ColdChain-Signature: sha256=$(printf '%s' "$BODY" | openssl dgst -sha256 -hmac "$COLDCHAIN_WEBHOOK_SECRET" -hex | sed 's/^.* //')" \\
  -d "$BODY"`}
          />
        )}
        <p className="mt-4 text-xs leading-relaxed text-fg-subtle">{t("api.note")}</p>
      </Card>
    </div>
  );
}
