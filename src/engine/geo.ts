/**
 * Geometrie ohne externe Dienste.
 * Herkunft: portiert aus route-optimizer (backend/app/tms/geo.py, tms/planning.py).
 */

export const EARTH_RADIUS_KM = 6371.0088;
/** Straßenentfernung ≈ Luftlinie × Umwegfaktor (Annahme aus dem Routenoptimierer) */
export const DETOUR_FACTOR = 1.3;

const rad = (deg: number) => (deg * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const p1 = rad(lat1);
  const p2 = rad(lat2);
  const dp = p2 - p1;
  const dl = rad(lng2 - lng1);
  const a = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(a));
}

/** Geschätzte Straßenentfernung, wenn keine Routengeometrie vorliegt. */
export function roadKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  return haversineKm(lat1, lng1, lat2, lng2) * DETOUR_FACTOR;
}

/** Länge eines Linienzugs aus [lat, lng]-Punkten in km. */
export function pathKm(path: readonly (readonly [number, number])[]): number {
  let km = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!;
    const b = path[i]!;
    km += haversineKm(a[0], a[1], b[0], b[1]);
  }
  return km;
}

/**
 * Punkte auf dem Großkreis zwischen zwei Orten (für Flugsegmente auf der Karte).
 * Längengrade werden fortlaufend geführt, damit die Linie an der Datumsgrenze nicht springt.
 */
export function greatCircle(
  from: readonly [number, number],
  to: readonly [number, number],
  segments = 64,
): [number, number][] {
  const [lat1, lng1] = [rad(from[0]), rad(from[1])];
  const [lat2, lng2] = [rad(to[0]), rad(to[1])];
  const d =
    2 *
    Math.asin(
      Math.sqrt(
        Math.sin((lat2 - lat1) / 2) ** 2 +
          Math.cos(lat1) * Math.cos(lat2) * Math.sin((lng2 - lng1) / 2) ** 2,
      ),
    );
  if (d === 0) return [[from[0], from[1]]];
  const points: [number, number][] = [];
  let previousLng: number | undefined;
  for (let i = 0; i <= segments; i++) {
    const f = i / segments;
    const a = Math.sin((1 - f) * d) / Math.sin(d);
    const b = Math.sin(f * d) / Math.sin(d);
    const x = a * Math.cos(lat1) * Math.cos(lng1) + b * Math.cos(lat2) * Math.cos(lng2);
    const y = a * Math.cos(lat1) * Math.sin(lng1) + b * Math.cos(lat2) * Math.sin(lng2);
    const z = a * Math.sin(lat1) + b * Math.sin(lat2);
    const lat = deg(Math.atan2(z, Math.hypot(x, y)));
    let lng = deg(Math.atan2(y, x));
    if (previousLng !== undefined) {
      while (lng - previousLng > 180) lng -= 360;
      while (lng - previousLng < -180) lng += 360;
    }
    previousLng = lng;
    points.push([lat, lng]);
  }
  return points;
}
