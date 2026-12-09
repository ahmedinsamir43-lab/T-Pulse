export function GET() {
  return Response.json({
    status: "ok",
    service: "tpulse",
    webhookSignature: process.env.TPULSE_WEBHOOK_SECRET ? "required" : "not_configured",
  });
}
