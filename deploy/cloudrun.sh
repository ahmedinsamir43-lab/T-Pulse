#!/usr/bin/env bash
# Bereitstellung von ColdChain Control auf Google Cloud Run (ein Dienst: Webapp, Handy-App und API).
#
# Voraussetzungen: gcloud CLI angemeldet (oder Google Cloud Shell), Projekt mit verknüpftem
# Rechnungskonto. Aufruf aus dem Repository-Wurzelverzeichnis:
#
#   ./deploy/cloudrun.sh
#
# Das Projekt sucht das Skript selbst: Gibt es nur eines, nimmt es dieses; läuft in genau einem
# Projekt der Routenoptimierer, nimmt es jenes; sonst fragt es mit einer nummerierten Liste.
# Wer das Projekt vorgeben will: PROJECT_ID=mein-projekt ./deploy/cloudrun.sh
#
# Das Skript legt nur den Dienst SERVICE (Standard: coldchain-control) an bzw. aktualisiert ihn. Andere
# Dienste im Projekt, etwa der Routenoptimierer, bleiben unberührt: Trägt ein vorhandener Dienst
# gleichen Namens nicht die Kennzeichnung app=coldchain-control, bricht das Skript ab.
#
# Optionale Variablen:
#   REGION               Standard europe-west3 (Frankfurt)
#   SERVICE              Name des Dienstes (Standard coldchain-control)
#   PUBLIC               true (Standard): Webapp und Handy-App ohne Google-Anmeldung erreichbar;
#                        false: Aufruf nur mit IAM-Berechtigung (Handy-App dann nicht nutzbar)
#   WEBHOOK_SECRET_NAME  Name eines vorhandenen Secrets im Secret Manager; wird als
#                        COLDCHAIN_WEBHOOK_SECRET für die HMAC-Prüfung der Logger-Webhooks eingebunden
set -euo pipefail

PROJECT_ID="${PROJECT_ID:-}"
REGION="${REGION:-europe-west3}"
SERVICE="${SERVICE:-coldchain-control}"
PUBLIC="${PUBLIC:-true}"
WEBHOOK_SECRET_NAME="${WEBHOOK_SECRET_NAME:-}"
APP_LABEL="coldchain-control"
LABEL="app=${APP_LABEL}"
case "$PUBLIC" in true | false) ;; *) echo "PUBLIC muss true oder false sein." >&2; exit 1 ;; esac

cd "$(dirname "$0")/.."

# Ermittelt das Projekt, wenn PROJECT_ID nicht vorgegeben ist.
choose_project() {
  local ids=() names=() id name index marked=() choice
  while IFS=$'\t' read -r id name; do
    [ -n "$id" ] || continue
    ids+=("$id")
    names+=("$name")
  done < <(gcloud projects list --filter='lifecycleState:ACTIVE' --sort-by=projectId \
    --format='value(projectId,name)' 2>/dev/null || true)

  if [ "${#ids[@]}" -eq 0 ]; then
    echo "Kein Google-Cloud-Projekt gefunden. Ist gcloud angemeldet (gcloud auth login) und" >&2
    echo "gibt es ein Projekt mit Rechnungskonto? Sonst: PROJECT_ID=<id> $0" >&2
    exit 1
  fi
  if [ "${#ids[@]}" -eq 1 ]; then
    PROJECT_ID="${ids[0]}"
    echo "==> Projekt: $PROJECT_ID (das einzige in diesem Konto)"
    return
  fi

  # Mehrere Projekte: Wo der Routenoptimierer läuft, gehört ColdChain Control üblicherweise daneben.
  echo "==> Mehrere Projekte gefunden, suche das mit dem Routenoptimierer ..."
  if [ "${#ids[@]}" -le 12 ]; then
    for index in "${!ids[@]}"; do
      if gcloud run services list --project "${ids[$index]}" --quiet \
        --format='value(metadata.name)' 2>/dev/null | grep -qx 'route-optimizer'; then
        marked+=("$index")
      fi
    done
  fi
  if [ "${#marked[@]}" -eq 1 ]; then
    PROJECT_ID="${ids[${marked[0]}]}"
    echo "==> Projekt: $PROJECT_ID (dort läuft der Routenoptimierer; er bleibt unberührt)"
    echo "    Anderes Projekt gewünscht? Jetzt mit Strg+C abbrechen und PROJECT_ID=<id> vorgeben."
    return
  fi

  echo "Welches Projekt soll ColdChain Control aufnehmen?"
  for index in "${!ids[@]}"; do
    printf '  %d) %s  (%s)\n' "$((index + 1))" "${ids[$index]}" "${names[$index]}"
  done
  if [ ! -t 0 ]; then
    echo "Keine Eingabe möglich. Projekt vorgeben: PROJECT_ID=<id> $0" >&2
    exit 1
  fi
  while true; do
    read -r -p "Nummer eingeben und Enter drücken: " choice
    if [[ "$choice" =~ ^[0-9]+$ ]] && [ "$choice" -ge 1 ] && [ "$choice" -le "${#ids[@]}" ]; then
      PROJECT_ID="${ids[$((choice - 1))]}"
      echo "==> Projekt: $PROJECT_ID"
      return
    fi
    echo "Bitte eine Zahl zwischen 1 und ${#ids[@]} eingeben."
  done
}

if [ -z "$PROJECT_ID" ]; then
  choose_project
fi

# Alle Aufrufe nennen das Projekt ausdrücklich; die gcloud-Voreinstellung bleibt, wie sie ist.
g() { gcloud --project "$PROJECT_ID" "$@"; }

echo "==> APIs aktivieren"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

echo "==> Prüfen, dass kein fremder Dienst überschrieben wird"
if EXISTING="$(g run services describe "$SERVICE" --region "$REGION" \
  --format='value(metadata.labels.app)' 2>/dev/null)"; then
  if [ "$EXISTING" != "$APP_LABEL" ]; then
    echo "Im Projekt gibt es bereits einen Dienst '$SERVICE', der nicht zu ColdChain Control gehört." >&2
    echo "Abbruch, nichts geändert. Anderen Namen wählen: SERVICE=coldchain-control-app $0" >&2
    exit 1
  fi
  echo "    Dienst '$SERVICE' gehört zu ColdChain Control und wird aktualisiert."
else
  echo "    Dienst '$SERVICE' wird neu angelegt."
fi

ARGS=(
  --source . --region "$REGION" --port 8080
  # Kosten nur bei Nutzung (min 0). Höchstens eine Instanz, weil Telemetrie-Puffer,
  # Tracking-Stand und Auftragseingang der Handy-App im Arbeitsspeicher der Instanz liegen.
  --min-instances 0 --max-instances 1 --memory 512Mi --cpu 1
  --update-labels "$LABEL"
)
if [ "$PUBLIC" = "true" ]; then
  ARGS+=(--allow-unauthenticated)
else
  ARGS+=(--no-allow-unauthenticated)
fi

if [ -n "$WEBHOOK_SECRET_NAME" ]; then
  echo "==> Secret $WEBHOOK_SECRET_NAME für die Logger-Webhooks einbinden"
  g services enable secretmanager.googleapis.com
  PROJECT_NUMBER="$(g projects describe "$PROJECT_ID" --format='value(projectNumber)')"
  g secrets add-iam-policy-binding "$WEBHOOK_SECRET_NAME" \
    --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" \
    --role=roles/secretmanager.secretAccessor >/dev/null
  ARGS+=(--update-secrets "COLDCHAIN_WEBHOOK_SECRET=${WEBHOOK_SECRET_NAME}:latest")
fi

echo "==> ColdChain Control bauen und bereitstellen ($SERVICE, $REGION)"
g run deploy "$SERVICE" "${ARGS[@]}"
URL="$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"

echo "==> Speicher klein halten (ältere Container-Images von ColdChain Control)"
# Nur wenn das Repository noch keine Bereinigungsregeln hat: Vorhandene Regeln (etwa die des
# Routenoptimierers) gelten für alle Images und werden nicht ersetzt.
REPOSITORY="cloud-run-source-deploy"
if POLICIES="$(g artifacts repositories list-cleanup-policies "$REPOSITORY" \
  --location="$REGION" --format='value(name)' 2>/dev/null)"; then
  if [ -n "$POLICIES" ]; then
    echo "    Bereinigungsregeln vorhanden, unverändert gelassen."
  else
    POLICY_FILE="$(mktemp)"
    cat >"$POLICY_FILE" <<JSON
[
  {"name": "coldchain-delete-old", "action": {"type": "Delete"},
   "condition": {"tagState": "any", "olderThan": "1d", "packageNamePrefixes": ["$SERVICE"]}},
  {"name": "coldchain-keep-latest", "action": {"type": "Keep"},
   "mostRecentVersions": {"keepCount": 1, "packageNamePrefixes": ["$SERVICE"]}}
]
JSON
    g artifacts repositories set-cleanup-policies "$REPOSITORY" \
      --location="$REGION" --policy="$POLICY_FILE" --no-dry-run >/dev/null ||
      echo "    Hinweis: Bereinigungsregel nicht gesetzt (siehe README)."
    rm -f "$POLICY_FILE"
  fi
else
  echo "    Hinweis: Bereinigungsregeln nicht lesbar, nichts geändert (siehe README)."
fi

# Hinweis auf einen Dienst aus der Zeit vor der Umbenennung; gelöscht wird er nicht automatisch.
OLD_SERVICE="tpulse"
if [ "$SERVICE" != "$OLD_SERVICE" ] && [ "$(g run services describe "$OLD_SERVICE" --region "$REGION" \
  --format='value(metadata.labels.app)' 2>/dev/null || true)" = "tpulse" ]; then
  echo
  echo "Hinweis: Der frühere Dienst '$OLD_SERVICE' läuft noch unter dem alten Namen. Löschen mit:"
  echo "  gcloud run services delete $OLD_SERVICE --project $PROJECT_ID --region $REGION"
fi

cat <<MSG

Fertig.
  Webapp (Leitstelle):  ${URL}
  Handy-App:            ${URL}/mobil
  Prüfung:              ${URL}/api/health

Zugang: $([ "$PUBLIC" = "true" ] && echo "öffentlich, ohne Anmeldung" || echo "nur mit IAM-Berechtigung")
Für Live-Tracking und Buchungen vom Handy muss die Webapp in einem Browser geöffnet sein;
sie ist das führende System der Demo.
Aktualisieren nach Codeänderungen: Skript erneut ausführen.
MSG
