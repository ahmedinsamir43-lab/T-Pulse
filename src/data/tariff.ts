/**
 * Demo-Tarif für Preisauskunft und Buchung. Alle Sätze sind erfunden und dienen der
 * Darstellung einer transparenten Kalkulation; sie sind weder ein Angebot eines
 * Unternehmens noch Marktpreise. Beträge netto in Euro. `cost` ist der angenommene Einstand der
 * Leistung und nur für die Leitstelle sichtbar.
 */
export interface Rate {
  price: number;
  cost: number;
}

export const TARIFF = {
  id: "DEMO-2026-1",
  currency: "EUR" as const,
  /**
   * Ziel-Deckungsbeitrag der Leitstelle in Prozent des Auftragswerts (Vorgabe; in der
   * Kalkulation änderbar). Sendungen darunter gelten als nicht wirtschaftlich.
   */
  targetMarginPct: 30,
  /** Verpackung einschließlich Konditionierung, Kühlmittel und Rückführung */
  packaging: {
    "pkg-2-8-48": { price: 185, cost: 118 },
    "pkg-2-8-72": { price: 265, cost: 172 },
    "pkg-dry-ice-120": { price: 345, cost: 228 },
  } as Record<string, Rate>,
  /** Datenlogger je Sendung einschließlich Kalibriernachweis und Datenbereitstellung */
  logger: {
    "log-rt-cell": { price: 48, cost: 27 },
    "log-rt-cryo": { price: 78, cost: 46 },
    "log-usb-pdf": { price: 16, cost: 7 },
  } as Record<string, Rate>,
  /** Überwachung durch die Leitstelle rund um die Uhr */
  monitoring: { price: 120, cost: 42 },
  /** Temperaturgeführter Direktkurier */
  road: { base: 68, perKm: 1.55, min: 98, costShare: 0.7 },
  /** Abholung zwischen 20 und 6 Uhr Ortszeit bzw. am Wochenende */
  nightPickup: { price: 65, cost: 45 },
  weekendPickup: { price: 85, cost: 60 },
  /**
   * Zuschläge für kurzen Vorlauf zwischen Anfrage bzw. Buchung und Abholung: unter 24 Stunden
   * der Kurzfristzuschlag, unter zwölf Stunden stattdessen der Expresszuschlag
   */
  shortNotice: { withinH: 24, price: 60, cost: 32 },
  express: { withinH: 12, price: 95, cost: 50 },
  exportHandling: { price: 95, cost: 62 },
  importClearance: { price: 150, cost: 105 },
  transfer: { price: 90, cost: 58 },
  reicing: { pcm: { price: 140, cost: 92 }, dry_ice: { price: 190, cost: 130 } },
  /** Luftfracht je Flug nach Entfernung: Satz je frachtpflichtigem kg, mindestens `min` */
  air: {
    bands: [
      { maxKm: 1500, perKg: 2.1, min: 165 },
      { maxKm: 5000, perKg: 4.6, min: 250 },
      { maxKm: 9000, perKg: 6.9, min: 330 },
      { maxKm: Number.POSITIVE_INFINITY, perKg: 8.6, min: 410 },
    ],
    costShare: 0.78,
  },
  /** Treibstoff- und Sicherheitszuschlag je frachtpflichtigem kg und Flug */
  fuelSecurity: { perKg: 1.3, costShare: 0.95 },
  /** Gefahrgutannahme Trockeneis (UN 1845) je Flug */
  dryIceDg: { price: 85, cost: 55 },
  /** Umbuchung nach bestätigter Umplanung, je geändertem Flug */
  rebooking: { price: 80, cost: 60 },
};
