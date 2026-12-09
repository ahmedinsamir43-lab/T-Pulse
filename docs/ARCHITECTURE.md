# Architektur und Modellannahmen

## Grundsatz

T°Pulse ist eine Next.js-Anwendung (App Router, `output: "standalone"`). Die Fachlogik liegt als
reines, frameworkfreies TypeScript in `src/engine` und ist ohne Browser testbar. Der Zustand der Demo
(Sendungen, Audit Trail, Rolle, Sprache) lebt im Browser (`localStorage`, Schlüssel
`tpulse:state:v1`); es gibt keine Datenbank. Der Server stellt nur die Schnittstellen bereit.

```
Browser                                   Server (Next.js / Cloud Run)
┌───────────────────────────────┐         ┌──────────────────────────────────┐
│ UI (components, app)          │  HTTP   │ /api/v1/bookings   Validierung   │
│ Store (zustand + persist)     │ ──────▶ │ /api/v1/telemetry  Webhook, HMAC │
│ Engine (rbac, booking, audit) │         │ /api/v1/telemetry/{id}  Pull     │
└───────────────────────────────┘         │ Telemetrie-Puffer (Arbeitsspeicher)
                                          └──────────────────────────────────┘
```

## Rollen und Sichtbarkeit

Drei Rollen: `site` (Studienzentrum), `sponsor`, `control` (Leitstelle). `src/engine/rbac.ts` enthält
die Rechtematrix und die Projektion `projectShipment`. Der Klarname eines Patienten wird für alle
Rollen außer dem buchenden Studienzentrum aus dem Datensatz entfernt, bevor er die Oberfläche
erreicht. Auch die Leitstelle arbeitet nur mit dem Pseudonym (Subject-ID).

Grenze der Demo: Der Rollenumschalter ersetzt keine Anmeldung. Alle Daten liegen im selben
Browser-Speicher; die Projektion zeigt das Zielverhalten, ist aber keine Zugriffskontrolle gegen
einen Nutzer mit Zugriff auf die Entwicklerwerkzeuge. Für den Produktivbetrieb gehören
Authentifizierung und Projektion auf den Server.

## Audit Trail

`src/engine/audit.ts`: Einträge werden nur angehängt. Jeder Eintrag trägt Zeitstempel (UTC), Rolle,
Handelnden, Aktion, Pflichtbegründung, den Hash des Vorgängers und den eigenen SHA-256-Hash über eine
kanonische Darstellung. `verifyChain` prüft die Kette und nennt den ersten gebrochenen Eintrag.

Das Verfahren macht Änderungen **erkennbar**, nicht unmöglich. Wer den Speicher vollständig
kontrolliert, kann die Kette neu berechnen. Für echte 21-CFR-Part-11-Konformität fehlen der Demo
unter anderem: authentifizierte Benutzer mit elektronischer Signatur, serverseitiger, schreibgeschützter
Speicher (WORM), vertrauenswürdige Zeitquelle und eine validierte Systemumgebung.

## Buchung

`src/engine/booking.ts` belegt eine Buchung aus den Stammdaten der Studie vor (Relation, Verpackung,
Loggertyp, Zentrallabor) und weist den nächsten freien Datenlogger aus dem Pool zu. Das Auto-Booking
sendet einen Auftrag im Format `InboundBookingOrder` an `POST /api/v1/bookings`. Der Server prüft
Studie, Zentrum, Zeitfenster und Pflichtfelder und antwortet mit einer Buchungsbestätigung; die
Sendung selbst legt der Browser im Store an, weil die Demo keine serverseitige Persistenz hat.

## Datenlogger

`src/integrations/logger.ts` definiert den Vertrag so, wie ihn gängige Echtzeit-Logger anbieten:

- **Push (Webhook):** Das Gerät bzw. die Hersteller-Cloud sendet Messpakete an
  `POST /api/v1/telemetry`. Felder je Messung: laufende Nummer, Messzeit, Produkt- und
  Umgebungstemperatur, Licht (Boxöffnung), Schock, Batterie, optional Position. Doppelte Messungen
  werden über die laufende Nummer erkannt.
- **Pull:** `LoggerProvider.fetchReadings(deviceId, since)`; `HttpLoggerProvider` liest gegen
  `GET /api/v1/telemetry/{deviceId}`.
- **Absicherung:** HMAC-SHA256 über den Body im Header `X-TPulse-Signature`, wenn
  `TPULSE_WEBHOOK_SECRET` gesetzt ist.

Die drei Loggertypen sind generische Geräteklassen (Mobilfunk-Echtzeitlogger, Kryo-Logger mit
PT100-Fühler, USB-PDF-Logger) und keine Produkte eines bestimmten Herstellers. Für die Anbindung
eines realen Herstellers ist ein Adapter nötig, der dessen Format auf `TelemetryMessage` abbildet.

Im Flug senden Mobilfunk-Logger nicht (Flugmodus); die Messung läuft weiter und wird nach der
Landung nachgeliefert. Dieses Verhalten wird die Simulation in M3 abbilden.

Grenze der Demo: Der Telemetrie-Puffer liegt im Arbeitsspeicher einer Serverinstanz. Er geht beim
Neustart verloren und wird zwischen mehreren Cloud-Run-Instanzen nicht geteilt.

## Geodaten und Routen

- Koordinaten der Standorte: Geokodierung über Nominatim (OpenStreetMap).
- `src/data/hqRoutes.ts`: vier Straßenrouten von der TSafe-Zentrale zu CargoCity Süd und CargoCity
  Nord (Tor 26), einmalig mit OSRM berechnet und als statische Daten abgelegt. Die App ruft zur
  Laufzeit keinen Routing-Dienst auf. Fahrzeiten sind Free-Flow-Werte ohne Verkehrslage.
- Übrige Straßenstrecken: Luftlinie (Haversine) × Umwegfaktor 1,3 (`src/engine/geo.ts`).
- Flugstrecken: Großkreis.

## Herkunft übernommener Logik

Aus dem Projekt `route-optimizer` wurden Ansätze übernommen und nach TypeScript übertragen; es wird
kein Code von dort importiert oder zur Laufzeit aufgerufen.

| T°Pulse            | Vorbild im Route-Optimizer                 |
| ------------------ | ------------------------------------------ |
| `engine/geo.ts`    | Haversine und Umwegfaktor (`tms/geo.py`)   |
| `engine/audit.ts`  | Audit-Eintragsmodell, ergänzt um Hashkette |
| `engine/rbac.ts`   | Rechtematrix nach Rolle (`tms/auth.py`)    |
| `app/globals.css`  | Design-Tokens über CSS-Variablen           |
| `components/map/*` | Leaflet-Einbindung mit dynamischem Import  |

## Ausblick auf M2 bis M4 (geplante Modellannahmen)

- Fiktiver Flugplan auf realen Relationen; keine Anbindung an Airline-Systeme.
- Vereinfachtes thermisches Modell (Newtonsche Abkühlung plus Kühlmittelreserve), reproduzierbar
  über einen festen Startwert.
- Umroutung und Re-Icing als **Vorschlag** der Engine, den die Leitstelle mit Begründung bestätigt.
  Eine vollautomatische Flugumbuchung wird bewusst nicht simuliert, weil sie in der Praxis an
  Kapazitätsbestätigung, Frachtbrief (AWB), Zollvoranmeldung und Gefahrgutannahme (Trockeneis, UN 1845) gebunden ist.
