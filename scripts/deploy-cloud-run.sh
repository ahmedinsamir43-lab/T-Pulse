#!/usr/bin/env bash
# Deployment von T°Pulse auf Google Cloud Run.
#
# Baut das Image aus dem Dockerfile mit Cloud Build (--source .) und stellt es als Dienst bereit.
# Voraussetzungen: gcloud ist angemeldet (gcloud auth login), im Projekt sind Cloud Run,
# Cloud Build und Artifact Registry aktiviert.
#
# Einstellungen über Umgebungsvariablen:
#   GCP_PROJECT                  Projekt-ID (Standard: aktives gcloud-Projekt)
#   GCP_REGION                   Region (Standard: europe-west3, Frankfurt)
#   TPULSE_SERVICE               Name des Dienstes (Standard: tpulse)
#   TPULSE_PUBLIC=1              Dienst ohne Anmeldung erreichbar machen (Standard: nur mit IAM)
#   TPULSE_WEBHOOK_SECRET_NAME   Name eines Secrets im Secret Manager; wird als
#                                TPULSE_WEBHOOK_SECRET für die HMAC-Prüfung der Logger-Webhooks
#                                eingebunden (Standard: nicht gesetzt)
set -euo pipefail

cd "$(dirname "$0")/.."

PROJECT="${GCP_PROJECT:-$(gcloud config get-value project 2>/dev/null || true)}"
REGION="${GCP_REGION:-europe-west3}"
SERVICE="${TPULSE_SERVICE:-tpulse}"

if [ -z "$PROJECT" ] || [ "$PROJECT" = "(unset)" ]; then
  echo "Kein Projekt gesetzt. GCP_PROJECT angeben oder 'gcloud config set project <ID>' ausführen." >&2
  exit 1
fi

ARGS=(
  run deploy "$SERVICE"
  --source .
  --project "$PROJECT"
  --region "$REGION"
  --port 8080
  --memory 512Mi
  --cpu 1
  --min-instances 0
  # Der Telemetrie-Puffer liegt im Arbeitsspeicher einer Instanz; mit mehreren Instanzen
  # sähe jede nur einen Teil der Logger-Nachrichten.
  --max-instances 1
)

if [ "${TPULSE_PUBLIC:-0}" = "1" ]; then
  ARGS+=(--allow-unauthenticated)
else
  ARGS+=(--no-allow-unauthenticated)
fi

if [ -n "${TPULSE_WEBHOOK_SECRET_NAME:-}" ]; then
  ARGS+=(--set-secrets "TPULSE_WEBHOOK_SECRET=${TPULSE_WEBHOOK_SECRET_NAME}:latest")
fi

echo "Deployment: Dienst '$SERVICE' in Projekt '$PROJECT', Region '$REGION'"
gcloud "${ARGS[@]}"

URL="$(gcloud run services describe "$SERVICE" --project "$PROJECT" --region "$REGION" \
  --format 'value(status.url)')"
echo "Bereit: $URL"
echo "Prüfung: $URL/api/health"
