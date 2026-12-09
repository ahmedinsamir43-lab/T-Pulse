import { requestClock } from "@/integrations/booking";
import { parseQuoteRequest } from "@/integrations/quotes";

/** Preisauskunft: buchbare Transportketten mit Zeitplan und Nettopreis. */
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
  const result = parseQuoteRequest(body, requestClock(request.headers));
  if (!result.ok) return Response.json(result.problem, { status: result.problem.status });
  return Response.json(result.response, { status: 200 });
}
