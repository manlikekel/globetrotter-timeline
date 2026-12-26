import {
  angleBetween,
  centreOf,
  distanceKm,
  legAngle,
  lerpGreatCircle,
  type LatLng,
  type Stop,
  type Transport,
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
export type Kind = "hook" | "intro" | "stay" | "fly" | "outro";
type Segment = {
  kind: Kind;
  start: number;
  dur: number;
  /** Stop being shown or flown to. */ i: number;
};
/** Choices that change how long things last. */
export type Shape = {
  opening?: "hook" | "ticket" | "title";
  cut?: "full" | "quick";
  stamps?: boolean;
  /** Photos and clips at each stop. */
  media?: number[];
  /** Seconds of film between beats, and when the first one lands. */
  beat?: { period: number; offset: number } | null;
  /** Cut to the rider's face during longer flights. */
  closeUps?: boolean;
};
export type Timeline = {
  stops: Stop[];
  segments: Segment[];
  duration: number;
  opening: "hook" | "ticket" | "title";
  quick: boolean;
  /** For each stop: which new country it is (1, 2, 3…), or 0 when already visited. */
  nth: number[];
  stamps: boolean;
  media: number[];
  /** Legs (by the stop they lead to) that cut to a close-up halfway. */
  closeUps: Set<number>;
};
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
  /** How far through a mid-flight close-up, 0 to 1, or null when not in one. */
  closeUp: number | null;
};

const MAX_SECONDS = 150;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
/** Gentler than ease(): long legs must not smear past at the halfway point. */
const glide = (t: number) => t * t * (3 - 2 * t);
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

const QUICK_SECONDS = 15;

/** Seconds after touchdown that the stamp and the first photo appear. */
export const stampAt = (tl: Pick<Timeline, "quick">) => (tl.quick ? 0.08 : 0.45);
export const photoAt = (tl: Pick<Timeline, "quick">, n: number) =>
  tl.quick ? 0.12 + n * 0.12 : 0.6 + n * 0.55;
/** The boarding pass is whole until this many seconds in, then tears. */
export const tearAt = (tl: Pick<Timeline, "quick">) => (tl.quick ? 1.3 : 2.5);

export function buildTimeline(stops: Stop[], shape: Shape = {}): Timeline {
  const { opening = "title", cut = "full", stamps = false, beat = null } = shape;
  const quick = cut === "quick";
  const media = stops.map((_, i) => shape.media?.[i] ?? 0);
  const seen = new Set<string>();
  const nth = stops.map((s) => (seen.has(s.country) ? 0 : seen.add(s.country).size));
  const segments: Segment[] = [];
  let at = 0;
  const push = (kind: Kind, dur: number, i: number) => {
    segments.push({ kind, start: at, dur, i });
    at += dur;
  };
  const tl: Timeline = {
    stops,
    segments,
    duration: 0,
    opening,
    quick,
    nth,
    stamps,
    media,
    closeUps: new Set(),
  };
  if (!stops.length) return tl;

  const angles = stops.slice(1).map((s, i) => legAngle(stops[i]!, s));
  const legs = angles.map((d) => {
    if (d < 1e-6) return 0;
    return quick ? clamp(0.95 + d * 0.4, 0.95, 1.7) : clamp(2.4 + d * 1.7, 2.4, 6);
  });
  const stays = stops.map((_, i) => {
    const n = media[i]!;
    if (quick) return n ? 0.95 + n * 0.2 : 0.6;
    return Math.max(stamps && nth[i] ? 2.1 : 1.7, n ? 2.1 + n * 0.65 : 0);
  });
  const longest = angles.indexOf(Math.max(...angles));
  const teaser = opening === "hook" && longest >= 0 && angles[longest]! > 1e-6;
  const first = quick
    ? opening === "ticket"
      ? 2.3
      : 1.7
    : opening === "ticket"
      ? 4.4
      : teaser
        ? 2.8
        : 3.6;
  const last = quick ? 2.7 : 5.2;
  // Long trips speed up rather than turning into a ten-minute film.
  const body = [...legs, ...stays].reduce((a, b) => a + b, 0);
  const room = (quick ? QUICK_SECONDS : MAX_SECONDS) - first - last;
  const k = clamp(room / body, quick ? 0.55 : 0.1, 1);

  if (shape.closeUps && !quick) {
    const long = angles.flatMap((d, i) =>
      d > 0.12 && (stops[i + 1]!.by ?? "plane") === "plane" && legs[i]! * k > 2 ? [i + 1] : [],
    );
    // Every flight on a short trip, every other one on a long trip.
    tl.closeUps = new Set(long.length > 6 ? long.filter((_, n) => n % 2 === 0) : long);
  }

  push(teaser ? "hook" : "intro", first, teaser ? longest + 1 : 0);
  push("stay", stays[0]! * k, 0);
  legs.forEach((dur, i) => {
    if (dur) {
      let d = dur * k;
      if (beat && beat.period > 0.2) {
        // Touch down on the beat.
        const n = Math.round((at + d - beat.offset) / beat.period);
        const snapped = beat.offset + n * beat.period - at;
        d = snapped < d * 0.75 ? snapped + beat.period : snapped;
      }
      push("fly", d, i + 1);
    }
    push("stay", stays[i + 1]! * k, i + 1);
  });
  push("outro", last, stops.length - 1);
  tl.duration = at;
  return tl;
}

export type Cue = {
  at: number;
  kind:
    | "whoosh"
    | "tear"
    | "flight"
    | "drive"
    | "rail"
    | "sail"
    | "land"
    | "beep"
    | "bell"
    | "horn"
    | "ding"
    | "stamp"
    | "photo"
    | "finale";
  /** How long the sound lasts, for the ones that follow the picture. */
  dur?: number;
};
const RIDE: Record<Transport, [Cue["kind"], Cue["kind"]]> = {
  plane: ["flight", "land"],
  car: ["drive", "beep"],
  train: ["rail", "bell"],
  boat: ["sail", "horn"],
};
/** Everything that should make a sound, in time order. */
export function cuesOf(tl: Timeline): Cue[] {
  const cues: Cue[] = [];
  for (const s of tl.segments) {
    if (s.kind === "hook") cues.push({ at: s.start, kind: "flight", dur: s.dur });
    if (s.kind === "intro") {
      if (tl.opening === "ticket") cues.push({ at: s.start + tearAt(tl), kind: "tear" });
      cues.push({ at: s.start + Math.max(0, s.dur - 1.6), kind: "whoosh", dur: 1.6 });
    }
    if (s.kind === "fly") {
      const [going, arriving] = RIDE[tl.stops[s.i]!.by ?? "plane"];
      cues.push({ at: s.start, kind: going, dur: s.dur }, { at: s.start + s.dur, kind: arriving });
    }
    if (s.kind === "stay") {
      if (s.i > 0 && (tl.stops[s.i]!.by ?? "plane") === "plane")
        cues.push({ at: s.start + 0.22, kind: "ding" });
      if (tl.stamps && tl.nth[s.i]) cues.push({ at: s.start + stampAt(tl), kind: "stamp" });
      for (let n = 0; n < tl.media[s.i]!; n++) {
        const t = photoAt(tl, n);
        if (t < s.dur - 0.2) cues.push({ at: s.start + t, kind: "photo" });
      }
    }
    if (s.kind === "outro") cues.push({ at: s.start, kind: "finale", dur: s.dur });
  }
  return cues.sort((a, b) => a.at - b.at);
}

export type Mood = "smile" | "wow" | "doze" | "cold" | "cheer";
/** How the rider feels right now: gripping on at take-off, then something to suit the leg. */
export function moodAt(tl: Timeline, f: Frame): Mood {
  if (f.kind === "stay" || f.kind === "outro") return "cheer";
  if (f.kind !== "fly") return "smile";
  const here = tl.stops[f.i]!;
  if ((here.by ?? "plane") === "plane" && f.p < 0.14) return "wow";
  if (f.closeUp === null) return "smile";
  // Winter is December to February up north and June to August down south.
  const month = Number(here.date.slice(5, 7));
  const winter = here.lat > 0 ? [12, 1, 2].includes(month) : [6, 7, 8].includes(month);
  const lat = Math.abs(here.lat);
  if (lat > 62 || (winter && lat > 42)) return "cold";
  return legAngle(tl.stops[f.i - 1]!, here) > 0.8 ? "doze" : "cheer";
}

/** What the cockpit would show. Heights and speeds are a believable profile, not real flight data. */
export function flightData(a: LatLng, b: LatLng, p: number) {
  const km = distanceKm(a, b);
  const top = clamp(12000 + km * 14, 12000, 39000);
  const climb = glide(clamp(p / 0.22, 0, 1)) * glide(clamp((1 - p) / 0.25, 0, 1));
  const RAD = Math.PI / 180;
  const here = lerpGreatCircle(a, b, Math.min(p, 0.995));
  const [la, lb, dl] = [here.lat * RAD, b.lat * RAD, (b.lng - here.lng) * RAD];
  const heading = Math.atan2(
    Math.sin(dl) * Math.cos(lb),
    Math.cos(la) * Math.sin(lb) - Math.sin(la) * Math.cos(lb) * Math.cos(dl),
  );
  return {
    feet: Math.round((top * climb) / 10) * 10,
    knots: Math.round(135 + climb * (km > 1500 ? 325 : 240)),
    heading: Math.round((heading / RAD + 360) % 360) % 360,
  };
}

/** How high to film a leg from: city hops need to be seen from much closer than ocean crossings. */
export const heightFor = (angle: number) => (angle ? clamp(0.15 + angle * 2.6, 0.18, 0.95) : 0.95);
const near = (s: LatLng, alt = 0.95): Camera => ({ lat: s.lat, lng: s.lng, alt, tilt: 36 });

function blend(a: Camera, b: Camera, t: number): Camera {
  return { ...lerpGreatCircle(a, b, t), alt: mix(a.alt, b.alt, t), tilt: mix(a.tilt, b.tilt, t) };
}

/** Far enough back to see every stop, centred on the route. */
export function overview(stops: LatLng[]): Camera {
  const c = centreOf(stops) ?? stops.at(-1) ?? { lat: 15, lng: 10 };
  const spread = Math.max(0, ...stops.map((s) => angleBetween(c, s)));
  return { ...c, lat: clamp(c.lat, -55, 55), alt: clamp(0.35 + spread * 2.7, 0.45, 2.4), tilt: 0 };
}

export function flightCamera(a: LatLng, b: LatLng, p: number): Camera {
  const angle = angleBetween(a, b);
  const lift = Math.sin(Math.PI * p) * Math.min(1.35, angle * 0.75);
  return { ...lerpGreatCircle(a, b, p), alt: heightFor(angle) + lift, tilt: 36 - lift * 14 };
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
  const p = seg.kind === "fly" ? glide(raw) : seg.kind === "hook" ? mix(0.26, 0.62, raw) : 1;

  // Between legs, ease from the height of the one that just ended to the one coming up.
  const arrived = seg.i > 0 ? legAngle(from, here) : 0;
  const next = stops[seg.i + 1];
  const leaving = next ? legAngle(here, next) : 0;
  const low = heightFor(arrived || leaving);
  const high = heightFor(leaving || arrived);
  let camera = near(here, seg.kind === "stay" ? mix(low, high, glide(raw)) : low);
  if (seg.kind === "fly") camera = flightCamera(from, here, p);
  else if (seg.kind === "hook")
    // Low and close behind the plane: the film opens mid-flight, then cuts to the start.
    camera = {
      ...lerpGreatCircle(from, here, p),
      alt: mix(1.2, 0.95, raw),
      tilt: mix(30, 24, raw),
    };
  else if (seg.kind === "intro")
    camera = blend(
      { lat: here.lat * 0.4, lng: here.lng - 55, alt: 2.5, tilt: 0 },
      near(here, low),
      ease(raw),
    );
  else if (seg.kind === "outro") {
    const wide = overview(stops);
    camera = blend(
      near(here, low),
      { ...wide, lng: wide.lng + raw * 8 },
      glide(Math.min(1, raw * 1.4)),
    );
  }

  let km = 0;
  for (let i = 1; i < seg.i; i++) km += stops[i]!.cut ? 0 : distanceKm(stops[i - 1]!, stops[i]!);
  if (seg.i > 0 && !here.cut) km += distanceKm(from, here) * p;
  const [open, shut] = [0.36, 0.68];
  const closeUp =
    seg.kind === "fly" && tl.closeUps.has(seg.i) && raw > open && raw < shut
      ? (raw - open) / (shut - open)
      : null;
  return { kind: seg.kind, i: seg.i, p, into, left: seg.dur - into, camera, km, closeUp };
}
