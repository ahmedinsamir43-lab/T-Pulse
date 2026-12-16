# ColdChain Control

**Intelligent Cold-Chain & Routing Engine** – Demonstrator für GDP-konforme Pharmalogistik in
klinischen Studien (IMP, API, Bioproben): Buchung, Multi-Leg-Kühlkette, Datenlogger-Anbindung und
manipulationserkennbarer Audit Trail.

> **Demonstrator mit simulierten Daten.** Sponsoren, CROs, Labore, Studien und Patienten sind
> erfunden. Es besteht keine Verbindung zu Produktivsystemen (IWRS, SAP, Airlines, Zoll). Die
> Zentrale in Frankfurt am Main ist ein angenommener Standort ohne Bezug zu einem realen
> Unternehmen. Real sind die Geodaten: Flughäfen, Kliniken und die Straßenrouten von der Zentrale
> zum Frankfurter Flughafen (OpenStreetMap / OSRM).

## Funktionen im Überblick

- **Buchen wie auf einer Buchungsplattform** – Angebote mit Weg, Flügen, Zeiten und Nettopreis
  vergleichen und verbindlich buchen, am Bildschirm, per Schnittstelle (IWRS/SAP) oder am Handy.
- **Kühlkette planen und überwachen** – mehrstufige Transportkette (Straße, Flug, Zoll), Haltezeit
  der Verpackung, Live-Telemetrie des Datenloggers und Vorwarnungen, bevor ein Grenzwert reißt.
- **Auf Störungen reagieren** – Stau, Flugausfall oder Zollbeschau bewertet die Engine sofort und
  schlägt Handlungsoptionen mit Kosten vor; entschieden wird von der Leitstelle, mit Begründung.
- **Anfragen, kalkulieren, freigeben** – Auf Relationen ohne Preisvereinbarung stellt der Kunde
  eine Anfrage; die Leitstelle rechnet die Transportkette durch und gibt ein Angebot mit
  verbindlichem Preis frei. Bucht der Kunde es, bestätigt die Leitstelle die Buchung; erst danach
  startet der Transport. Häufig gebuchte Relationen erhalten eine Preisvereinbarung und sind
  sofort mit Preis und ohne Bestätigung buchbar. Unter dem Ziel-Deckungsbeitrag wird nichts
  freigegeben oder gebucht.
- **Transparent kalkulieren** – Die Leitstelle sieht zu jedem Transport Einstand, Preis und
  Deckungsbeitrag, den Rechenweg jeder Position und den Vergleich mit ihrem Ziel-Deckungsbeitrag.
- **GDP-Nachweis** – Audit Trail mit Hashkette, Temperatur- und Zustellbericht als PDF, Freigabe
  oder Quarantäne durch die Qualitätssicherung des Sponsors.
- **Drei Rollen, drei Sichten** – Studienzentrum, Sponsor und Leitstelle sehen nur, was ihnen
  zusteht; den Klarnamen eines Patienten sieht allein das Studienzentrum.
- **Handy-App** – Tour über die Buchungsnummer live verfolgen, Touren buchen und Preise sehen.

## Vorführung in zehn Minuten

Vor dem Termin einmal „Demo zurücksetzen“ (rechts in der Simulationsleiste) wählen; dann beginnt
die Vorführung mit vier Sendungen zweier Kunden in unterschiedlichen Phasen.

1. **Control Tower** – Kennzahlen, Sendungsliste und Weltkarte. In der Karte auf „Rhein-Main“
   umschalten: Zentrale Frankfurt mit vier Straßenrouten zum Flughafen.
2. **Rollen wechseln** – oben zwischen Leitstelle, Sponsor und Studienzentrum umschalten. Die
   Spalte „Patient“ zeigt nur dem Studienzentrum den Klarnamen, sonst das Pseudonym.
3. **Buchen** – „Buchung“ öffnen, Studie wählen, Angebote mit Preisen vergleichen, ein Angebot
   aufklappen (Preis im Detail) und verbindlich buchen.
4. **Anfrage und Freigabe** – Als Sponsor (Organisation „Helix Biotherapeutics“) unter „Buchung“
   die Studie `HLX-VAC-118` wählen: Für diese Relation gibt es keine Preisvereinbarung, statt der
   Preise steht „Anfrage senden“. Als Leitstelle „Kalkulation“ öffnen: Die Anfrage liegt im
   Posteingang mit Einstand, Tarifpreis und Zielpreis. Einen Preis unter dem Zielpreis eintragen
   (die Freigabe ist gesperrt), dann wieder den Tarifpreis eintragen und freigeben. Zurück als
   Sponsor: Das Angebot steht unter „Meine Anfragen“ und wird dort gebucht. Die Sendung steht auf
   „Wartet auf Bestätigung“ und startet noch nicht. Als Leitstelle unter „Kalkulation“ bei
   „Aufträge bis zum Start“ bestätigen: Jetzt ist die Sendung gebucht und bleibt dort mit dem
   Zähler bis zur Abholung stehen. In der Tabelle
   „Preisvereinbarungen“ lässt sich die Relation danach freischalten; sie ist dann sofort mit
   Preis und ohne Bestätigung buchbar.
5. **Störfall** – Sendung `CC-2026-00004` (Berlin → Boston) öffnen, unter „Störungen“ die
   „Zollbeschau am Zielflughafen (+24 h)“ melden. Die Prognose verschiebt sich um einen Tag, die
   Engine empfiehlt Re-Icing am Zielflughafen (+140 €): „Option übernehmen“, Begründung eingeben,
   „Umplanung bestätigen“. Jede Option nennt den Preis für den Kunden, den eigenen Einstand und
   den Deckungsbeitrag danach.
6. **Kalkulation** – „Kalkulation“ öffnen: Auftragswert, Einstand und Deckungsbeitrag aller
   Sendungen, die Umplanung aus Schritt 5 als Mehrbetrag. Den Ziel-Deckungsbeitrag von 30 auf 33 %
   setzen und „Übernehmen“: Zwei Sendungen liegen nun unter dem Ziel, jeweils mit Zielpreis. Im
   Transportkalkulator eine Kette aufklappen; unter jeder Position steht ihr Rechenweg.
7. **Live-Simulation** – in der Simulationsleiste „Start“ und „10×“. Die Uhr hält bei jeder neuen
   Warnung an; die Leitstelle quittiert mit Bewertung („Quittieren“).
8. **GDP-Bericht** – Sendung `CC-2026-00002` (zugestellt) öffnen, „GDP-Bericht öffnen“, „Drucken /
   als PDF speichern“. Als Sponsor (Organisation „Aurora Pacific Therapeutics“) freigeben oder
   sperren.
9. **Audit Trail** – jede Handlung mit Zeit, Rolle und Begründung; „Kette prüfen“ belegt, dass
   nichts nachträglich geändert wurde; Export als CSV oder JSON.
10. **Handy-App** – auf dem Handy `…/mobil` öffnen, `CC-2026-00001` eingeben und die Tour live
    verfolgen; unter „Buchen“ eine Tour mit Preis buchen, die sofort in der Leitstelle erscheint.

## Start

Voraussetzung: Node.js 22.

```bash
npm ci
```

```bash
npm run dev
```

Die App läuft dann unter <http://localhost:3000>. Oberfläche in Deutsch und Englisch (Umschalter im
Header), Dark- und Light-Mode.

## Prüfen

```bash
npm test
```

```bash
npm run typecheck
```

```bash
npm run lint
```

```bash
npm run build
```

## Rollen, Stammdaten, Buchung und Audit Trail

- **Rollenumschalter im Header** – Studienzentrum, Sponsor, Leitstelle. Die Sichtbarkeit wird über
  eine Datenprojektion durchgesetzt (`src/engine/rbac.ts`), nicht nur über ausgeblendete Felder: Der
  Klarname eines Patienten existiert nur in der Sicht des Studienzentrums; Sponsor und Leitstelle
  sehen ausschließlich das Pseudonym.
- **Stammdaten** – Studien mit Sponsor, CRO, Zentren, Zentrallabor und Relation; Verpackungstypen
  (2–8 °C / 48 h und 72 h, Trockeneis −80 °C / 120 h); Datenlogger-Typen und Gerätepool.
- **1-Klick-Buchung** – Studie wählen, alles Weitere wird aus den Stammdaten vorbelegt; der nächste
  freie Datenlogger wird automatisch zugewiesen.
- **Auto-Booking (SAP/IWRS API)** – sendet einen echten HTTP-Auftrag an `POST /api/v1/bookings` und
  zeigt Anfrage und Antwort.
- **Audit Trail** – nur anhängend, mit SHA-256-Hashkette und Pflichtbegründung; die Kettenprüfung
  erkennt nachträgliche Änderungen.
- **Karte** – Zentrale Frankfurt (Osthafen) mit vier realen Straßenrouten zu CargoCity Süd und
  CargoCity Nord des Frankfurter Flughafens, dazu das weltweite Netzwerk.

## Routing und Störungen

- **Transportkette** – jede Buchung wird automatisch geplant: First Mile (Straße), Main Leg
  (Exportabfertigung, Flüge, Umladung, Importabfertigung) und Last Mile (Straße), mit Soll und
  Prognose je Schritt in Ortszeit. Die Abholung wird passend zum Flug gelegt, damit keine Haltezeit
  am Boden verstreicht; zugestellt wird nur innerhalb der Warenannahme des Labors.
- **Haltezeit-Budget** – die Haltezeit der Verpackung läuft ab Pack-out und beginnt nach einem
  Re-Icing neu. Liegt die Reserve unter dem Sicherheitspuffer (10 %, mindestens 4 h), gilt die Kette
  als gefährdet (gelb), bei Überschreitung oder verpasstem Anschluss als kritisch (rot).
- **Störungs-Engine** – die Leitstelle meldet Stau, Flugverspätung, gestrichenen Flug oder
  Zollbeschau. Die Engine bewertet die Kette sofort neu: Puffer fängt die Verspätung auf, oder der
  Anschluss ist verpasst.
- **Handlungsoptionen** – bei Gefährdung schlägt die Engine Alternativen vor: späterer Flug,
  Umladung über einen Hub mit Re-Icing, Ausweichflughafen mit Road Feeder, Ausweichroute auf der
  Straße (ab der Zentrale Frankfurt auf den vermessenen Routen), Re-Icing am Zielflughafen. Wirksam wird
  eine Option erst, wenn die Leitstelle sie mit Begründung bestätigt; das steht im Audit Trail.
- **Routenkarte** – die Kette einer Sendung auf der Karte, umschaltbar auf First Mile, Main Leg und
  Last Mile.

Der Flugplan ist ein Demo-Flugplan: Relationen und Flugzeiten sind realistisch, Flugnummern und
Abflugzeiten erfunden. Eine vollautomatische Flugumbuchung wird bewusst nicht simuliert.

## Live-Simulation und Telemetrie

- **Simulationsuhr** – Leiste unter der Navigation: Start/Pause, 1×/2×/5×/10× (1× = eine simulierte
  Minute je Sekunde), „+1 h“ und „Nächstes Ereignis“. Die Uhr ist die Systemzeit der Demo; Status,
  Messwerte, Warnungen und Audit-Einträge tragen diese Zeit. Bei einer neuen Warnung hält sie an.
- **Live-Tracking** – Meilenstein-Zeitstrahl (gebucht, abgeholt, Abflug, Umladung, Landung, Zoll
  frei, zugestellt) mit Soll, Prognose und Verspätung; Position auf Routen- und Weltkarte.
- **Live-Telemetrie** – Verlauf der Produkttemperatur mit GDP-Grenzen, darunter Umgebung, Licht
  (Boxöffnung), Schock und Batterie; Fadenkreuz mit Messwerten, Tabelle, letzte Logger-Nachricht.
  Im Flug puffert der Logger und liefert nach der Landung nach.
- **Predictive Alerts** – Vorwarnung (gelb), sobald der Temperaturtrend eine Grenze vor der
  Zustellung erreichen würde; Exkursion (rot) bei Verletzung. Dazu Haltezeit, verpasster Anschluss,
  Boxöffnung, Schock und Batterie. Die Leitstelle quittiert mit Bewertung; das steht im Audit Trail.
- **Demo-Störfälle** – Stau (+90 min), Standzeit auf dem Vorfeld (45 min bei 45 °C) und Zollbeschau
  (+24 h) wirken auf Zeitplan und Wärmemodell. Umplanung und Re-Icing ändern nur, was noch vor der
  Sendung liegt.
- **Kundensicht** – Sponsor und Studienzentrum verfolgen ihre Sendungen live und nur lesend; ein
  Zentrum sieht seine Abgänge und, als Empfänger von Prüfpräparaten, seine Zugänge.
- **Weltweite Relationen** – vier Demosendungen in unterschiedlichen Phasen: Frankfurt → Tokio
  über Dubai (im Flug), Singapur → Sydney (zugestellt), São Paulo → Miami (ohne Europa, in der
  Exportabfertigung) und Berlin → Boston (vor der Abholung). Der Demobestand ist bewusst klein:
  zwei Kunden, vier Studien, vier Relationen.

Messwerte sind simuliert (vereinfachtes Wärmemodell), keine Daten realer Geräte.

## GDP-Bericht, Freigabe und Export

- **GDP Temperature Excursion & Delivery Report** – je Sendung unter „GDP-Bericht“: Sendungs- und
  Loggerdaten, Transportverlauf mit Soll und Ist, Temperaturkurve mit Grenzen, Minimum, Maximum,
  Mittelwert und mittlerer kinetischer Temperatur (MKT), jede Exkursion mit Beginn, Dauer und
  Extremwert, Warnungen mit Bewertung der Leitstelle, Haltezeit-Bilanz und Unterschriftsfelder.
  Unterwegs als Zwischenbericht, nach der Zustellung als Abschlussbericht.
- **Druck und PDF** – „Drucken / als PDF speichern“ erzeugt über den Browser ein A4-Dokument; der
  Abruf steht im Audit Trail. Jeder Bericht trägt eine SHA-256-Prüfsumme über seinen Inhalt.
- **Freigabe oder Quarantäne** – Nach der Zustellung bewertet ColdChain Control die Messreihe (eingehalten,
  Abweichung, Exkursion) und empfiehlt Freigabe, Prüfung oder Sperre. Die Qualitätssicherung des
  Sponsors entscheidet mit Pflichtbegründung; die Leitstelle kann nur vorsorglich sperren. Eine
  Freigabe gegen die Empfehlung ist möglich, wird aber im Audit Trail als solche gekennzeichnet.
- **Audit-Export** – Der gefilterte Audit Trail lässt sich als CSV oder JSON herunterladen, samt
  Hash und Vorgänger-Hash jedes Eintrags.
- **Cloud Run** – `deploy/cloudrun.sh` baut das Image und stellt den Dienst bereit.

Der Bericht ersetzt keine validierte Chargendokumentation: Die Messwerte sind simuliert, und eine
elektronische Signatur nach 21 CFR Part 11 ist nicht umgesetzt (Unterschrift von Hand).

## Handy-App

Unter `/mobil` liegt eine eigene, schlanke Oberfläche für das Handy. Sie kann genau zwei Dinge:
Touren **verfolgen** und Touren **buchen**. Navigation in die Leitstelle, Stammdaten, Audit Trail
und Störungsmeldungen gibt es dort nicht.

- **Verfolgen** – Buchungsnummer eingeben (z. B. `CC-2026-00003`; Leerzeichen und Kleinschreibung
  werden toleriert) und die Tour live sehen: wo die Sendung gerade ist, voraussichtliche Zustellung
  in Ortszeit des Empfängers, Verspätung gegenüber der Zusage, Zustand der Kühlkette mit letztem
  Messwert, Karte mit Position und der Verlauf der Meilensteine.
- **Buchen** – Organisation wählen, Studie und Abholzeit angeben, bis zu vier Angebote mit Weg,
  Flügen, Zeiten, Haltezeit-Reserve und Nettopreis vergleichen (Preis im Detail aufklappbar) und
  verbindlich buchen. Gebucht wird nur zum angezeigten Preis; hat er sich geändert, lehnt die
  Leitstelle ab und die App zeigt die Angebote neu. Nach der Buchung führt ein Link direkt ins
  Tracking; die Startseite listet die auf dem Gerät ausgelösten Buchungen mit Nummer und Preis.
- **Was die Tracking-Ansicht nicht zeigt** – Wer nur die Buchungsnummer kennt, sieht weder Patient
  noch Studie, Kit-Nummern, Organisationen, Preise, Logger-ID oder Audit-Einträge.
- **Installieren** – Im Browser des Handys „Zum Startbildschirm hinzufügen“ wählen; die App öffnet
  dann ohne Adressleiste. Es ist eine Web-App, keine App aus einem App-Store.

So hängt die App mit der Leitstelle zusammen: Die Hauptanwendung (ein Browser mit geöffneter
Leitstelle) ist das führende System. Sie meldet alle zwei Sekunden den Stand ihrer Sendungen an den
Server und holt dort die Buchungsaufträge der App ab. Solange sie verbunden ist, zeigt das Handy
ihren Stand („Live von der Leitstelle“), und eine Handy-Buchung erscheint sofort in der Leitstelle,
mit Audit-Eintrag „Buchung über die Handy-App“. Ist keine Leitstelle verbunden, arbeitet das Handy
mit den Demodaten des eigenen Geräts; Buchungen bleiben dann auf dem Gerät.

Auf dem Handy ausprobieren (Rechner und Handy im selben WLAN):

```bash
npm run preview
```

Der Befehl baut die Anwendung und nennt die Adresse für das Handy, etwa
`http://192.168.0.20:3000/mobil`. Auf dem Rechner bleibt die Leitstelle unter
<http://localhost:3000> geöffnet. `npm run dev` eignet sich dafür nicht, weil der Entwicklungsserver
nur den eigenen Rechner bedient. Über Cloud Run ist die App unter `<Dienst-URL>/mobil` erreichbar.

Grenzen der Demo: Die Auswahl der Organisation ersetzt keine Anmeldung, die Schnittstellen der App
sind offen, und Buchungsnummern sind fortlaufend und damit erratbar. Für den Produktivbetrieb
gehören Anmeldung, eine Datenbank und ein nicht erratbarer Tracking-Code dazu (siehe
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)).

## Preise, Angebote und Kosten

- **Anfragen und buchen wie auf einer Buchungsplattform** – Die Buchungsseite zeigt zu Studie,
  Versender und Abholzeit bis zu vier buchbare Transportketten: Empfehlung, schnellste und
  günstigste Kette sowie spätere Abholungen, jeweils mit Weg, Flügen, Abhol- und Zustellzeit,
  Haltezeit-Reserve und Nettopreis. Gebucht wird genau das gewählte Angebot zum angezeigten Preis.
- **Preisvereinbarung oder Anfrage** – Sofort mit Preis buchen Studienzentrum und Sponsor nur auf
  Relationen (Studie und Versender) mit Preisvereinbarung, und dort nur Angebote, die den
  Ziel-Deckungsbeitrag erreichen. Auf allen anderen Relationen senden sie eine Anfrage. Die
  Leitstelle wählt im Posteingang der Seite „Kalkulation“ die Transportkette, sieht Einstand,
  Tarifpreis und Zielpreis, legt den Angebotspreis fest (mindestens der Zielpreis) und gibt frei
  oder lehnt mit Begründung ab. Ein Hinweis an den Kunden ist bei der Freigabe freiwillig. Das Angebot gilt 24 Stunden, längstens bis zur Abholung; der Kunde
  bucht es unter „Meine Anfragen“ zum freigegebenen Preis oder lehnt es ab. Weicht der Preis vom
  Tarif ab, steht die Differenz als Position „Preisanpassung der Leitstelle“ in der Kalkulation.
- **Bestätigung vor dem Start** – Solange für die Relation keine Preisvereinbarung gilt, steht die
  Buchung des Kunden auf „Wartet auf Bestätigung“: Abholung und Transport starten erst, wenn die
  Leitstelle sie bestätigt hat (Seite „Kalkulation“, Karte „Aufträge bis zum Start“, oder in
  der Sendung). Die Leitstelle kann die Buchung stattdessen mit Begründung ablehnen. Ohne
  Bestätigung bis zur geplanten Abholung verfällt die Buchung kostenfrei, der Datenlogger wird
  wieder frei. Mit Preisvereinbarung und bei Buchungen der Leitstelle entfällt der Schritt.
- **Aufträge bis zum Start** – Die Karte auf der Seite „Kalkulation“ führt jeden Auftrag vom
  freigegebenen Angebot über Buchung und Bestätigung bis zur Abholung. Jede Zeile zeigt den Stand
  und einen Zähler mit den Stunden und Minuten bis zum Start des Transports. Nach Freigabe oder
  Bestätigung bleibt der Auftrag dort stehen, bis er abgeholt ist.
- **Buchungen je Kunde** – Die Seite „Kalkulation“ zeigt je Auftraggeber, wie oft er gebucht hat
  (gesamt und je Relation), dazu Stornos, offene Anfragen, Auftragswert, Deckungsbeitrag und die
  letzte Buchung. Im Posteingang steht dieselbe Zahl an jeder Anfrage, als Grundlage für Preis und
  Preisvereinbarung.
- **Preisvereinbarungen pflegen** – Die Tabelle „Preisvereinbarungen“ zeigt je Relation Buchungen,
  Auftragswert und Deckungsbeitrag. Ab zwei Buchungen ohne Vereinbarung ist die Relation als
  „häufig gebucht“ markiert; erteilen und widerrufen kann nur die Leitstelle, jeweils mit
  Begründung im Audit Trail. Eine Vereinbarung lässt sich auch direkt mit einer Freigabe erteilen.
  Die Spalte „Deckungsbeitrag laut Tarif“ prüft jede Relation gegen das eingestellte Ziel: Erteilt
  wird eine Vereinbarung nur, wenn alle Tarifangebote der Relation das Ziel erreichen. Fällt der
  Tarif später unter das Ziel, laufen die betroffenen Angebote wieder über die Anfrage; erreicht
  kein Angebot mehr das Ziel, ruht die Vereinbarung.
- **Wirtschaftlichkeit geht vor** – Kein Weg führt unter den Ziel-Deckungsbeitrag: Die Freigabe
  eines Preises unter dem Zielpreis ist gesperrt, Kunden sehen nur Angebote im Ziel, und auch die
  Leitstelle selbst kann ein Angebot unter dem Ziel nicht buchen. Hebt die Leitstelle das Ziel an,
  fallen betroffene Angebote aus der Sofortbuchung und laufen über die Anfrage; bereits
  freigegebene Angebote unter dem neuen Ziel werden zurückgezogen und gehen zur neuen Kalkulation
  in den Posteingang, und eine wartende Buchung unter dem Ziel lässt sich nicht bestätigen.
  Gebucht wird außerdem nur mit Kalkulation: Ohne Preis entsteht keine Sendung. Maßgeblich ist
  immer das eingestellte Ziel, nicht ein fester Wert.
- **Preis im Detail** – Jede Position der Kalkulation entspricht einem Schritt der Kette oder einer
  gebuchten Leistung: Verpackung, Datenlogger, Abholung, Exportabfertigung, Luftfracht je Flug,
  Umladung, Re-Icing, Importverzollung, Zustellung, Überwachung; dazu Zuschläge für kurzen Vorlauf,
  Nacht, Wochenende und Trockeneis (Gefahrgut).
- **Zuschlag für kurzfristige Buchungen** – Liegen zwischen Buchung und Abholung weniger als
  24 Stunden, fällt der Kurzfristzuschlag an (60 €), bei weniger als 12 Stunden stattdessen der
  Expresszuschlag (95 €); die Zuschläge addieren sich nicht. Die Buchung weist vorab darauf hin und
  nennt die Abholbereitschaft, ab der kein Zuschlag anfällt; am Angebot und in der Kalkulation
  steht er als eigene Position. Bei einer Anfrage zählt der Vorlauf ab ihrem Eingang, nicht ab der
  Bearbeitung durch die Leitstelle.
- **Kosten an der Sendung** – Die Karte „Kosten“ zeigt die gebuchte Kalkulation, die Mehr- oder
  Minderkosten jeder Umplanung und den aktuellen Auftragswert. Handlungsoptionen der Engine nennen
  ihre Kosten, bevor die Leitstelle entscheidet (z. B. Re-Icing +140 €, Umbuchung je Flug 80 €).
- **Rechenweg je Position** – Unter jeder berechneten Position steht, wie der Betrag entsteht, z. B.
  „68,00 € + 22,8 km × 1,55 €“ oder „Mindestfracht 330,00 €; 14 kg × 6,90 € läge darunter“.
- **Kalkulation der Leitstelle** – Die Seite „Kalkulation“ zeigt Auftragswert, Einstandskosten und
  Deckungsbeitrag aller Sendungen, die Mehr- oder Minderbeträge aus Umplanungen, die Kostenstruktur
  nach Leistungsart und je Sendung den Vergleich mit dem Ziel-Deckungsbeitrag. Der Zielpreis ist der
  Preis, bei dem das Ziel genau erreicht ist; die Preisuntergrenze ist der Einstand. Das Ziel
  (Vorgabe 30 %) ändert die Leitstelle selbst; jede Änderung steht im Audit Trail.
- **Transportkalkulator** – Für jede Relation und Abholzeit alle angebotenen Transportketten mit
  Einstand, Preis, Deckungsbeitrag und Zielpreis, ohne zu buchen. Gekennzeichnet sind die Kette mit
  dem niedrigsten Einstand und die mit dem höchsten Deckungsbeitrag.
- **Tarifgrundlagen** – Alle Sätze des Tarifs mit dem angenommenen Einstand, sodass sich jede
  Kalkulation nachrechnen lässt.
- **Wer was sieht** – Studienzentrum und Sponsor sehen Preise mit Rechenweg und buchen für eigene
  Abgänge bzw. eigene Studien; ihre Anfragen und Angebote sehen nur sie selbst und die Leitstelle.
  Einstandskosten, Deckungsbeitrag und die Seite „Kalkulation“ sieht nur die Leitstelle.
- **Schnittstelle** – `POST /api/v1/quotes` liefert die Tarifangebote für Kundensysteme; die
  Angebotsnummer kann als `offerId` im Buchungsauftrag mitgegeben werden. Die Preisauskunft kennt
  im Demonstrator keine Preisvereinbarungen; geprüft wird bei der Buchung: Ein Auftrag für eine
  Relation ohne Vereinbarung wird mit `price_on_request` abgelehnt, ein Angebot unter dem Ziel mit
  `below_target`. Dasselbe gilt für Buchungen aus der Handy-App; Anfragen stellt der Kunde in der
  Webapp.

Der Tarif (`src/data/tariff.ts`, „DEMO-2026-1“) ist erfunden: keine Marktpreise und kein Angebot
eines Unternehmens. Alle Beträge netto in Euro.

## Schnittstellen

| Methode | Pfad                                 | Zweck                                                    |
| ------- | ------------------------------------ | -------------------------------------------------------- |
| POST    | `/api/v1/quotes`                     | Preisauskunft: buchbare Angebote mit Zeitplan und Preis  |
| POST    | `/api/v1/bookings`                   | Buchungsauftrag aus IWRS oder SAP prüfen und bestätigen  |
| POST    | `/api/v1/telemetry`                  | Webhook für Datenlogger-Messungen (optional HMAC-SHA256) |
| GET     | `/api/v1/telemetry/{deviceId}?since` | Gepufferte Messungen eines Geräts abrufen (Pull)         |
| PUT     | `/api/v1/tracking`                   | Leitstelle veröffentlicht den Stand ihrer Sendungen      |
| GET     | `/api/v1/tracking`                   | Ob eine Leitstelle verbunden ist, und ihre Zeit          |
| GET     | `/api/v1/tracking/{buchungsnummer}`  | Stand einer Tour für die Handy-App                       |
| POST    | `/api/v1/app/orders`                 | Handy-App reicht einen Buchungsauftrag ein               |
| GET     | `/api/v1/app/orders/{orderId}`       | Handy-App fragt das Ergebnis ab                          |
| GET     | `/api/v1/app/orders`                 | Leitstelle holt offene Aufträge ab                       |
| PUT     | `/api/v1/app/orders/{orderId}`       | Leitstelle meldet das Ergebnis                           |
| GET     | `/api/v1/openapi`                    | OpenAPI-3.1-Beschreibung                                 |
| GET     | `/api/health`                        | Betriebsstatus                                           |

Ist die Umgebungsvariable `COLDCHAIN_WEBHOOK_SECRET` gesetzt, verlangt der Telemetrie-Webhook den
Header `X-ColdChain-Signature: sha256=<hex>` (HMAC-SHA256 über den unveränderten Body). Ohne die
Variable werden Messungen unsigniert angenommen – nur für die Demo gedacht.

Die Demo rechnet in Simulationszeit. Die Buchungsmaske nennt dem Server ihre Uhr im Header
`X-ColdChain-Demo-Clock`, damit „abholbereit ab“ gegen dieselbe Zeit geprüft wird. Mit
`COLDCHAIN_DEMO_CLOCK=off` gilt allein die Serverzeit.

Beispiel:

```bash
curl -X POST http://localhost:3000/api/v1/telemetry \
  -H 'content-type: application/json' \
  -d '{"deviceId":"RTC-240117","messageId":"m-1","sentAt":"2026-12-09T10:00:00Z","readings":[{"seq":1,"recordedAt":"2026-12-09T10:00:00Z","temperatureC":5.1}]}'
```

Preisauskunft:

```bash
curl -X POST http://localhost:3000/api/v1/quotes \
  -H 'content-type: application/json' \
  -d '{"protocol":"HLX-ONC-301","originCode":"DE-001","readyAt":"2027-01-12T08:00:00Z"}'
```

## Aufbau

```
src/
  engine/        reine TypeScript-Logik ohne Framework: Typen, RBAC, Buchung, Routing, Störungen,
                 Preise und Angebote, Fortschritt, Telemetrie (Wärmemodell), Warnungen,
                 Simulation, Audit, Geo, Zeitzonen, SHA-256
  data/          Stammdaten, Demo-Flugplan, Demo-Tarif und vorab berechnete Straßenrouten
  integrations/  Verträge und Validierung für Preisauskunft, IWRS/SAP-Buchung, Datenlogger,
                 Tracking und Aufträge der Handy-App, simulierter Logger, OpenAPI
  server/        Arbeitsspeicher des Servers: Telemetrie-Puffer, veröffentlichter Tracking-Stand,
                 Auftragseingang der Handy-App
  store/         Zustand-Store (Persistenz im localStorage des Browsers), Simulationsuhr
  i18n/          Texte Deutsch/Englisch
  app/           Seiten und API-Routen (Next.js App Router)
  components/    Oberfläche
```

Details, Modellannahmen und Grenzen: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Verhältnis zum Route-Optimizer

ColdChain Control ist ein eigenständiges Projekt in einem eigenen Repository. Es greift nicht auf das
Repository `route-optimizer` zu und verändert dort nichts. Übernommen und nach TypeScript übertragen
wurden bewährte Ansätze: Luftlinie × Umwegfaktor als Distanzschätzung, das Modell für Audit-Einträge
und Rechte, die Design-Tokens und die Leaflet-Einbindung.

## Container

```bash
docker build -t coldchain-control .
```

```bash
docker run --rm -p 8080:8080 coldchain-control
```

Das Image lauscht auf `PORT` (Standard 8080).

## Betrieb als Webapp (Google Cloud Run)

ColdChain Control läuft als **ein** Cloud-Run-Dienst (`coldchain-control`): Webapp, Handy-App und API. Die
Bereitstellung geht wie beim Routenoptimierer mit einem Befehl, am einfachsten in der
[Google Cloud Shell](https://shell.cloud.google.com) (dort ist `gcloud` schon angemeldet):

```bash
git clone https://github.com/ahmedinsamir43-lab/T-Pulse.git && cd T-Pulse
```

```bash
./deploy/cloudrun.sh
```

Das Projekt findet das Skript selbst: Gibt es im Konto nur eines, nimmt es dieses; läuft in genau
einem Projekt der Routenoptimierer, nimmt es jenes; sonst zeigt es eine nummerierte Liste zur
Auswahl. Wer das Projekt vorgeben will, stellt `PROJECT_ID=mein-projekt` vor den Befehl.

Das Skript

1. aktiviert Cloud Run, Cloud Build und Artifact Registry,
2. prüft, dass es keinen fremden Dienst überschreibt (siehe unten),
3. baut das Image mit Cloud Build aus dem Dockerfile und stellt es in `europe-west3` (Frankfurt)
   bereit: höchstens eine Instanz, keine dauerhaft laufende Instanz, also Kosten nur bei Nutzung,
4. hält den Speicher klein (ältere Images von ColdChain Control werden gelöscht),
5. gibt die Adressen der Webapp und der Handy-App (`…/mobil`) aus.

Aktualisieren nach Codeänderungen: `git pull`, dann das Skript erneut ausführen.

**Das bestehende Projekt bleibt unberührt.** ColdChain Control kann im selben Google-Cloud-Projekt wie der
Routenoptimierer laufen. Das Skript legt nur den Dienst `coldchain-control` an, kennzeichnet ihn
mit `app=coldchain-control` und bricht ab, falls es unter diesem Namen schon einen Dienst ohne diese
Kennzeichnung gibt. Vorhandene Bereinigungsregeln für Container-Images lässt es unverändert,
Secrets, Schlüssel, Firestore und andere Dienste fasst es nicht an.

| Variable              | Wirkung                                                                |
| --------------------- | ---------------------------------------------------------------------- |
| `PROJECT_ID`          | Projekt-ID (Standard: wird ermittelt oder abgefragt)                   |
| `REGION`              | Region (Standard: `europe-west3`)                                      |
| `SERVICE`             | Name des Dienstes (Standard: `coldchain-control`)                      |
| `PUBLIC`              | `true` (Standard): ohne Anmeldung erreichbar; `false`: nur mit IAM     |
| `WEBHOOK_SECRET_NAME` | Vorhandenes Secret im Secret Manager für die HMAC-Prüfung der Webhooks |

Standard ist ein öffentlich erreichbarer Dienst, damit Kunden und Handys die App ohne
Google-Konto öffnen können. Die Anwendung hat keine eigene Anmeldung und zeigt nur simulierte
Daten; für echte Daten gehört eine Anmeldung davor (`PUBLIC=false` sperrt den Dienst bis dahin).

Bricht der Quell-Build mit einer Berechtigungsmeldung ab, benötigt das Standard-Dienstkonto
`<Projektnummer>-compute@developer.gserviceaccount.com` die Rolle _Cloud Run Builder_; die Meldung
von gcloud nennt die fehlende Rolle. Meldet das Skript, dass die Bereinigungsregel nicht gesetzt
oder lesbar war, läuft der Dienst trotzdem; ältere Images lassen sich dann in der Console unter
Artifact Registry → `cloud-run-source-deploy` löschen.

Der Dienst läuft mit höchstens einer Instanz, weil Telemetrie-Puffer, Tracking-Stand und
Auftragseingang der Handy-App im Arbeitsspeicher liegen. Sendungen, Buchungen und Audit Trail
liegen weiterhin im Browser der Leitstelle: Cloud Run liefert die Anwendung aus und vermittelt
zwischen Leitstelle und Handy, ersetzt aber keine gemeinsame Datenbank.

## Datenquellen

Kartenkacheln, Geokodierung und Straßenrouten: © OpenStreetMap-Mitwirkende (ODbL), Routing über
OSRM. Die Fahrzeiten sind Free-Flow-Werte ohne Verkehrslage.
