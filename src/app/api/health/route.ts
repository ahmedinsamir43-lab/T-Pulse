export function GET() {
  return Response.json({
    status: "ok",
    service: "coldchain-control",
    webhookSignature: process.env.COLDCHAIN_WEBHOOK_SECRET ? "required" : "not_configured",
  });
}
