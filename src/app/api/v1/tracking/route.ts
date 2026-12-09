import {
  parseTrackingPublish,
  type TrackingPublishAck,
  type TrackingStatus,
} from "@/integrations/tracking";
import { publishStatus, replaceViews } from "@/server/trackingStore";

const MAX_BODY_BYTES = 1024 * 1024;

function problem(status: number, code: string, message: string, errors: unknown[] = []) {
  return Response.json({ status, code, message, errors }, { status });
}

/**
 * Die Leitstelle veröffentlicht den Stand ihrer Sendungen für die Tracking-App. Der Aufruf
 * ersetzt den bisherigen Stand. In der Demo ohne Anmeldung, siehe docs/ARCHITECTURE.md.
 */
export async function PUT(request: Request) {
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return problem(413, "payload_too_large", "Body exceeds 1 MiB");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return problem(400, "invalid_json", "Request body is not valid JSON");
  }
  const result = parseTrackingPublish(body);
  if (!result.ok) {
    return problem(422, "validation_failed", "The tracking update was rejected", result.errors);
  }
  const publishedAt = new Date().toISOString();
  const ack: TrackingPublishAck = {
    stored: replaceViews(result.publish.views, publishedAt, result.publish.asOf),
    publishedAt,
  };
  return Response.json(ack);
}

/** Ob eine Leitstelle laufend meldet; die Handy-App richtet danach Uhr und Buchungsweg aus. */
export function GET() {
  const status: TrackingStatus = publishStatus();
  return Response.json(status, { headers: { "Cache-Control": "no-store" } });
}
