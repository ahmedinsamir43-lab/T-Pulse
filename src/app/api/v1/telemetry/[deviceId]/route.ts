import { findDevice } from "@/data/equipment";
import { getReadings } from "@/server/telemetryBuffer";

/** Gepufferte Messungen eines Geräts, optional ab einem Zeitpunkt (?since=ISO-8601). */
export async function GET(request: Request, { params }: { params: Promise<{ deviceId: string }> }) {
  const { deviceId } = await params;
  if (!findDevice(deviceId)) {
    return Response.json(
      { status: 404, code: "unknown_device", message: "Device is not registered", errors: [] },
      { status: 404 },
    );
  }
  const since = new URL(request.url).searchParams.get("since") ?? undefined;
  const readings = getReadings(deviceId, since);
  return Response.json(
    { deviceId, count: readings.length, readings },
    { headers: { "Cache-Control": "no-store" } },
  );
}
