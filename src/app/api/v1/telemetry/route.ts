import { createHmac, timingSafeEqual } from "node:crypto";

import { parseTelemetryMessage, SIGNATURE_HEADER, type TelemetryAck } from "@/integrations/logger";
import { addReadings } from "@/server/telemetryBuffer";

const MAX_BODY_BYTES = 512 * 1024;

function problem(status: number, code: string, message: string, errors: unknown[] = []) {
  return Response.json({ status, code, message, errors }, { status });
}

/** Signatur „sha256=<hex>“ über den unveränderten Body, Schlüssel COLDCHAIN_WEBHOOK_SECRET. */
function signatureValid(secret: string, raw: string, header: string | null): boolean {
  if (!header?.startsWith("sha256=")) return false;
  const expected = createHmac("sha256", secret).update(raw).digest();
  const given = Buffer.from(header.slice("sha256=".length), "hex");
  return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Webhook der Datenlogger: nimmt Messungen eines Geräts entgegen. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return problem(413, "payload_too_large", "Body exceeds 512 KiB");
  }
  const secret = process.env.COLDCHAIN_WEBHOOK_SECRET;
  if (secret && !signatureValid(secret, raw, request.headers.get(SIGNATURE_HEADER))) {
    return problem(401, "invalid_signature", "Missing or invalid X-ColdChain-Signature");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return problem(400, "invalid_json", "Request body is not valid JSON");
  }
  const result = parseTelemetryMessage(body);
  if (!result.ok) {
    return problem(422, "validation_failed", "The telemetry message was rejected", result.errors);
  }
  const { deviceId, messageId, readings } = result.message;
  const ack: TelemetryAck = {
    deviceId,
    messageId,
    ...addReadings(deviceId, readings),
    signature: secret ? "verified" : "not_configured",
  };
  return Response.json(ack, { status: 202 });
}
