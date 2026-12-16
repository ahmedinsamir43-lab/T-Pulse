# Architektur und Modellannahmen

## Grundsatz

ColdChain Control ist eine Next.js-Anwendung (App Router, `output: "standalone"`). Die Fachlogik liegt als
reines, frameworkfreies TypeScript in `src/engine` und ist ohne Browser testbar. Der Zustand der Demo
(Sendungen, Audit Trail, Rolle, Sprache) lebt im Browser (`localStorage`, Schlüssel
`coldchain:state:v1`); es gibt keine Datenbank. Der Server stellt nur die Schnittstellen bereit.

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

Ein Studienzentrum sieht die Sendungen, die es versendet, und die, die es empfängt
(Prüfpräparate); ein Sponsor die Sendungen seiner Studien. Beide verfolgen Position,
Meilensteine, Telemetrie und Warnungen live, melden aber keine Störungen, planen nicht um und
quittieren keine Warnungen. Beide fragen Preise an und buchen: das Zentrum seine eigenen Abgänge,
der Sponsor für die Versender seiner Studien (er sieht dabei nur Pseudonyme). Preise sehen alle
Rollen (`price.view`), Einstandskosten und Deckungsbeitrag nur die Leitstelle (`cost.view`);
`projectShipment` entfernt die Kosten aus dem Datensatz der Kunden.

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
Loggertyp, Zentrallabor) und weist den nächsten freien Datenlogger aus dem Pool zu. Zur Anfrage
zeigt die Maske buchbare Angebote mit Preis (siehe „Preise und Angebote“). Das Auto-Booking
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
- **Absicherung:** HMAC-SHA256 über den Body im Header `X-ColdChain-Signature`, wenn
  `COLDCHAIN_WEBHOOK_SECRET` gesetzt ist.

Die drei Loggertypen sind generische Geräteklassen (Mobilfunk-Echtzeitlogger, Kryo-Logger mit
PT100-Fühler, USB-PDF-Logger) und keine Produkte eines bestimmten Herstellers. Für die Anbindung
eines realen Herstellers ist ein Adapter nötig, der dessen Format auf `TelemetryMessage` abbildet.

Im Flug senden Mobilfunk-Logger nicht (Flugmodus); die Messung läuft weiter und wird nach der
Landung nachgeliefert. Die Simulation bildet das ab (siehe „Simulation, Telemetrie und
Warnungen“). `SimulatedLoggerProvider` stellt die simulierten Messungen über dieselbe
Schnittstelle `LoggerProvider` bereit wie ein realer Anbieter.

Grenze der Demo: Der Telemetrie-Puffer liegt im Arbeitsspeicher einer Serverinstanz. Er geht beim
Neustart verloren und wird zwischen mehreren Cloud-Run-Instanzen nicht geteilt.

## Geodaten und Routen

- Koordinaten der Standorte: Geokodierung über Nominatim (OpenStreetMap).
- `src/data/hqRoutes.ts`: vier Straßenrouten von der Zentrale Frankfurt zu CargoCity Süd und CargoCity
  Nord (Tor 26), einmalig mit OSRM berechnet und als statische Daten abgelegt. Die App ruft zur
  Laufzeit keinen Routing-Dienst auf. Fahrzeiten sind Free-Flow-Werte ohne Verkehrslage.
- Übrige Straßenstrecken: Luftlinie (Haversine) × Umwegfaktor 1,3 (`src/engine/geo.ts`).
- Flugstrecken: Großkreis.

## Routing und Haltezeit

`src/engine/routing.ts` bewertet eine Transportkette in einem Vorwärtsdurchlauf (`evaluate`):

1. **First Mile:** Abholung → Abflughafen. Ab der Zentrale Frankfurt auf der vermessenen Route
   (Fahrzeit ohne Verkehr × 1,25 + 10 min Übergabe), sonst Luftlinie × 1,3 mit Geschwindigkeit nach
   Entfernungsklasse (35, 60 oder 75 km/h).
2. **Main Leg:** Exportabfertigung bis zum Abflug, Flüge, Umladung am Hub, Importabfertigung. Die
   Mindestzeiten je Flughafen stehen in den Stammdaten. Flüge sind feste Termine: Eine Verspätung
   davor wird vom Puffer aufgefangen, oder der Anschluss ist verpasst; dahinter bleibt die Prognose
   offen, bis die Leitstelle umplant.
3. **Last Mile:** Zielflughafen → Empfänger; Zustellung nur innerhalb der Warenannahme.

Der Durchlauf läuft zweimal: ohne Störungen (Soll) und mit den gemeldeten Störungen (Prognose).
Gespeichert wird nur der Planungsstand (`RouteState`: Weg, Abholzeit, Version); der Zeitplan wird
daraus berechnet und kann nicht veralten.

**Haltezeit.** Die qualifizierte Haltezeit läuft ab Pack-out bei der Abholung. Ein Re-Icing beendet
den Abschnitt und startet einen neuen. Maßgeblich ist die kleinste Reserve über alle Abschnitte:

| Reserve                 | Bewertung            |
| ----------------------- | -------------------- |
| ≥ Sicherheitspuffer     | im Plan (grün)       |
| 0 bis Sicherheitspuffer | gefährdet (gelb)     |
| negativ                 | überschritten (rot)  |
| Anschluss verpasst      | Prognose offen (rot) |

Sicherheitspuffer: 10 % der Haltezeit, mindestens 4 h.

**Erstplanung** (`planInitial`). Gesucht wird über den Flugplan, direkt oder mit einer Umladung.
Die Abholung wird passend zum ersten Flug gelegt (Abflug − Exportabfertigung − Fahrzeit − 30 min),
frühestens zum gebuchten Zeitpunkt. Gewählt wird die früheste sichere Zustellung ohne Re-Icing; bei
Gleichstand die Kette mit der kürzesten Zeit unterwegs.

**Umplanung** (`proposeOptions`). Alles vor der frühesten Störung gilt als geschehen und bleibt
unverändert (Abholzeit, geflogene Flüge, passierte Re-Icing-Stationen). Dahinter sucht die Engine
andere Flüge, Wege über einen Hub, Ausweichflughäfen mit Road Feeder, eine andere vermessene
Straßenroute und Re-Icing an Stationen mit dieser Fähigkeit. Re-Icing wird nur angeboten, wo die
Kette ohne es nicht sicher ist. Je Maßnahmenart bleibt die beste Option; Optionen, die eine
einfachere nicht übertreffen, entfallen. Reihenfolge: sicher vor riskant, früh vor spät, große
Reserve vor kleiner. Die Vorschläge sind deterministisch; bei der Übernahme berechnet der Store sie
erneut und prüft die gewählte Option.

**Vereinfachungen.**

- Der Flugplan (`src/data/flights.ts`) ist erfunden und verkehrt täglich; Kapazität, Buchungsschluss
  je Airline und Embargos sind nicht abgebildet.
- Re-Icing an Abflughafen und Hub läuft vor der Abfertigung und verlängert die Bodenzeit; am
  Zielflughafen läuft es unter Zollaufsicht parallel zur Importabfertigung.
- Die Haltezeit im Plan wird als feste Dauer gerechnet. Den Einfluss der Umgebungstemperatur
  bildet das Wärmemodell der Telemetrie ab; beide Sichten können auseinanderliegen (eine Kette
  kann im Plan knapp sein und thermisch halten, und umgekehrt).
- Umplanung ist zeitabhängig: Abholung und Straßenroute lassen sich nur vor der Abholung ändern,
  abgeflogene Flüge und Flüge mit weniger als 60 Minuten Vorlauf gelten als fest, ein begonnenes
  Re-Icing bleibt. Ein neu angeordnetes Re-Icing beginnt frühestens zur Zeit der Entscheidung.
- Warenannahme täglich im selben Fenster; Wochenenden und Feiertage sind nicht abgebildet.

## Simulation, Telemetrie und Warnungen

**Uhr.** Die Simulationsuhr (`store/clock.ts`, `store/driver.ts`) ist die Systemzeit der Demo. Sie
beginnt um 02:00 Uhr Berliner Zeit am Tag des ersten Aufrufs, läuft nur vorwärts und wird als
Prüfpunkt gespeichert. Bei 1× vergeht je Sekunde eine simulierte Minute. Alle Zeitstempel,
auch die des Audit Trails, sind Simulationszeit. Das ist für eine Demo richtig und für ein
Produktivsystem falsch: dort gehört die Zeit einer vertrauenswürdigen Serveruhr.

**Fortschreiben.** `engine/simulation.ts` bringt die Sendungen als reine Funktion auf den Stand
der Uhr: Abholung und Zustellung als Statuswechsel, dazu neu erkannte Warnungen. Der Store
schreibt aus den Ereignissen den Audit Trail, in zeitlicher Reihenfolge und mit der Zeit des
Ereignisses.

**Telemetrie.** Messwerte werden nicht gespeichert, sondern aus Sendung, Plan und Störungen
berechnet (`engine/telemetry.ts`): deterministisch (Streuung aus der Geräte-ID) und kausal
(spätere Ereignisse ändern keine früheren Werte). Das Wärmemodell ist bewusst einfach:

- Die Box hat eine Kühlmittelreserve, die mit der Wärmelast sinkt. Bezugspunkt ist die
  qualifizierte Haltezeit bei 23 °C Umgebung; wärmere Umgebung verbraucht die Reserve schneller.
- Solange Reserve vorhanden ist, liegt die Produkttemperatur nahe der Solltemperatur (Mitte des
  Bereichs, bei Trockeneis −78,5 °C) mit einem kleinen Anteil der Umgebung. Unter 15 % Reserve
  nähert sie sich mit einer Zeitkonstante von 20 Minuten der Umgebung an.
- Umgebung: Fahrzeug 19 °C, Lager 21 °C, Frachtraum 17 °C, Zollverschluss ohne Temperaturführung
  26 °C, Vorfeld in der Sonne 45 °C.
- Re-Icing ist ein Tausch im Kühlraum zu Beginn des Aufenthalts: die Reserve ist danach voll, der
  Lichtsensor schlägt an, Wärme dringt nicht ein. Eine Zollbeschau öffnet die Box ungeplant.

Nicht abgebildet: Tagesgang und Klima des Standorts, Masse und Beladung, Sommer- und Winterprofil
der Qualifizierung. Die Kurven zeigen das Zusammenspiel der Funktionen, keine Vorhersage für
eine reale Verpackung.

**Übertragung.** Echtzeit-Logger senden im Sendeintervall, im Flug gar nicht und nach der Landung
mit zehn Minuten Verzögerung alles Gepufferte; bei der Zustellung wird der Speicher ausgelesen.
Jede Messung trägt die Zeit, zu der sie in der Leitstelle vorlag. Warnungen entstehen nur aus
empfangenen Messungen, im Flug also erst nach der Landung.

**Warnungen** (`engine/alerts.ts`):

| Typ                 | Schwere            | Auslöser                                                                 |
| ------------------- | ------------------ | ------------------------------------------------------------------------ |
| Temperaturtrend     | Warnung            | lineare Regression über 45 min; Grenze in ≤ 3 h und vor Zustellung + 2 h |
| Temperaturexkursion | kritisch           | Messwert außerhalb des Bereichs                                          |
| Haltezeit           | Warnung / kritisch | Reserve im Plan unter dem Sicherheitspuffer / überschritten              |
| Anschluss verpasst  | kritisch           | Flug gestrichen oder nicht mehr erreichbar                               |
| Box geöffnet        | Hinweis / Warnung  | Licht über 50 lx: geplant beim Re-Icing / sonst                          |
| Schock              | Warnung            | Stoß ab 6 g                                                              |
| Batterie            | Warnung            | unter 20 %                                                               |

Der Temperaturtrend zählt nur, wenn er sich von der Solltemperatur entfernt, mindestens
0,3 °C/h beträgt und zweimal in Folge erkannt wird; rund um eine Boxöffnung wird er 25 Minuten
lang nicht bewertet. Warnungen ab „Warnung“ quittiert die Leitstelle mit einer Bewertung.

**Demo-Uhr der Buchungsschnittstelle.** Die Buchungsmaske sendet die Simulationszeit im Header
`X-ColdChain-Demo-Clock`; `POST /api/v1/bookings` prüft „abholbereit ab“ gegen diese Zeit. Mit
`COLDCHAIN_DEMO_CLOCK=off` wird der Header ignoriert.

## Preise und Angebote

**Kalkulation.** `engine/pricing.ts` leitet den Preis aus der Transportkette ab: `quoteFor` erzeugt
je Schritt des Plans eine Position (Straße nach Kilometern, Luftfracht je Flug nach Entfernungsband
und frachtpflichtigem Gewicht, Abfertigung, Umladung, Re-Icing, Verzollung) und ergänzt Verpackung,
Datenlogger, Überwachung sowie Zuschläge (Kurzfrist bei weniger als 24 h Vorlauf zwischen Buchung und Abholung, stattdessen
Express bei weniger als 12 h, siehe `leadSurcharge`; bei Anfragen zählt der Vorlauf ab Eingang
der Anfrage; Nacht- und
Wochenendabholung nach Ortszeit des Versenders, Gefahrgut bei Trockeneis). Jede Position trägt
Preis, angenommenen Einstand und ihren Rechenweg (`basis`: Pauschale, Grundbetrag plus Kilometer,
Kilogramm mal Satz, Mindestbetrag). Die Sätze stehen in `data/tariff.ts`.

**Wirtschaftlichkeit.** `engine/costing.ts` wertet die Positionen für die Leitstelle aus:
Deckungsbeitrag, Zielpreis (Einstand geteilt durch eins minus Ziel-Deckungsbeitrag) und Abstand
zum Ziel je Sendung, die Gliederung nach Leistungsart, das Gesamtbild aller berechneten Sendungen
und die Ketten des Transportkalkulators (`costedOptions`, dieselben Angebote wie in der Buchung).
Eigene Sätze kennt das Modul nicht. Der Ziel-Deckungsbeitrag liegt im Store (`targetMarginPct`,
Vorgabe aus dem Tarif); `setTargetMargin` ist der Leitstelle vorbehalten und schreibt einen
Audit-Eintrag. Kunden erhalten keine Auswertung, weil ihren Daten die Einstandskosten fehlen.

**Anfrage und Freigabe.** `engine/requests.ts` enthält die Regeln des Buchungswegs: Eine Relation
ist das Paar aus Studie und Versender; `directBooking` erlaubt Kunden die Sofortbuchung nur mit
Preisvereinbarung, der Leitstelle immer. `minReleasePrice` ist der Zielpreis der gewählten Kette,
`releasedQuote` hängt die Differenz zwischen Tarif- und Angebotspreis als eigene Position ohne
Einstand an, `validUntil` begrenzt ein Angebot auf 24 Stunden bzw. die Abholzeit, `visibleRequests`
filtert je Rolle und entfernt Einstand und Klarnamen, `relationStats` liefert Buchungen und
Deckungsbeitrag je Relation samt Empfehlung ab zwei Buchungen, `customerStats` fasst sie je
Auftraggeber zusammen (Buchungen, Stornos, offene Anfragen, letzte Buchung). Der Store hält `requests` und
`agreements` und setzt die Regel an einer Stelle durch: `gate` lehnt jede Buchung ab, die für
Kunden ohne Vereinbarung käme (`price_on_request`) oder unter dem Ziel-Deckungsbeitrag läge
(`below_target`), gleich ob sie vom Bildschirm, aus der Handy-App oder über die Schnittstelle
kommt. `releaseRequest` verweigert Preise unter dem Zielpreis, `acceptRequest` bucht die
freigegebene Kette zum freigegebenen Preis, und die Uhr lässt abgelaufene Angebote verfallen. Jeder
Schritt schreibt einen Audit-Eintrag am Vorgang (`request.*`, `agreement.*`).

**Wirtschaftlichkeit auf jedem Weg.** Maßgeblich ist stets `targetMarginPct` aus dem Store. Geprüft
wird an jeder Stelle, an der eine Buchung entsteht oder verbindlich wird: `gate` (Bildschirm,
Handy-App, Schnittstelle, auch für die Leitstelle), `releaseRequest` (Zielpreis),
`acceptRequest` (freigegebenes Angebot gegen das jetzt geltende Ziel) und `confirmBooking`.
`store` lehnt jede Buchung ohne Preis ab. `tariffCheck` rechnet die Tarifangebote einer Relation
für eine Abholung mit 48 Stunden Vorlauf und meldet `ok`, `partial`, `below` oder `none`;
`setAgreement` und die Freigabe mit Vereinbarung erteilen nur bei `ok`. `setTargetMargin` zieht
freigegebene Angebote unter dem neuen Ziel zurück (`request.withdraw`, Status wieder `open`).
Nicht blockiert wird die Umplanung einer laufenden Sendung im Störfall: Dort geht die Kühlkette
vor, die Mehrkosten stehen als Preisänderung am Auftrag.

**Bestätigung vor dem Start.** `needsConfirmation` ist die Umkehrung von `directBooking`: Bucht
ein Kunde ohne Preisvereinbarung, legt `acceptRequest` die Sendung im Status `unconfirmed` an.
`advance` in `engine/simulation.ts` schreibt solche Sendungen nicht fort, es gibt also keine
Abholung; erreicht die Uhr den geplanten Abholtermin, verfällt die Buchung (Ereignis `lapse`,
Status `cancelled`, Audit `shipment.lapse`). `confirmBooking` (Recht `booking.confirm`, nur
Leitstelle) setzt den Status auf `booked`, vermerkt `confirmation` an der Sendung und schreibt
`shipment.confirm`; nach dem Abholtermin lehnt es mit `pickup_passed` ab. Der Datenlogger gilt
schon während des Wartens als vergeben. Gilt beim Buchen eine Preisvereinbarung, auch eine mit
der Freigabe erteilte, entsteht die Sendung direkt als `booked`. Die zustandslose
Preisauskunft `POST /api/v1/quotes` kennt den Store nicht und nennt weiter Tarifpreise.

**Angebote.** `engine/offers.ts` bepreist alle Ketten, die die Routing-Engine für die Anfrage
findet, und wählt höchstens vier aus: Empfehlung der Engine, schnellste, günstigste und spätere
Abflüge. Angeboten werden nur Ketten der besten erreichbaren Sicherheitsstufe; eine Kette mit
zu knapper Haltezeit erscheint nicht als günstige Alternative neben einer sicheren. Die
Angebotsnummer ist ein Hash über Flüge, Re-Icing-Orte und Abholzeit und damit für dieselbe Kette
stabil. Preise gelten je Fünf-Minuten-Fenster der Uhr, damit angezeigter und gebuchter Preis
übereinstimmen.

**Buchung.** Die Buchung nennt die Angebotsnummer; der Store berechnet das Angebot erneut und
lehnt ab, wenn es nicht mehr existiert (`offer_unavailable`). Ohne Nummer wird die Empfehlung
gebucht. Der gebuchte Preis liegt an der Sendung (`shipment.price`) und im Audit-Eintrag.

**Umplanung.** `proposalCharge` vergleicht die bisherige mit der neuen Kette, jeweils ohne die
laufenden Störungen: Eine Verspätung ändert den Preis nicht, eine andere Kette schon. Neue
Leistungen werden berechnet, entfallene gutgeschrieben, je geändertem Flug kommt eine
Umbuchungsgebühr hinzu; zeitabhängige Zuschläge der ursprünglichen Abholung bleiben. Die Differenz
wird als `price.changes` je Planstand geführt, der gebuchte Preis bleibt unverändert sichtbar.

**Schnittstelle.** `POST /api/v1/quotes` (`integrations/quotes.ts`) gibt dieselben Angebote ohne
Einstandskosten aus; `POST /api/v1/bookings` nimmt optional `offerId` an.

Grenzen: Der Tarif ist erfunden und kennt weder kundenspezifische Raten noch Währungen, Steuern,
Volumengewicht, Kapazitäten oder Stornokosten. Wer die Mehrkosten einer Störung trägt, ist eine
Vertragsfrage und wird hier nicht entschieden; die Demo weist sie lediglich aus.

## Herkunft übernommener Logik

Aus dem Projekt `route-optimizer` wurden Ansätze übernommen und nach TypeScript übertragen; es wird
kein Code von dort importiert oder zur Laufzeit aufgerufen.

| ColdChain Control  | Vorbild im Route-Optimizer                 |
| ------------------ | ------------------------------------------ |
| `engine/geo.ts`    | Haversine und Umwegfaktor (`tms/geo.py`)   |
| `engine/audit.ts`  | Audit-Eintragsmodell, ergänzt um Hashkette |
| `engine/rbac.ts`   | Rechtematrix nach Rolle (`tms/auth.py`)    |
| `app/globals.css`  | Design-Tokens über CSS-Variablen           |
| `components/map/*` | Leaflet-Einbindung mit dynamischem Import  |

## GDP-Bericht, Freigabe und Quarantäne

`src/engine/report.ts` baut den Bericht als reine Funktion aus Sendung, Plan und Messreihe
(`buildGdpReport`). Dieselbe Funktion liefert Zwischenbericht (unterwegs) und Abschlussbericht
(nach der Zustellung).

- **Exkursion**: zusammenhängende Folge von Messwerten außerhalb des Sollbereichs, mit Beginn,
  Ende, Dauer, Extremwert und Richtung (`findExcursions`). Die Dauer zählt bis zur ersten Messung,
  die wieder im Bereich liegt; bei einem Messintervall von fünf Minuten ist sie auf diese Rasterung
  genau.
- **Mittlere kinetische Temperatur** (`meanKineticTemperature`): Haynes-Formel mit ΔH/R = 10 000 K
  (Aktivierungsenergie rund 83 kJ/mol, der in der Praxis übliche Standardwert).
- **Bewertung**: `compliant` (keine Exkursion, keine Warnung), `deviation` (keine Exkursion, aber
  Warnungen wie Schock, Boxöffnung oder überschrittene Haltezeit), `excursion` (mindestens ein
  Messwert außerhalb des Bereichs), `pending` (noch nicht zugestellt).
- **Empfehlung**: Quarantäne bei einer Exkursion; Prüfung, solange Warnungen unquittiert sind;
  sonst Freigabe. Die Empfehlung bindet niemanden.
- **Prüfsumme**: SHA-256 über die kanonische Darstellung des Berichtsinhalts. Die ersten sechs
  Zeichen stehen in der Berichtsnummer, die volle Prüfsumme im Fuß und im Audit-Eintrag der
  Entscheidung. Zwei Ausdrucke desselben Stands haben dieselbe Prüfsumme.

Entscheidungsregeln (`dispositionOptions`, Rechte `disposition.release` und
`disposition.quarantine`):

| Rolle          | zugestellt             | gesperrt  | freigegeben |
| -------------- | ---------------------- | --------- | ----------- |
| Sponsor (QA)   | freigeben oder sperren | freigeben | –           |
| Leitstelle     | sperren                | –         | –           |
| Studienzentrum | –                      | –         | –           |

Die Freigabe ist abschließend. Jede Entscheidung verlangt eine Begründung von mindestens zehn
Zeichen und erzeugt einen Audit-Eintrag mit Bewertung, Empfehlung, Messwert-Extremen, Zahl der
Exkursionen und unquittierten Warnungen, Prüfsumme des Berichts und dem Merkmal
`againstRecommendation`, wenn gegen die Empfehlung freigegeben wurde. Diese Rollenverteilung ist
eine Annahme der Demo: In der Praxis legt die Qualitätsvereinbarung zwischen Sponsor und
Logistiker fest, wer freigibt (häufig die sachkundige Person, QP, des Sponsors).

Die Berichtsseite ist immer hell und für A4 gesetzt (`@page`, `.report-paper` in
`app/globals.css`); gedruckt wird über den Browser. Ein serverseitig erzeugtes, signiertes PDF gibt
es nicht. Grenzen: keine elektronische Signatur, keine Benutzeranmeldung, Messwerte aus dem
Wärmemodell, keine Stabilitätsdaten des Produkts (die Bewertung einer Exkursion gegen
Stabilitätsbudgets bleibt Sache der Qualitätssicherung).

## Handy-App: Tracking und Buchung

Die Handy-App (`/mobil`) ist dieselbe Anwendung mit einer eigenen, schlanken Hülle
(`components/shell/AppShell.tsx` unterscheidet nach Pfad): Kopf mit Sprache und Design, zwei
Reiter „Verfolgen“ und „Buchen“, kein Weg in die Leitstelle. Ein Web-App-Manifest
(`app/manifest.ts`) macht sie auf dem Handy installierbar. Einen Service Worker und damit
Offline-Betrieb gibt es nicht.

**Führendes System ist die Leitstelle.** Alle Sendungen liegen im Browser der Hauptanwendung. Damit
ein zweites Gerät sie sieht, vermittelt der Server (`store/leitstelleSync.ts`, alle zwei Sekunden):

1. Die Leitstelle veröffentlicht je Sendung die Sicht aus `engine/tracking.ts`
   (`PUT /api/v1/tracking`). Der Aufruf ersetzt den bisherigen Stand vollständig und nennt die Zeit
   der Leitstelle. Auch ohne Änderung meldet sie alle sechs Sekunden; nach 15 Sekunden ohne Meldung
   gilt sie als nicht verbunden.
2. Die Leitstelle holt offene Buchungsaufträge der App ab (`GET /api/v1/app/orders`), bucht sie
   mit `bookRemote` und meldet je Auftrag das Ergebnis (`PUT /api/v1/app/orders/{orderId}`).

**Sicht der Sendungsverfolgung** (`trackingView`): Status, Start- und Zielort (Ort und Land, keine
Organisation), Abholung, zugesagte und prognostizierte Zustellung, Verspätung, Position, Schritte
mit ausgedünntem Linienzug (höchstens 64 Punkte, Koordinaten auf vier Nachkommastellen),
Meilensteine und der Zustand der Kühlkette (`pending`, `ok`, `warning` bei laufender Vorwarnung,
`excursion` ab dem ersten Messwert außerhalb des Bereichs) mit letztem Messwert. Bewusst nicht
enthalten: Patient, Studie, Kit-Nummern, Organisationen, Preise, Logger-ID, Warnungsdetails und
Audit-Einträge. Ein Test prüft, dass keines dieser Merkmale in der Sicht steht. Der Server
übernimmt aus einer Veröffentlichung nur bekannte Felder mit gültigen Werten
(`integrations/tracking.ts`).

**Welcher Stand auf dem Handy gilt** (`components/mobile/useTracking.ts`): Meldet die Leitstelle
laufend, gilt ihr Stand. Sonst gilt der jüngere aus letzter Meldung und den Demodaten des Geräts;
die Anzeige nennt die Herkunft („Live von der Leitstelle“, „Letzter gemeldeter Stand“, „Demodaten
dieses Geräts“). Nur im letzten Fall erscheint eine Demo-Uhr, mit der sich die Tour auf dem Gerät
abspielen lässt.

**Buchung vom Handy**: Die App rechnet die Angebote selbst (dieselbe Engine, mit der Zeit der
Leitstelle) und übergibt den Auftrag mit Angebotsnummer und angezeigtem Preis. `bookRemote` prüft
in der Leitstelle: Organisation und Rolle passen zusammen, das Zentrum bucht nur eigene Abgänge
bzw. der Sponsor nur für eigene Studien, das Angebot besteht noch und kostet genau den angezeigten
Preis. Erst dann entsteht die Sendung, mit Audit-Eintrag im Namen des Kunden und dem Vermerk
„Buchung über die Handy-App“. Jede Auftragskennung wird nur einmal angenommen; antwortet die
Leitstelle nicht binnen 25 Sekunden, meldet die App die Tour als nicht gebucht. Der Auftrag trägt
nur das Pseudonym eines Patienten, nie den Klarnamen. Ohne verbundene Leitstelle bucht das Handy in
seinen eigenen Demodaten, wie die Buchungsmaske am Bildschirm.

Grenzen, die für den Produktivbetrieb zu schließen sind:

- **Keine Anmeldung.** Die Auswahl „Buchen als“ ersetzt sie; die Schnittstellen unter
  `/api/v1/tracking` und `/api/v1/app/orders` sind offen. Wer die Adresse kennt, kann einen Stand
  veröffentlichen oder Aufträge einreichen. Die fachlichen Prüfungen der Leitstelle gelten
  trotzdem, sie ersetzen aber keine Authentifizierung.
- **Erratbare Buchungsnummern.** Sie sind fortlaufend. Für echtes Tracking ohne Anmeldung gehört
  ein zusätzlicher, nicht erratbarer Code dazu (oder eine Bindung an das Konto des Kunden).
- **Kein gemeinsamer Speicher.** Stand und Auftragseingang liegen im Arbeitsspeicher einer
  Serverinstanz und sind nach einem Neustart leer, bis die Leitstelle wieder meldet. Sind zwei
  Leitstellen gleichzeitig geöffnet, überschreiben sie gegenseitig ihren Stand. Buchungen ohne
  verbundene Leitstelle bleiben auf dem Gerät und können dieselbe Nummer tragen wie eine spätere
  Buchung der Leitstelle.
- **Buchungsliste des Geräts.** „Auf diesem Gerät gebucht“ ist eine Merkliste im Speicher des
  Handys, kein Kundenkonto.

## Betrieb auf Cloud Run

`deploy/cloudrun.sh` ruft `gcloud run deploy --source .` auf; Cloud Build baut das Image aus dem
Dockerfile (Next.js `output: "standalone"`, Nutzer `node`, Port 8080). Der Dienst ist auf eine
Instanz begrenzt, weil `server/` Logger-Nachrichten, Tracking-Stand und Auftragseingang im
Arbeitsspeicher hält; ein Neustart leert sie. Standard ist ein öffentlich erreichbarer Dienst
(`PUBLIC=false` beschränkt ihn auf IAM). Das Webhook-Geheimnis kommt aus dem Secret Manager, nicht
aus dem Image.

Das Skript ändert im Projekt nur den eigenen Dienst: Es kennzeichnet ihn mit `app=coldchain-control` und
bricht ab, wenn unter dem Namen ein Dienst ohne diese Kennzeichnung besteht. Bereinigungsregeln
im gemeinsamen Repository `cloud-run-source-deploy` setzt es nur, wenn dort noch keine stehen, und
dann beschränkt auf die Images von ColdChain Control.

## Bewusst nicht umgesetzt

Umroutung und Re-Icing bleiben **Vorschläge** der Engine, die die Leitstelle mit Begründung
bestätigt. Eine vollautomatische Flugumbuchung wird bewusst nicht simuliert, weil sie in der
Praxis an Kapazitätsbestätigung, Frachtbrief (AWB), Zollvoranmeldung und Gefahrgutannahme
(Trockeneis, UN 1845) gebunden ist.
