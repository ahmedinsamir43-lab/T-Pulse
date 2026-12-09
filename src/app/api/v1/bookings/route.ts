import { parseBookingOrder, requestClock } from "@/integrations/booking";

/** Automatisierte Buchung aus IWRS oder SAP: prüft den Auftrag gegen die Stammdaten. */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return Response.json(
      { status: 400, code: "invalid_json", message: "Request body is not valid JSON", errors: [] },
      { status: 400 },
    );
  }
  const result = parseBookingOrder(body, requestClock(request.headers));
  if (!result.ok) return Response.json(result.problem, { status: result.problem.status });
  return Response.json(result.ack, { status: 201 });
}
