/**
 * Thermoverpackungen und Datenlogger.
 *
 * Modelle und Kennwerte sind Demodaten mit branchenüblichen Größenordnungen
 * (Haltezeiten passiver Systeme, Messgenauigkeit, Mess- und Sendeintervalle).
 * Sie beschreiben keine Produkte eines bestimmten Herstellers.
 */
import type { LoggerDevice, LoggerType, PackagingType } from "@/engine/types";

export const PACKAGING: PackagingType[] = [
  {
    id: "pkg-2-8-48",
    name: { de: "Passive Thermobox 2–8 °C · 48 h", en: "Passive thermal shipper 2–8 °C · 48 h" },
    minC: 2,
    maxC: 8,
    holdTimeH: 48,
    coolant: "pcm",
    reicable: true,
    payloadL: 12,
    chargeableKg: 14,
    qualification: {
      de: "Qualifiziert gegen Sommer- und Winterprofil (angelehnt an ISTA 7D)",
      en: "Qualified against summer and winter profile (based on ISTA 7D)",
    },
  },
  {
    id: "pkg-2-8-72",
    name: { de: "Passive Thermobox 2–8 °C · 72 h", en: "Passive thermal shipper 2–8 °C · 72 h" },
    minC: 2,
    maxC: 8,
    holdTimeH: 72,
    coolant: "pcm",
    reicable: true,
    payloadL: 28,
    chargeableKg: 21,
    qualification: {
      de: "Qualifiziert gegen Sommer- und Winterprofil (angelehnt an ISTA 7D)",
      en: "Qualified against summer and winter profile (based on ISTA 7D)",
    },
  },
  {
    id: "pkg-dry-ice-120",
    name: { de: "Trockeneis-Box −80 °C · 120 h", en: "Dry ice shipper −80 °C · 120 h" },
    minC: -90,
    maxC: -60,
    holdTimeH: 120,
    coolant: "dry_ice",
    reicable: true,
    payloadL: 18,
    dryIceKg: 22,
    chargeableKg: 34,
    qualification: {
      de: "UN 1845, Gefahrgutklasse 9; Luftfracht nach IATA-DGR, Verpackungsanweisung 954",
      en: "UN 1845, class 9; air freight per IATA DGR packing instruction 954",
    },
  },
];

export const LOGGER_TYPES: LoggerType[] = [
  {
    id: "log-rt-cell",
    model: "RT-Cell 4G",
    mode: "realtime",
    connectivity: ["LTE-M", "NB-IoT", "2G (Fallback)"],
    probe: "internal",
    sensors: [
      { kind: "temperature", range: "−30 … +60 °C", accuracy: "±0,5 °C" },
      { kind: "light", range: "0 … 10 000 lx", accuracy: "±10 %" },
      { kind: "shock", range: "0 … 16 g (3 Achsen)", accuracy: "±0,1 g" },
      { kind: "humidity", range: "0 … 100 % rF", accuracy: "±3 % rF" },
      { kind: "location", range: "GNSS, Mobilfunkzelle", accuracy: "10 m … 2 km" },
      { kind: "battery", range: "0 … 100 %", accuracy: "±5 %" },
    ],
    measureIntervalMin: 5,
    transmitIntervalMin: 15,
    batteryDays: 60,
    minC: -30,
    maxC: 60,
    calibration: {
      de: "3-Punkt-Kalibrierung, Zertifikat nach ISO/IEC 17025, gültig 12 Monate",
      en: "3-point calibration, ISO/IEC 17025 certificate, valid 12 months",
    },
    airMode: {
      de: "Automatischer Flugmodus: Messung läuft weiter, Übertragung nach der Landung",
      en: "Automatic flight mode: logging continues, data is sent after landing",
    },
    packagingIds: ["pkg-2-8-48", "pkg-2-8-72"],
  },
  {
    id: "log-rt-cryo",
    model: "RT-Cryo PT100",
    mode: "realtime",
    connectivity: ["LTE-M", "NB-IoT"],
    probe: "external_pt100",
    sensors: [
      { kind: "temperature", range: "−200 … +50 °C (externer PT100)", accuracy: "±1,0 °C" },
      { kind: "light", range: "0 … 10 000 lx", accuracy: "±10 %" },
      { kind: "shock", range: "0 … 16 g (3 Achsen)", accuracy: "±0,1 g" },
      { kind: "location", range: "GNSS, Mobilfunkzelle", accuracy: "10 m … 2 km" },
      { kind: "battery", range: "0 … 100 %", accuracy: "±5 %" },
    ],
    measureIntervalMin: 5,
    transmitIntervalMin: 15,
    batteryDays: 45,
    minC: -200,
    maxC: 50,
    calibration: {
      de: "Kalibrierung bei −80 °C und −20 °C, Zertifikat nach ISO/IEC 17025",
      en: "Calibrated at −80 °C and −20 °C, ISO/IEC 17025 certificate",
    },
    airMode: {
      de: "Automatischer Flugmodus; Elektronik außerhalb der Kältezone, Fühler im Nutzraum",
      en: "Automatic flight mode; electronics outside the cold zone, probe inside the payload",
    },
    packagingIds: ["pkg-dry-ice-120"],
  },
  {
    id: "log-usb-pdf",
    model: "USB-PDF 2–8",
    mode: "offline",
    connectivity: ["USB (PDF-Bericht am Ziel)"],
    probe: "internal",
    sensors: [{ kind: "temperature", range: "−30 … +70 °C", accuracy: "±0,5 °C" }],
    measureIntervalMin: 10,
    batteryDays: 365,
    minC: -30,
    maxC: 70,
    calibration: {
      de: "Werkskalibrierung, Zertifikat nach ISO/IEC 17025",
      en: "Factory calibration, ISO/IEC 17025 certificate",
    },
    airMode: {
      de: "Keine Funkübertragung; als Zweitlogger ohne Einschränkung im Flug",
      en: "No radio transmission; unrestricted in flight as secondary logger",
    },
    packagingIds: ["pkg-2-8-48", "pkg-2-8-72"],
  },
];

function devices(typeId: string, prefix: string, count: number, firmware: string): LoggerDevice[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${String(240117 + index * 7).padStart(6, "0")}`,
    typeId,
    firmware,
    calibrationValidUntil: `2027-${String(((index * 2) % 9) + 3).padStart(2, "0")}-28`,
  }));
}

/** Gerätepool der Leitstelle */
export const LOGGER_DEVICES: LoggerDevice[] = [
  ...devices("log-rt-cell", "RTC", 24, "4.2.1"),
  ...devices("log-rt-cryo", "RTX", 12, "2.8.0"),
];

const packagingIndex = new Map(PACKAGING.map((item) => [item.id, item]));
const loggerTypeIndex = new Map(LOGGER_TYPES.map((item) => [item.id, item]));
const deviceIndex = new Map(LOGGER_DEVICES.map((item) => [item.id, item]));

export function getPackaging(id: string): PackagingType {
  const item = packagingIndex.get(id);
  if (!item) throw new Error(`Unbekannte Verpackung: ${id}`);
  return item;
}

export function getLoggerType(id: string): LoggerType {
  const item = loggerTypeIndex.get(id);
  if (!item) throw new Error(`Unbekannter Loggertyp: ${id}`);
  return item;
}

export function findDevice(id: string): LoggerDevice | undefined {
  return deviceIndex.get(id);
}
