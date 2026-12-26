import { describe, expect, it } from "vitest";
import { beatFrom, findBeat } from "@/lib/globe/sound";
import { buildTimeline, cuesOf, flightData, frameAt } from "@/lib/globe/timeline";
import { countWorld, WORLD_TOTAL } from "@/lib/world-count";
import { unwrap } from "@/lib/globe/rings";
import { countries, locate, relocate, searchable, statesOf } from "@/lib/places";
import {
  distanceKm,
  formatDate,
  inDateOrder,
  isValidDate,
  lerpGreatCircle,
  sortByDate,
  tripStats,
  type Stop,
} from "@/lib/trip";

const stop = (id: string, lat: number, lng: number, date = "2026-01-01", country = id): Stop => ({
  id,
  country,
  state: "",
  label: id,
  lat,
  lng,
  date,
  position: 0,
});
const find = (cc: string, state: string) => {
  const c = countries.find((x) => x.isoCode === cc)!;
  return locate(
    c,
    statesOf(cc).find((s) => s.name === state)!,
  );
};

describe("places", () => {
  it("gives every country and state a usable position", () => {
    for (const c of countries)
      for (const at of [locate(c), ...statesOf(c.isoCode).map((s) => locate(c, s))]) {
        expect(Math.abs(at.lat), c.name).toBeLessThanOrEqual(90);
        expect(Math.abs(at.lng), c.name).toBeLessThanOrEqual(180);
      }
  });
  it("puts states in their own country, not in a same-named US town", () => {
    expect(distanceKm(find("NG", "Delta"), { lat: 5.5, lng: 5.9 })).toBeLessThan(80);
    expect(distanceKm(find("GB", "Liverpool"), { lat: 53.41, lng: -2.98 })).toBeLessThan(40);
    expect(distanceKm(find("IT", "Marche"), { lat: 43.4, lng: 13.2 })).toBeLessThan(80);
    expect(distanceKm(find("BE", "Limburg"), { lat: 50.98, lng: 5.4 })).toBeLessThan(60);
  });
  it("repairs stops saved with the old wrong position", () => {
    const old = { ...stop("x", 33.7, -90.7, "2026-01-01", "Nigeria"), state: "Delta" };
    expect(relocate(old).lng).toBeGreaterThan(5);
    const fine = { ...stop("y", 6.5, 3.4, "2026-01-01", "Nigeria"), state: "Lagos" };
    expect(relocate(fine)).toBe(fine);
  });
  it("searches without accents", () => expect(searchable("São Paulo")).toBe("sao paulo"));
});

describe("trip maths", () => {
  it("measures Lagos to London at about 5,000 km", () => {
    const km = distanceKm({ lat: 6.45, lng: 3.39 }, { lat: 51.51, lng: -0.13 });
    expect(km).toBeGreaterThan(4950);
    expect(km).toBeLessThan(5050);
  });
  it("crosses the date line the short way", () => {
    expect(
      Math.abs(lerpGreatCircle({ lat: 0, lng: 170 }, { lat: 0, lng: -170 }, 0.5).lng),
    ).toBeCloseTo(180);
  });
  it("handles exactly opposite and identical places", () => {
    const mid = lerpGreatCircle({ lat: 0, lng: 0 }, { lat: 0, lng: 180 }, 0.5);
    expect(Number.isFinite(mid.lat) && Number.isFinite(mid.lng)).toBe(true);
    expect(lerpGreatCircle({ lat: 9, lng: 7 }, { lat: 9, lng: 7 }, 0.5)).toEqual({
      lat: 9,
      lng: 7,
    });
  });
  it("formats and validates dates", () => {
    expect(formatDate("2026-03-01")).toBe("1 Mar 2026");
    expect(isValidDate("0002-03-01")).toBe(false);
    expect(isValidDate("2026-02-30")).toBe(false);
    expect(isValidDate("2026-02-28")).toBe(true);
  });
  it("sorts by date and keeps same-day order", () => {
    const s = [
      stop("a", 0, 0, "2026-03-01"),
      stop("b", 0, 0, "2026-01-01"),
      stop("c", 0, 0, "2026-01-01"),
    ];
    expect(inDateOrder(s)).toBe(false);
    expect(sortByDate(s).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
});

describe("country outlines", () => {
  it("does not streak across the map at the date line", () => {
    const ring = unwrap([
      [170, 60],
      [-175, 60],
      [-175, 70],
      [170, 70],
      [170, 60],
    ]);
    expect(ring.map(([lng]) => lng)).toEqual([170, 185, 185, 170, 170]);
  });
});

describe("film timeline", () => {
  const stops = [
    stop("a", 9, 7.4),
    stop("b", 52.5, 13.4),
    stop("c", 52.5, 13.4),
    stop("d", -33.9, 151.2),
  ];
  const tl = buildTimeline(stops);
  it("shows every stop in order and ends on the finale", () => {
    const seen: number[] = [];
    for (let t = 0; t <= tl.duration; t += 0.1) {
      const f = frameAt(tl, t);
      if (f.kind === "stay" && seen.at(-1) !== f.i) seen.push(f.i);
    }
    expect(seen).toEqual([0, 1, 2, 3]);
    expect(frameAt(tl, tl.duration).kind).toBe("outro");
  });
  it("never jumps the camera or counts distance backwards", () => {
    let before = frameAt(tl, 0);
    for (let t = 1 / 30; t <= tl.duration; t += 1 / 30) {
      const now = frameAt(tl, t);
      expect(distanceKm(before.camera, now.camera)).toBeLessThan(400);
      expect(Math.abs(now.camera.alt - before.camera.alt)).toBeLessThan(0.12);
      expect(now.km).toBeGreaterThanOrEqual(before.km - 1e-6);
      before = now;
    }
    expect(before.km).toBeCloseTo(tripStats(stops).km, 0);
  });
  it("keeps very long trips to a watchable length", () => {
    const many = Array.from({ length: 80 }, (_, i) =>
      stop(String(i), (i % 9) * 10 - 40, i * 4 - 170),
    );
    expect(buildTimeline(many).duration).toBeLessThanOrEqual(151);
  });
});

describe("social film", () => {
  const stops = [
    stop("a", 9, 7.4, "2026-01-01", "Nigeria"),
    stop("b", 52.5, 13.4, "2026-01-02", "Germany"),
    stop("c", 48.1, 11.6, "2026-01-03", "Germany"),
    stop("d", 35.7, 139.7, "2026-01-04", "Japan"),
  ];
  it("opens mid-flight on the longest leg, then starts at the beginning", () => {
    const tl = buildTimeline(stops, { opening: "hook" });
    expect(frameAt(tl, 0)).toMatchObject({ kind: "hook", i: 3 });
    expect(frameAt(tl, tl.segments[1]!.start + 0.01)).toMatchObject({ kind: "stay", i: 0 });
  });
  it("falls back to a plain opening when there is no flight to show", () => {
    expect(buildTimeline(stops.slice(0, 1), { opening: "hook" }).segments[0]!.kind).toBe("intro");
  });
  it("keeps quick cuts near 15 seconds, photos included", () => {
    const tl = buildTimeline(stops, { opening: "hook", cut: "quick", media: [2, 4, 1, 3] });
    expect(tl.duration).toBeLessThanOrEqual(15.5);
    expect(tl.duration).toBeGreaterThan(9);
  });
  it("stamps each country once", () => {
    const tl = buildTimeline(stops, { stamps: true });
    expect(tl.nth).toEqual([1, 2, 0, 3]);
    expect(cuesOf(tl).filter((c) => c.kind === "stamp")).toHaveLength(3);
  });
  it("lands on the beat", () => {
    const beat = { period: 0.5, offset: 0.13 };
    for (const cue of cuesOf(buildTimeline(stops, { beat })).filter((c) => c.kind === "land")) {
      const off = (((cue.at - beat.offset) / beat.period) % 1) + 1e-9;
      expect(Math.min(off, 1 - off)).toBeLessThan(1e-6);
    }
  });
  it("finds the tempo and first beat of a click track", () => {
    const rate = 8000;
    const mono = new Float32Array(rate * 20);
    for (let t = 0.21; t < 20; t += 60 / 124)
      for (let i = 0; i < 400; i++)
        mono[Math.round(t * rate) + i] = Math.sin(i * 0.06) * Math.exp(-i / 120);
    const beat = findBeat(mono, rate)!;
    expect(60 / beat.period).toBeCloseTo(124, 0);
    // Still in step half a minute later
    expect(Math.abs((60 / 124 - beat.period) * 62)).toBeLessThan(0.05);
    expect(Math.abs(beat.offset - 0.21)).toBeLessThan(0.04);
    expect(findBeat(new Float32Array(rate * 20), rate)).toBeNull();
    const buffer = {} as AudioBuffer;
    expect(beatFrom({ buffer, beat: { period: 0.5, offset: 0.2 } }, 10.1)!.offset).toBeCloseTo(0.1);
  });
  it("shows believable cockpit numbers", () => {
    const [a, b] = [stops[0]!, stops[1]!];
    expect(flightData(a, b, 0).feet).toBe(0);
    expect(flightData(a, b, 0.5).feet).toBeGreaterThan(30000);
    expect(flightData(a, b, 1)).toMatchObject({ feet: 0, knots: 135 });
    expect(flightData(a, b, 0.5).heading).toBeLessThan(30);
  });
  it("counts countries, not territories", () => {
    expect(WORLD_TOTAL).toBe(195);
    expect(countWorld(["NG", "NG", "DE", "GL"])).toBe(2);
  });
});
