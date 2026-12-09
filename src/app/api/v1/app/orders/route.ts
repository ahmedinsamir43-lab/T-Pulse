import { parseMobileOrder } from "@/integrations/mobileOrders";
import { pendingOrders, submitOrder } from "@/server/orderInbox";

const NO_STORE = { "Cache-Control": "no-store" };
const MAX_BODY_BYTES = 16 * 1024;

function problem(status: number, code: string, message: string, errors: unknown[] = []) {
  return Response.json({ status, code, message, errors }, { status, headers: NO_STORE });
}

/** Die Handy-App reicht einen Buchungsauftrag ein; gebucht wird in der Leitstelle. */
export async function POST(request: Request) {
  const raw = await request.text();
  if (Buffer.byteLength(raw) > MAX_BODY_BYTES) {
    return problem(413, "payload_too_large", "Body exceeds 16 KiB");
  }
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return problem(400, "invalid_json", "Request body is not valid JSON");
  }
  const parsed = parseMobileOrder(body);
  if (!parsed.ok) {
    return problem(422, "validation_failed", "The order was rejected", parsed.errors);
  }
  if (submitOrder(parsed.order) === "full") {
    return problem(503, "inbox_full", "Too many open orders, please try again later");
  }
  return Response.json(
    { orderId: parsed.order.orderId, status: "pending" },
    { status: 202, headers: NO_STORE },
  );
}

/** Die Leitstelle holt die offenen Aufträge ab. */
export function GET() {
  return Response.json({ orders: pendingOrders() }, { headers: NO_STORE });
}
