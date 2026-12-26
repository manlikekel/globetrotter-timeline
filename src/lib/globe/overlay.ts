import { formatDate, formatKm, placeName, regionOf, tripStats, type Stop } from "@/lib/trip";
import type { Frame } from "./timeline";

export type Ctx = CanvasRenderingContext2D;
type Point = { x: number; y: number };
export const SERIF = '"Instrument Serif", Georgia, serif';
export const SANS = "Manrope, system-ui, sans-serif";
export const CREAM = "#fff7e6";
export const AMBER = "#ffc163";

export const loadFonts = () =>
  Promise.all(
    [`400 48px ${SERIF}`, `600 16px ${SANS}`, `700 16px ${SANS}`].map((f) =>
      document.fonts.load(f),
    ),
  ).catch(() => []);

export const smooth = (v: number) => {
  const t = Math.min(1, Math.max(0, v));
  return t * t * (3 - 2 * t);
};

/** Largest size up to `size` at which the text fits, shortening it only as a last resort. */
export function fit(g: Ctx, text: string, font: (px: number) => string, size: number, max: number) {
  g.font = font(size);
  const w = g.measureText(text).width;
  if (w <= max) return text;
  g.font = font(Math.max(size * 0.5, (size * max) / w));
  let out = text;
  while (out.length > 1 && g.measureText(out + "…").width > max) out = out.slice(0, -1);
  return out === text || g.measureText(text).width <= max ? text : out.trimEnd() + "…";
}

/** Name tags above each stop. `first` is placed before the others when they would overlap. */
export function drawLabels(
  g: Ctx,
  ui: number,
  stops: Stop[],
  project: (s: Stop) => Point | null,
  first: number,
  alpha = 1,
  numberOf: (s: Stop) => number = (s) => stops.indexOf(s) + 1,
  /** Tags stay above this line, clear of the captions. */
  floor = Infinity,
  /** How far above its place a tag floats. */
  lift = 74,
) {
  type Box = { x: number; y: number; w: number; h: number };
  const taken: Box[] = [];
  const order = stops
    .map((_, i) => i)
    .sort((a, b) => Number(b === first) - Number(a === first) || b - a);
  // A place visited twice gets one tag listing both numbers.
  const seen = new Map<string, number[]>();
  stops.forEach((s) => {
    const key = `${s.lat},${s.lng}`;
    seen.set(key, [...(seen.get(key) ?? []), numberOf(s)]);
  });
  const done = new Set<string>();
  for (const i of order) {
    const s = stops[i]!;
    const key = `${s.lat},${s.lng}`;
    if (done.has(key)) continue;
    done.add(key);
    const at = project(s);
    if (!at) continue;
    const name = placeName(s);
    const nums = seen.get(key)!.join(" · ");
    g.font = `700 ${13 * ui}px ${SANS}`;
    const nameW = g.measureText(name).width;
    g.font = `700 ${11 * ui}px ${SANS}`;
    const badge = Math.max(20 * ui, g.measureText(nums).width + 12 * ui);
    const box: Box = { w: badge + nameW + 20 * ui, h: 28 * ui, x: 0, y: at.y - lift * ui };
    box.x = at.x - box.w / 2;
    const { width, height } = g.canvas;
    if (box.x + box.w < 0 || box.x > width || box.y + box.h < 0 || box.y > height) continue;
    if (at.y > floor || at.x < 0 || at.x > width) continue;
    box.x = Math.min(Math.max(box.x, 8 * ui), width - box.w - 8 * ui);
    if (
      taken.some(
        (t) => box.x < t.x + t.w && t.x < box.x + box.w && box.y < t.y + t.h && t.y < box.y + box.h,
      )
    )
      continue;
    taken.push(box);

    g.globalAlpha = alpha;
    g.strokeStyle = "rgba(255,247,230,.75)";
    g.lineWidth = 1.2 * ui;
    g.beginPath();
    g.moveTo(at.x, at.y - 8 * ui);
    g.lineTo(at.x, box.y + box.h);
    g.stroke();
    g.fillStyle = "rgba(8,17,33,.86)";
    g.beginPath();
    g.roundRect(box.x, box.y, box.w, box.h, box.h / 2);
    g.fill();
    g.strokeStyle = "rgba(255,193,99,.5)";
    g.lineWidth = ui;
    g.stroke();
    g.fillStyle = AMBER;
    g.beginPath();
    g.roundRect(box.x + 4 * ui, box.y + 4 * ui, badge, 20 * ui, 10 * ui);
    g.fill();
    g.textBaseline = "middle";
    g.textAlign = "center";
    g.fillStyle = "#1b1508";
    g.fillText(nums, box.x + 4 * ui + badge / 2, box.y + box.h / 2 + ui * 0.5);
    g.font = `700 ${13 * ui}px ${SANS}`;
    g.textAlign = "left";
    g.fillStyle = CREAM;
    g.fillText(name, box.x + badge + 10 * ui, box.y + box.h / 2 + ui * 0.5);
  }
  g.globalAlpha = 1;
}

/** Bottom edge for captions, clear of app buttons (vertical film) or our own (live preview). */
export function captionBase(g: Ctx, ui: number, film: boolean) {
  const { width: w, height: h } = g.canvas;
  return h - (film ? 36 : 20) * ui - (film && h > w * 1.2 ? h * 0.1 : 0) - (film ? 0 : 58 * ui);
}
export function dropShadow(g: Ctx, blur: number) {
  g.shadowColor = blur ? "rgba(2,8,20,.85)" : "transparent";
  g.shadowBlur = blur;
}

/** Place, date and distance along the bottom while flying and landing. */
export function drawCaptions(g: Ctx, ui: number, stops: Stop[], f: Frame, film: boolean) {
  const { width: w, height: h } = g.canvas;
  const pad = (film ? 36 : 20) * ui;
  const base = captionBase(g, ui, film);
  const serif = (px: number) => `400 ${px}px ${SERIF}`;
  const sans = (px: number) => `600 ${px}px ${SANS}`;
  const s = stops[f.i]!;
  const a = smooth(f.into / 0.35) * (f.kind === "stay" ? 1 : smooth(f.left / 0.25));
  const shade = g.createLinearGradient(0, base - 130 * ui, 0, h);
  shade.addColorStop(0, "rgba(4,10,22,0)");
  shade.addColorStop(1, "rgba(4,10,22,.8)");
  g.fillStyle = shade;
  g.fillRect(0, base - 130 * ui, w, h);
  g.textBaseline = "alphabetic";
  dropShadow(g, 14 * ui);
  g.globalAlpha = a;
  g.textAlign = "left";
  const wide = w > h;
  const max = w - pad * 2 - (wide ? 150 * ui : 0);
  g.fillStyle = CREAM;
  if (f.kind === "fly") {
    const route = `${placeName(stops[f.i - 1]!)} → ${placeName(s)}`;
    g.fillText(fit(g, route, serif, 36 * ui, max), pad, base - 26 * ui);
  } else g.fillText(fit(g, placeName(s), serif, 52 * ui, max), pad, base - 28 * ui);
  g.fillStyle = AMBER;
  const under = [
    f.kind === "stay" ? regionOf(s) : "",
    formatDate(s.date),
    wide ? "" : formatKm(f.km),
  ];
  g.fillText(fit(g, under.filter(Boolean).join("  ·  "), sans, 16 * ui, max), pad, base);
  g.globalAlpha = 1;
  if (wide) {
    g.textAlign = "right";
    g.fillStyle = CREAM;
    g.font = sans(20 * ui);
    g.fillText(formatKm(f.km), w - pad, base - 24 * ui);
    g.fillStyle = "rgba(255,247,230,.7)";
    g.font = sans(13 * ui);
    g.fillText(`Stop ${f.i + 1} of ${stops.length}`, w - pad, base);
  }
  dropShadow(g, 0);
}

/** The classic opening: trip name and dates. */
export function drawTitle(g: Ctx, ui: number, title: string, stops: Stop[], alpha: number) {
  const { width: w, height: h } = g.canvas;
  const max = w - 72 * ui;
  g.globalAlpha = alpha;
  const shade = g.createLinearGradient(0, h * 0.25, 0, h * 0.75);
  shade.addColorStop(0, "rgba(4,10,22,0)");
  shade.addColorStop(0.5, "rgba(4,10,22,.62)");
  shade.addColorStop(1, "rgba(4,10,22,0)");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  dropShadow(g, 14 * ui);
  g.fillStyle = CREAM;
  g.fillText(
    fit(g, title, (px) => `400 ${px}px ${SERIF}`, 74 * ui, max),
    w / 2,
    h / 2,
  );
  g.fillStyle = AMBER;
  const dates = tripStats(stops).dates;
  g.fillText(
    fit(g, dates, (px) => `600 ${px}px ${SANS}`, 19 * ui, max),
    w / 2,
    h / 2 + 36 * ui,
  );
  dropShadow(g, 0);
  g.globalAlpha = 1;
}
