import { normalizeBookingNumber } from "@/engine/tracking";
import type { TrackingResponse } from "@/integrations/tracking";
import { getView } from "@/server/trackingStore";

const NO_STORE = { "Cache-Control": "no-store" };

function problem(status: number, code: string, message: string) {
  return Response.json({ status, code, message, errors: [] }, { status, headers: NO_STORE });
}

/** Stand einer Sendung für die Tracking-App, abgerufen über die Buchungsnummer. */
export async function GET(_request: Request, { params }: { params: Promise<{ number: string }> }) {
  const bookingNumber = normalizeBookingNumber((await params).number);
  if (!bookingNumber) {
    return problem(400, "invalid_booking_number", "Expected format TP-YYYY-NNNNN");
  }
  const published = getView(bookingNumber);
  if (!published) {
    return problem(404, "not_found", "No tracking data published for this booking number");
  }
  const response: TrackingResponse = {
    ...published,
    ageMs: Math.max(0, Date.now() - new Date(published.publishedAt).getTime()),
  };
  return Response.json(response, { headers: NO_STORE });
}
