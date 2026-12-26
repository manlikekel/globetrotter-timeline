export type Stop = {
  id: string;
  country: string;
  state: string;
  label: string;
  lat: number;
  lng: number;
  date: string;
  position: number;
  /** Read out of `label` by prepareStops(). */
  city?: string;
  /** How the traveller got here from the stop before. */
  by?: Transport;
  /** First stop of another trip in a recap: nothing connects it to the stop before. */
  cut?: boolean;
};
export type Transport = "plane" | "car" | "train" | "boat";
export type LatLng = { lat: number; lng: number };

const RAD = Math.PI / 180;
const EARTH_KM = 6371;
type V3 = [number, number, number];

const toVec = ({ lat, lng }: LatLng): V3 => [
  Math.cos(lat * RAD) * Math.cos(lng * RAD),
  Math.cos(lat * RAD) * Math.sin(lng * RAD),
  Math.sin(lat * RAD),
];
const toLatLng = ([x, y, z]: V3): LatLng => ({
  lat: Math.atan2(z, Math.hypot(x, y)) / RAD,
  lng: Math.atan2(y, x) / RAD,
});
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** Angle between two places seen from the centre of the Earth, in radians (0 to PI). */
export function angleBetween(a: LatLng, b: LatLng) {
  const p = toVec(a);
  const q = toVec(b);
  return Math.atan2(Math.hypot(...cross(p, q)), dot(p, q));
}

export const distanceKm = (a: LatLng, b: LatLng) => angleBetween(a, b) * EARTH_KM;

/** Point a fraction `t` of the way along the shortest route from `a` to `b`. */
export function lerpGreatCircle(a: LatLng, b: LatLng, t: number): LatLng {
  const d = angleBetween(a, b);
  if (d < 1e-6) return { lat: a.lat, lng: a.lng };
  const p = toVec(a);
  let axis = cross(p, toVec(b));
  // Exactly opposite points have no single shortest route: go over the north pole side.
  if (Math.hypot(...axis) < 1e-9) axis = cross(p, Math.abs(p[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0]);
  const n = Math.hypot(...axis);
  const k: V3 = [axis[0] / n, axis[1] / n, axis[2] / n];
  const side = cross(k, p);
  const c = Math.cos(d * t);
  const s = Math.sin(d * t);
  return toLatLng([p[0] * c + side[0] * s, p[1] * c + side[1] * s, p[2] * c + side[2] * s]);
}

/** Middle of a set of places on the sphere, or null when they cancel out. */
export function centreOf(points: LatLng[]): LatLng | null {
  const sum: V3 = [0, 0, 0];
  for (const p of points) toVec(p).forEach((v, i) => (sum[i as 0 | 1 | 2] += v));
  return Math.hypot(...sum) < 1e-3 * points.length ? null : toLatLng(sum);
}

export const placeName = (s: Pick<Stop, "city" | "state" | "country">) =>
  s.city || s.state || s.country;
/** Where that is: "Delta, Nigeria" for Warri, "Nigeria" for Delta, nothing for Nigeria. */
export function regionOf({ city, state, country }: Stop) {
  if (city) return state && state !== city ? `${state}, ${country}` : country;
  return state ? country : "";
}
/** Radians between a stop and the one before it, or 0 when they aren't connected. */
export const legAngle = (from: Stop, to: Stop) => (to.cut ? 0 : angleBetween(from, to));

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
/** "2026-03-12" to "12 Mar 2026", without going through Date so time zones cannot shift the day. */
export function formatDate(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return y && m && d ? `${d} ${MONTHS[m - 1]} ${y}` : iso;
}

/** A date worth saving: complete, real, and not a half-typed year such as 0002. */
export function isValidDate(iso: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso < "1900-01-01" || iso > "2199-12-31") return false;
  const t = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(t.getTime()) && t.toISOString().startsWith(iso);
}

export function tripStats(stops: Stop[]) {
  const km = stops.slice(1).reduce((sum, s, i) => sum + (s.cut ? 0 : distanceKm(stops[i]!, s)), 0);
  const dates = stops.map((s) => s.date).sort();
  const first = dates[0];
  const last = dates.at(-1);
  return {
    stops: stops.length,
    countries: new Set(stops.map((s) => s.country)).size,
    km,
    dates:
      !first || !last
        ? ""
        : first === last
          ? formatDate(first)
          : `${formatDate(first)} – ${formatDate(last)}`,
  };
}

/** The leg that covers the most ground. */
export function longestLeg(stops: Stop[]) {
  let best = { i: 0, angle: 0 };
  for (let i = 1; i < stops.length; i++) {
    const angle = legAngle(stops[i - 1]!, stops[i]!);
    if (angle > best.angle) best = { i, angle };
  }
  return best.i ? { ...best, from: stops[best.i - 1]!, to: stops[best.i]! } : null;
}

export const formatKm = (km: number) => `${Math.round(km).toLocaleString("en-US")} km`;

/** Stable sort: stops on the same day keep the order the traveller gave them. */
export const sortByDate = <T extends { date: string }>(stops: T[]) =>
  [...stops].sort((a, b) => a.date.localeCompare(b.date));
export const inDateOrder = (stops: { date: string }[]) =>
  stops.every((s, i) => i === 0 || stops[i - 1]!.date <= s.date);
