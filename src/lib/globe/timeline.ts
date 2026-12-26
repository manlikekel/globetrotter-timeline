import {
  angleBetween,
  centreOf,
  distanceKm,
  lerpGreatCircle,
  type LatLng,
  type Stop,
} from "@/lib/trip";

/*
 * The whole film as a pure function of time. Live replay and video export both call frameAt(), so
 * what you watch is exactly what gets exported.
 */
export type Camera = LatLng & {
  /** Height above the ground, in Earth radii. */
  alt: number;
  /** Degrees leaned back towards the horizon. */
  tilt: number;
};
type Kind = "intro" | "stay" | "fly" | "outro";
type Segment = {
  kind: Kind;
  start: number;
  dur: number;
  /** Stop being shown or flown to. */ i: number;
};
export type Timeline = { stops: Stop[]; segments: Segment[]; duration: number };
export type Frame = {
  kind: Kind;
  i: number;
  /** Eased progress of the current leg; 1 when not flying. */
  p: number;
  /** Seconds into and left of the current segment, for fades. */
  into: number;
  left: number;
  camera: Camera;
  km: number;
};

const MAX_SECONDS = 150;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Gentler than ease(): long legs must not smear past at the halfway point. */
const glide = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function buildTimeline(stops: Stop[]): Timeline {
  const segments: Segment[] = [];
  let at = 0;
  const push = (kind: Kind, dur: number, i: number) => {
    segments.push({ kind, start: at, dur, i });
    at += dur;
  };
  if (!stops.length) return { stops, segments, duration: 0 };
  const legs = stops.slice(1).map((s, i) => {
    const d = angleBetween(stops[i]!, s);
    return d < 1e-6 ? 0 : clamp(2.4 + d * 1.7, 2.4, 6);
  });
  // Very long trips speed up rather than turning into a ten-minute film.
  const body = legs.reduce((a, b) => a + b, 0) + stops.length * 1.7;
  const k = Math.min(1, (MAX_SECONDS - 8) / body);
  push("intro", 3.6, 0);
  push("stay", 1.7 * k, 0);
  legs.forEach((dur, i) => {
    if (dur) push("fly", dur * k, i + 1);
    push("stay", 1.7 * k, i + 1);
  });
  push("outro", 4.4, stops.length - 1);
  return { stops, segments, duration: at };
}

const near = (s: LatLng): Camera => ({ lat: s.lat, lng: s.lng, alt: 0.95, tilt: 36 });

function blend(a: Camera, b: Camera, t: number): Camera {
  return { ...lerpGreatCircle(a, b, t), alt: mix(a.alt, b.alt, t), tilt: mix(a.tilt, b.tilt, t) };
}

/** Far enough back to see every stop, centred on the route. */
export function overview(stops: LatLng[]): Camera {
  const c = centreOf(stops) ?? stops.at(-1) ?? { lat: 15, lng: 10 };
  const spread = Math.max(0, ...stops.map((s) => angleBetween(c, s)));
  return { ...c, lat: clamp(c.lat, -55, 55), alt: clamp(1.3 + spread * 1.1, 1.3, 2.4), tilt: 0 };
}

export function flightCamera(a: LatLng, b: LatLng, p: number): Camera {
  const lift = Math.sin(Math.PI * p) * Math.min(1.35, angleBetween(a, b) * 0.75);
  return { ...lerpGreatCircle(a, b, p), alt: 0.95 + lift, tilt: 36 - lift * 14 };
}

/** How far the parked plane has turned towards its next leg. */
export const turnAt = (f: Frame) =>
  f.kind === "stay" ? glide(clamp((f.into / (f.into + f.left) - 0.45) / 0.5, 0, 1)) : 0;

export function frameAt(tl: Timeline, time: number): Frame {
  const { stops, segments } = tl;
  const t = clamp(time, 0, tl.duration);
  const seg = segments.filter((s) => t >= s.start).at(-1) ?? segments[0]!;
  const into = t - seg.start;
  const raw = seg.dur ? clamp(into / seg.dur, 0, 1) : 1;
  const here = stops[seg.i]!;
  const from = stops[seg.i - 1] ?? here;
  const p = seg.kind === "fly" ? glide(raw) : 1;

  let camera = near(here);
  if (seg.kind === "fly") camera = flightCamera(from, here, p);
  else if (seg.kind === "intro")
    camera = blend(
      { lat: here.lat * 0.4, lng: here.lng - 55, alt: 2.5, tilt: 0 },
      near(here),
      ease(raw),
    );
  else if (seg.kind === "outro") {
    const wide = overview(stops);
    camera = blend(near(here), { ...wide, lng: wide.lng + raw * 8 }, glide(Math.min(1, raw * 1.4)));
  }

  let km = 0;
  for (let i = 1; i < seg.i; i++) km += distanceKm(stops[i - 1]!, stops[i]!);
  if (seg.i > 0) km += distanceKm(from, here) * p;
  return { kind: seg.kind, i: seg.i, p, into, left: seg.dur - into, camera, km };
}
