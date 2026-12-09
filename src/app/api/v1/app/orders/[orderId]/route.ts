import { ORDER_ID, parseMobileOrderResult } from "@/integrations/mobileOrders";
import { orderStatus, resolveOrder } from "@/server/orderInbox";

const NO_STORE = { "Cache-Control": "no-store" };

function problem(status: number, code: string, message: string, errors: unknown[] = []) {
  return Response.json({ status, code, message, errors }, { status, headers: NO_STORE });
}

type Context = { params: Promise<{ orderId: string }> };

/** Die Handy-App fragt ab, ob die Leitstelle den Auftrag gebucht hat. */
export async function GET(_request: Request, { params }: Context) {
  const { orderId } = await params;
  const status = ORDER_ID.test(orderId) ? orderStatus(orderId) : undefined;
  if (!status) return problem(404, "not_found", "Unknown order");
  return Response.json(status, { headers: NO_STORE });
}

/** Die Leitstelle meldet das Ergebnis eines Auftrags. */
export async function PUT(request: Request, { params }: Context) {
  const { orderId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return problem(400, "invalid_json", "Request body is not valid JSON");
  }
  const parsed = parseMobileOrderResult(body);
  if (!parsed.ok) {
    return problem(422, "validation_failed", "The result was rejected", parsed.errors);
  }
  if (!ORDER_ID.test(orderId) || !resolveOrder(orderId, parsed.result)) {
    return problem(404, "not_found", "Unknown order");
  }
  return Response.json(orderStatus(orderId), { headers: NO_STORE });
}
