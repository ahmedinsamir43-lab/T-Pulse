#!/usr/bin/env bash
# Bereitstellung von T°Pulse auf Google Cloud Run (ein Dienst: Webapp, Handy-App und API).
#
# Voraussetzungen: gcloud CLI angemeldet (oder Google Cloud Shell), Projekt mit verknüpftem
# Rechnungskonto. Aufruf aus dem Repository-Wurzelverzeichnis:
#
#   PROJECT_ID=mein-projekt ./deploy/cloudrun.sh
#
# Das Skript legt nur den Dienst SERVICE (Standard: tpulse) an bzw. aktualisiert ihn. Andere
# Dienste im Projekt, etwa der Routenoptimierer, bleiben unberührt: Trägt ein vorhandener Dienst
# gleichen Namens nicht die Kennzeichnung app=tpulse, bricht das Skript ab.
#
# Optionale Variablen:
#   REGION               Standard europe-west3 (Frankfurt)
#   SERVICE              Name des Dienstes (Standard tpulse)
#   PUBLIC               true (Standard): Webapp und Handy-App ohne Google-Anmeldung erreichbar;
#                        false: Aufruf nur mit IAM-Berechtigung (Handy-App dann nicht nutzbar)
#   WEBHOOK_SECRET_NAME  Name eines vorhandenen Secrets im Secret Manager; wird als
#                        TPULSE_WEBHOOK_SECRET für die HMAC-Prüfung der Logger-Webhooks eingebunden
set -euo pipefail

PROJECT_ID="${PROJECT_ID:?PROJECT_ID setzen, z. B. PROJECT_ID=mein-projekt ./deploy/cloudrun.sh}"
REGION="${REGION:-europe-west3}"
SERVICE="${SERVICE:-tpulse}"
PUBLIC="${PUBLIC:-true}"
WEBHOOK_SECRET_NAME="${WEBHOOK_SECRET_NAME:-}"
LABEL="app=tpulse"
case "$PUBLIC" in true | false) ;; *) echo "PUBLIC muss true oder false sein." >&2; exit 1 ;; esac

cd "$(dirname "$0")/.."

# Alle Aufrufe nennen das Projekt ausdrücklich; die gcloud-Voreinstellung bleibt, wie sie ist.
g() { gcloud --project "$PROJECT_ID" "$@"; }

echo "==> APIs aktivieren"
g services enable run.googleapis.com cloudbuild.googleapis.com artifactregistry.googleapis.com

echo "==> Prüfen, dass kein fremder Dienst überschrieben wird"
if EXISTING="$(g run services describe "$SERVICE" --region "$REGION" \
  --format='value(metadata.labels.app)' 2>/dev/null)"; then
  if [ "$EXISTING" != "tpulse" ]; then
    echo "Im Projekt gibt es bereits einen Dienst '$SERVICE', der nicht zu T°Pulse gehört." >&2
    echo "Abbruch, nichts geändert. Anderen Namen wählen: SERVICE=tpulse-app $0" >&2
    exit 1
  fi
  echo "    Dienst '$SERVICE' gehört zu T°Pulse und wird aktualisiert."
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
  ARGS+=(--update-secrets "TPULSE_WEBHOOK_SECRET=${WEBHOOK_SECRET_NAME}:latest")
fi

echo "==> T°Pulse bauen und bereitstellen ($SERVICE, $REGION)"
g run deploy "$SERVICE" "${ARGS[@]}"
URL="$(g run services describe "$SERVICE" --region "$REGION" --format='value(status.url)')"

echo "==> Speicher klein halten (ältere Container-Images von T°Pulse)"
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
  {"name": "tpulse-delete-old", "action": {"type": "Delete"},
   "condition": {"tagState": "any", "olderThan": "1d", "packageNamePrefixes": ["$SERVICE"]}},
  {"name": "tpulse-keep-latest", "action": {"type": "Keep"},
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
