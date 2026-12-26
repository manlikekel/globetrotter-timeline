import { CLIP_FPS, type LoadedMedia } from "@/lib/media";
import { countryCodeOf } from "@/lib/places";
import type { Studio } from "@/lib/studio";
import {
  distanceKm,
  formatDate,
  formatKm,
  longestLeg,
  placeName,
  tripStats,
  type Stop,
} from "@/lib/trip";
import { countWorld, WORLD_TOTAL } from "@/lib/world-count";
import { flagOf } from "./flags";
import {
  AMBER,
  captionBase,
  CREAM,
  drawCaptions,
  drawTitle,
  dropShadow,
  fit,
  SANS,
  SERIF,
  smooth,
  type Ctx,
} from "./overlay";
import {
  flightData,
  moodAt,
  photoAt,
  stampAt,
  tearAt,
  type Frame,
  type Timeline,
} from "./timeline";

export type Show = {
  title: string;
  studio: Studio;
  media: Map<string, LoadedMedia[]>;
  /** Trips joined together in a recap, or 0 for an ordinary film. */
  trips: number;
  /** Where the rider's head is, for the words beside it. */
  head?: { x: number; y: number } | null;
};

const INK = "#b3261a";
const PAPER = "#f6ecd6";
const NAVY = "#122036";
const EARTH_AROUND = 40075;
const serif = (px: number) => `400 ${px}px ${SERIF}`;
const sans = (px: number) => `600 ${px}px ${SANS}`;
const bold = (px: number) => `700 ${px}px ${SANS}`;
/** Overshoots a little, then settles: things pop into place. */
const pop = (t: number) => {
  const x = Math.min(1, Math.max(0, t)) - 1;
  return 1 + 2.7 * x ** 3 + 1.7 * x ** 2;
};
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

/** Opening line used until the traveller writes their own. */
export function suggestHook(stops: Stop[]) {
  const { countries, km } = tripStats(stops);
  if (countries > 1) {
    // Non-breaking spaces keep each sentence whole when the line wraps.
    return `${countries}\u00a0countries. ${formatKm(km).replace(" ", "\u00a0")}. One\u00a0trip.`;
  }
  return stops.length > 1 ? `${formatKm(km)} in one trip. Watch this.` : "Come fly with me.";
}

/** Splits text over at most `rows` lines, at the largest size that fits the width. */
function wrap(
  g: Ctx,
  text: string,
  font: (px: number) => string,
  size: number,
  max: number,
  rows: number,
) {
  const words = text.split(/[ \t\n]+/).filter(Boolean);
  for (let px = size; ; px *= 0.92) {
    g.font = font(px);
    const lines: string[] = [];
    let line = "";
    for (const word of words) {
      const next = line ? `${line} ${word}` : word;
      if (line && g.measureText(next).width > max) {
        lines.push(line);
        line = word;
      } else line = next;
    }
    lines.push(line);
    const fits = lines.length <= rows && lines.every((l) => g.measureText(l).width <= max);
    if (fits || px < size * 0.35) return { lines: lines.slice(0, rows), px };
  }
}

/** Everything drawn over the globe for one frame of the film. */
export function drawShow(g: Ctx, ui: number, tl: Timeline, f: Frame, show: Show, film: boolean) {
  const { stops } = tl;
  const { studio } = show;
  if (f.kind === "hook" || (f.kind === "intro" && tl.opening === "hook"))
    drawHook(g, ui, stops, f, show);
  else if (f.kind === "intro" && tl.opening === "ticket") {
    drawTicket(g, ui, stops, show, { torn: f.into - tearAt(tl), into: f.into });
    if (studio.hook.trim()) drawHook(g, ui, stops, f, show);
  } else if (f.kind === "intro")
    drawTitle(
      g,
      ui,
      studio.hook.trim() || show.title,
      stops,
      smooth(f.into / 0.5) * smooth(f.left / 0.6),
    );
  else if (f.kind === "outro") drawFinale(g, ui, tl, f, show, film);
  else {
    drawCaptions(g, ui, stops, f, film);
    if (studio.stamps) drawTally(g, ui, tl, f, film);
    const flying = f.kind === "fly" && (stops[f.i]!.by ?? "plane") === "plane";
    if (flying && studio.hud && f.closeUp === null) drawCockpit(g, ui, stops, f);
    if (f.kind === "fly" && studio.rider.on && studio.rider.reactions)
      drawFeeling(g, ui, tl, f, show);
    if (f.kind === "stay") {
      if (tl.stamps && tl.nth[f.i])
        drawStamp(g, ui, stops[f.i]!, tl.nth[f.i]!, f.into - stampAt(tl), f.left);
      drawPhotos(g, ui, tl, f, show.media.get(stops[f.i]!.id) ?? []);
    }
  }
  // A flash hides hard cuts: out of the cold open, and between trips in a recap.
  const cut =
    f.kind === "hook"
      ? 1 - f.left / 0.1
      : f.kind === "stay" && (f.i === 0 ? tl.segments[0]!.kind === "hook" : stops[f.i]!.cut)
        ? 1 - f.into / 0.28
        : 0;
  if (cut > 0) {
    g.globalAlpha = Math.min(1, cut) * 0.9;
    g.fillStyle = "#ffffff";
    g.fillRect(0, 0, g.canvas.width, g.canvas.height);
    g.globalAlpha = 1;
  }
}

function drawHook(g: Ctx, ui: number, stops: Stop[], f: Frame, show: Show) {
  const { width: w, height: h } = g.canvas;
  const text = show.studio.hook.trim() || suggestHook(stops);
  const { lines, px } = wrap(g, text, bold, Math.min(w * 0.1, h * 0.13), w * 0.84, 4);
  const gap = px * 1.2;
  // Below the plane, but above where vertical apps put their buttons.
  const top =
    h * (f.kind === "intro" ? 0.17 : h > w ? 0.72 : 0.79) - ((lines.length - 1) * gap) / 2;
  // Readable from the very first frame, which is also what most apps use as the thumbnail.
  g.globalAlpha = smooth(f.left / 0.15);
  g.textAlign = "center";
  g.textBaseline = "middle";
  lines.forEach((line, i) => {
    const k = 0.9 + 0.1 * pop(f.into / 0.3 - i * 0.25);
    g.save();
    g.translate(w / 2, top + i * gap);
    g.scale(k, k);
    g.font = bold(px);
    g.lineJoin = "round";
    g.lineWidth = px * 0.16;
    g.strokeStyle = "rgba(4,10,22,.9)";
    dropShadow(g, 20 * ui);
    g.strokeText(line, 0, 0);
    dropShadow(g, 0);
    g.fillStyle = i === lines.length - 1 && lines.length > 1 ? AMBER : "#ffffff";
    g.fillText(line, 0, 0);
    g.restore();
  });
  g.globalAlpha = 1;
}

/** Little words by the rider's head: snoring, shivering, or thrilled to be taking off. */
function drawFeeling(g: Ctx, ui: number, tl: Timeline, f: Frame, show: Show) {
  const mood = moodAt(tl, f);
  const at = show.head;
  if (!at || (mood !== "doze" && mood !== "cold" && mood !== "wow")) return;
  const near = f.closeUp !== null;
  const px = (near ? 30 : 15) * ui;
  const t = f.into;
  dropShadow(g, 10 * ui);
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const word = (
    text: string,
    x: number,
    y: number,
    size: number,
    turn: number,
    colour: string,
    alpha: number,
  ) => {
    g.save();
    g.globalAlpha = clamp01(alpha);
    g.translate(at.x + x, at.y + y);
    g.rotate(turn);
    g.font = bold(size);
    g.lineWidth = size * 0.2;
    g.strokeStyle = "rgba(4,10,22,.85)";
    g.strokeText(text, 0, 0);
    g.fillStyle = colour;
    g.fillText(text, 0, 0);
    g.restore();
  };
  if (mood === "doze")
    for (let i = 0; i < 3; i++) {
      const k = (t * 0.7 + i / 3) % 1;
      const size = px * (0.6 + k * 0.9);
      word(
        "Z",
        px * (1.6 + k * 2.4),
        -px * (0.4 + k * 2.6),
        size,
        0.2,
        "#ffffff",
        Math.sin(k * Math.PI) * 1.4,
      );
    }
  else if (mood === "cold")
    word("Brrr!", px * 2.7, -px * 0.9, px, 0.12 + Math.sin(t * 55) * 0.03, "#9fe3ff", 1);
  else
    word(
      "Woohoo!",
      px * 4.6,
      px * 0.6,
      px,
      -0.12,
      AMBER,
      smooth(t / 0.15) * smooth((0.14 - f.p) / 0.04),
    );
  dropShadow(g, 0);
  g.globalAlpha = 1;
}

/** Boarding pass. `torn` is seconds since it tore; negative while still whole. */
export function drawTicket(
  g: Ctx,
  ui: number,
  stops: Stop[],
  show: Show,
  {
    torn,
    into,
    x: cx = g.canvas.width / 2,
    y,
    width,
  }: { torn: number; into: number; x?: number; y?: number; width?: number },
) {
  const { width: w, height: h } = g.canvas;
  const tw = width ?? Math.min(w * 0.88, h * 1.05, 868 * ui);
  const th = tw * 0.42;
  const stub = tw * 0.27;
  const enter = pop(into / 0.55);
  const go = clamp01(torn / 0.75) ** 2;
  if (go >= 1) return;
  const cy = (y ?? h * 0.46) + (1 - enter) * h * 0.5;
  const part = (
    x: number,
    width: number,
    drift: number,
    spin: number,
    fall: number,
    right: boolean,
    draw: () => void,
  ) => {
    g.save();
    g.globalAlpha = 1 - go;
    g.translate(cx + x + width / 2 + drift * go * w * 0.4, cy + fall * go * h * 0.4);
    g.rotate(spin * go - 0.035);
    g.translate(-width / 2, -th / 2);
    const r = tw * 0.025;
    const notch = tw * 0.018;
    g.beginPath();
    if (right) {
      g.moveTo(notch, 0);
      g.arcTo(width, 0, width, th, r);
      g.arcTo(width, th, 0, th, r);
      g.lineTo(notch, th);
      g.arc(0, th, notch, 0, -Math.PI / 2, true);
      g.lineTo(0, notch);
      g.arc(0, 0, notch, Math.PI / 2, 0, true);
    } else {
      g.moveTo(r, 0);
      g.lineTo(width - notch, 0);
      g.arc(width, 0, notch, Math.PI, Math.PI / 2, true);
      g.lineTo(width, th - notch);
      g.arc(width, th, notch, -Math.PI / 2, Math.PI, true);
      g.lineTo(r, th);
      g.arcTo(0, th, 0, 0, r);
      g.arcTo(0, 0, width, 0, r);
    }
    g.closePath();
    g.shadowColor = "rgba(0,0,0,.55)";
    g.shadowBlur = 30 * ui;
    g.shadowOffsetY = 10 * ui;
    g.fillStyle = PAPER;
    g.fill();
    g.shadowColor = "transparent";
    g.shadowBlur = g.shadowOffsetY = 0;
    g.clip();
    draw();
    g.restore();
  };
  const field = (
    label: string,
    value: string,
    x: number,
    fy: number,
    max: number,
    size: number,
    font = bold,
  ) => {
    g.textAlign = "left";
    g.textBaseline = "alphabetic";
    g.fillStyle = "rgba(18,32,54,.55)";
    g.font = bold(tw * 0.0165);
    g.fillText(label.toUpperCase(), x, fy);
    g.fillStyle = NAVY;
    g.fillText(fit(g, value, font, size, max), x, fy + size * 1.08);
  };
  const accent = show.studio.accent;
  const first = stops[0]!;
  const last = stops.at(-1)!;
  const name = show.studio.traveller.trim() || "The traveller";
  const main = tw - stub;
  const p = tw * 0.035;
  part(-tw / 2, main, -1, -0.25, -0.5, false, () => {
    g.fillStyle = NAVY;
    g.fillRect(0, 0, main, th * 0.19);
    g.fillStyle = accent;
    g.fillRect(0, th * 0.19, main, th * 0.018);
    g.fillStyle = PAPER;
    g.textBaseline = "middle";
    g.textAlign = "left";
    g.font = bold(tw * 0.026);
    g.fillText("BOARDING PASS", p, th * 0.1);
    g.textAlign = "right";
    g.fillText(fit(g, show.title, serif, tw * 0.036, main * 0.5), main - p, th * 0.1);
    const half = (main - p * 3) / 2;
    field("From", placeName(first), p, th * 0.34, half - p, tw * 0.058, serif);
    field("To", placeName(last), p * 2 + half, th * 0.34, half, tw * 0.058, serif);
    g.fillStyle = INK;
    g.font = bold(tw * 0.04);
    g.textAlign = "center";
    g.fillText("→", p + half - p * 0.2, th * 0.47);
    field("Passenger", name, p, th * 0.67, half - p, tw * 0.03);
    field("Departs", formatDate(first.date), p * 2 + half, th * 0.67, half * 0.62, tw * 0.03);
    field("Stops", String(stops.length), p * 2 + half * 1.68, th * 0.67, half * 0.3, tw * 0.03);
    // Barcode, the same every time for the same trip
    let seed = [...show.title].reduce((a, c) => (a * 31 + c.charCodeAt(0)) % 9973, 7);
    g.fillStyle = NAVY;
    for (let x = p; x < main - p;) {
      seed = (seed * 137 + 11) % 9973;
      const bar = tw * 0.0016 * (1 + (seed % 3));
      g.fillRect(x, th * 0.87, bar, th * 0.09);
      x += bar + tw * 0.0018 * (1 + (seed % 2));
    }
  });
  part(tw / 2 - stub, stub, 1, 0.5, 0.7, true, () => {
    g.fillStyle = NAVY;
    g.fillRect(0, 0, stub, th * 0.19);
    g.fillStyle = accent;
    g.fillRect(0, th * 0.19, stub, th * 0.018);
    g.setLineDash([tw * 0.008, tw * 0.007]);
    g.strokeStyle = "rgba(18,32,54,.45)";
    g.lineWidth = tw * 0.003;
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, th);
    g.stroke();
    g.setLineDash([]);
    field("Seat", "1A", p, th * 0.34, stub / 2, tw * 0.05);
    field(
      "Gate",
      String(tripStats(stops).countries),
      stub * 0.56,
      th * 0.34,
      stub * 0.35,
      tw * 0.05,
    );
    field("Distance", formatKm(tripStats(stops).km), p, th * 0.62, stub - p * 1.6, tw * 0.028);
    const codes = [...new Set(stops.map((s) => countryCodeOf(s.country)))].slice(0, 5);
    codes.forEach((c, i) => {
      const flag = flagOf(c);
      const fw = Math.min(tw * 0.04, (stub - p * 1.6) / 5 - tw * 0.005);
      if (flag) g.drawImage(flag, p + i * (fw + tw * 0.005), th * 0.82, fw, fw * 0.75);
    });
  });
  g.globalAlpha = 1;
}

/** Running count of countries, top left. */
function drawTally(g: Ctx, ui: number, tl: Timeline, f: Frame, film: boolean) {
  const { width: w, height: h } = g.canvas;
  const codes: string[] = [];
  tl.stops.forEach((s, i) => {
    const here = i < f.i || (i === f.i && f.kind === "stay" && f.into > stampAt(tl));
    if (tl.nth[i] && here) codes.push(countryCodeOf(s.country) ?? "");
  });
  if (!codes.length) return;
  const pad = (film ? 36 : 16) * ui;
  const y = film && h > w * 1.2 ? h * 0.075 : pad;
  const fw = 30 * ui;
  const fh = fw * 0.75;
  const room = Math.max(1, Math.floor((w * (h > w ? 0.62 : 0.4)) / (fw + 6 * ui)));
  const shown = codes.slice(-room);
  dropShadow(g, 8 * ui);
  shown.forEach((c, i) => {
    const flag = flagOf(c);
    const newest =
      i === shown.length - 1 && f.kind === "stay" && tl.nth[f.i] && f.into > stampAt(tl);
    const k = newest ? pop((f.into - stampAt(tl)) / 0.3) : 1;
    const x = pad + i * (fw + 6 * ui);
    if (flag) g.drawImage(flag, x + (fw * (1 - k)) / 2, y + (fh * (1 - k)) / 2, fw * k, fh * k);
  });
  g.textAlign = "left";
  g.textBaseline = "top";
  g.fillStyle = CREAM;
  g.font = bold(13 * ui);
  g.fillText(
    `${codes.length} ${codes.length === 1 ? "country" : "countries"}`,
    pad,
    y + fh + 7 * ui,
  );
  dropShadow(g, 0);
}

/** Passport stamp slammed onto the screen for each new country. */
function drawStamp(g: Ctx, ui: number, s: Stop, nth: number, t: number, left: number) {
  if (t < 0) return;
  const { width: w, height: h } = g.canvas;
  const tall = h > w * 1.2;
  const r = tall ? w * 0.17 : Math.min(h * 0.17, w * 0.13);
  const x = tall ? w * 0.77 : w * 0.17;
  const y = tall ? h * 0.655 : h * 0.47;
  const hit = clamp01(t / 0.16);
  const shake = t > 0.16 && t < 0.4 ? Math.sin(t * 90) * (0.4 - t) * 12 * ui : 0;
  g.save();
  g.globalAlpha = hit * smooth(left / 0.2);
  g.translate(x + shake, y);
  const k = 1 + (1 - hit) ** 2 * 1.6;
  g.scale(k, k);
  g.rotate(nth % 2 ? -0.2 : 0.16);
  g.shadowColor = "rgba(0,0,0,.45)";
  g.shadowBlur = 18 * ui;
  g.fillStyle = PAPER;
  g.beginPath();
  // Perforated edge, like a postage seal
  for (let i = 0; i <= 96; i++) {
    const a = (i / 96) * Math.PI * 2;
    const rr = r * (1.03 + 0.025 * Math.cos(a * 32));
    if (i) g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else g.moveTo(rr, 0);
  }
  g.fill();
  g.shadowColor = "transparent";
  g.shadowBlur = 0;
  g.strokeStyle = INK;
  g.lineWidth = r * 0.035;
  for (const q of [0.92, 0.66]) {
    g.beginPath();
    g.arc(0, 0, r * q, 0, Math.PI * 2);
    g.stroke();
  }
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const ring = (text: string, centre: number, flip: boolean) => {
    const size = r * 0.155;
    g.font = bold(size);
    const step = (c: string) => (g.measureText(c).width + size * 0.12) / (r * 0.79);
    const chars = [...text];
    const span = chars.reduce((a, c) => a + step(c), 0);
    const squeeze = Math.min(1, 2.6 / span);
    let a = centre - ((flip ? -1 : 1) * span * squeeze) / 2;
    for (const c of chars) {
      const half = (step(c) * squeeze) / 2;
      a += flip ? -half : half;
      g.save();
      g.rotate(a);
      g.translate(0, -r * 0.79);
      if (flip) g.rotate(Math.PI);
      g.scale(squeeze, 1);
      g.fillText(c, 0, 0);
      g.restore();
      a += flip ? -half : half;
    }
  };
  ring(s.country.toUpperCase().slice(0, 28), 0, false);
  ring("ARRIVED", Math.PI, true);
  const flag = flagOf(countryCodeOf(s.country));
  if (flag) g.drawImage(flag, -r * 0.27, -r * 0.47, r * 0.54, r * 0.405);
  g.font = bold(r * 0.155);
  g.fillText(formatDate(s.date).toUpperCase(), 0, r * 0.1);
  g.font = bold(r * 0.115);
  g.fillText(`COUNTRY No. ${nth}`, 0, r * 0.32);
  g.restore();
}

/** Polaroids that drop in while the plane is parked. */
function drawPhotos(g: Ctx, ui: number, tl: Timeline, f: Frame, media: LoadedMedia[]) {
  const { width: w, height: h } = g.canvas;
  const s = tl.stops[f.i]!;
  const tall = h > w * 1.2;
  const size = tall ? w * 0.4 : Math.min(h * 0.46, w * 0.3);
  const cx = tall ? w * 0.5 : w * 0.79;
  const cy = tall ? h * 0.26 : h * 0.4;
  const spread = media.length - 1;
  media.forEach((m, n) => {
    const t = f.into - photoAt(tl, n);
    if (t < 0) return;
    const k = pop(t / 0.3);
    const away = smooth(f.left / 0.22);
    const side = n - spread / 2;
    g.save();
    g.globalAlpha = clamp01(t / 0.1) * away;
    g.translate(
      cx + side * size * (tall ? 0.42 : 0.2),
      cy + (n % 2 ? 1 : -1) * size * 0.05 * Math.min(1, spread) + (1 - away) * h * 0.06,
    );
    g.rotate([-0.07, 0.06, -0.03, 0.09][n % 4]!);
    g.scale(1.25 - 0.25 * k, 1.25 - 0.25 * k);
    const edge = size * 0.055;
    const low = size * 0.2;
    g.shadowColor = "rgba(0,0,0,.5)";
    g.shadowBlur = 26 * ui;
    g.shadowOffsetY = 8 * ui;
    g.fillStyle = "#fdfbf5";
    g.beginPath();
    g.roundRect(-size / 2 - edge, -size / 2 - edge, size + edge * 2, size + edge + low, 4 * ui);
    g.fill();
    g.shadowColor = "transparent";
    g.shadowBlur = g.shadowOffsetY = 0;
    const pic = m.frames[m.clip ? Math.min(m.frames.length - 1, Math.floor(t * CLIP_FPS)) : 0];
    if (pic) {
      const side = Math.min(pic.width, pic.height);
      // Portraits keep the top of the picture, where faces are.
      const top = (pic.height - side) * (pic.height > pic.width ? 0.3 : 0.5);
      g.imageSmoothingQuality = "high";
      g.drawImage(pic, (pic.width - side) / 2, top, side, side, -size / 2, -size / 2, size, size);
    }
    g.fillStyle = NAVY;
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(fit(g, placeName(s), serif, size * 0.11, size), 0, size / 2 + low / 2);
    g.restore();
  });
}

/** Altitude, speed and heading, styled after a primary flight display. */
function drawCockpit(g: Ctx, ui: number, stops: Stop[], f: Frame) {
  const { width: w, height: h } = g.canvas;
  const d = flightData(stops[f.i - 1]!, stops[f.i]!, f.p);
  const tall = h > w * 1.2;
  const tw = 58 * ui;
  const th = Math.min(h * 0.32, 230 * ui);
  const y = tall ? h * 0.52 : h * 0.43;
  const pad = (tall ? 20 : 30) * ui;
  g.globalAlpha = smooth(f.into / 0.4) * smooth(f.left / 0.3);
  const tape = (
    x: number,
    value: number,
    step: number,
    perStep: number,
    right: boolean,
    label: string,
  ) => {
    g.save();
    g.beginPath();
    g.roundRect(x, y - th / 2, tw, th, 6 * ui);
    g.fillStyle = "rgba(10,16,26,.62)";
    g.fill();
    g.clip();
    g.strokeStyle = g.fillStyle = "rgba(255,255,255,.8)";
    g.lineWidth = 1.2 * ui;
    g.font = sans(11 * ui);
    g.textBaseline = "middle";
    g.textAlign = right ? "left" : "right";
    const from = Math.ceil((value - (th / 2 / perStep) * step) / step);
    const to = Math.floor((value + (th / 2 / perStep) * step) / step);
    for (let i = Math.max(0, from); i <= to; i++) {
      const ty = y - ((i * step - value) / step) * perStep;
      g.beginPath();
      g.moveTo(right ? x : x + tw, ty);
      g.lineTo(right ? x + 7 * ui : x + tw - 7 * ui, ty);
      g.stroke();
      g.fillText(String(i * step), right ? x + 11 * ui : x + tw - 11 * ui, ty);
    }
    g.fillStyle = "#05080d";
    g.strokeStyle = "#ffffff";
    g.lineWidth = 1.4 * ui;
    g.beginPath();
    g.rect(x + 1 * ui, y - 13 * ui, tw - 2 * ui, 26 * ui);
    g.fill();
    g.stroke();
    g.fillStyle = "#4dff88";
    g.font = bold(15 * ui);
    g.textAlign = "center";
    g.fillText(String(value), x + tw / 2, y + ui);
    g.restore();
    dropShadow(g, 8 * ui);
    g.fillStyle = "#7fe3ff";
    g.font = bold(11 * ui);
    g.textAlign = "center";
    g.textBaseline = "alphabetic";
    g.fillText(label, x + tw / 2, y - th / 2 - 7 * ui);
    dropShadow(g, 0);
  };
  tape(pad, d.knots, 20, 30 * ui, false, "KNOTS");
  tape(w - pad - tw, d.feet, 1000, 42 * ui, true, "FEET");
  dropShadow(g, 8 * ui);
  g.textAlign = "center";
  g.textBaseline = "top";
  g.fillStyle = "#4dff88";
  g.font = bold(14 * ui);
  g.fillText(`HDG ${String(d.heading).padStart(3, "0")}°`, pad + tw / 2, y + th / 2 + 7 * ui);
  dropShadow(g, 0);
  g.globalAlpha = 1;
}

/** Closing card: totals, and a question for the comments. */
function drawFinale(g: Ctx, ui: number, tl: Timeline, f: Frame, show: Show, film: boolean) {
  const { width: w, height: h } = g.canvas;
  const { stops, quick } = tl;
  const stats = tripStats(stops);
  const seen = countWorld(stops.map((s) => countryCodeOf(s.country) ?? ""));
  const start = quick ? 0.25 : 1;
  const base = captionBase(g, ui, film);
  const max = w - 72 * ui;
  const ending = show.studio.ending.trim();
  const y = base - ((ending ? 62 : 6) + (show.trips ? 24 : 0)) * ui;
  const shade = g.createLinearGradient(0, y - 190 * ui, 0, h);
  g.globalAlpha = smooth((f.into - start) / 0.5);
  shade.addColorStop(0, "rgba(4,10,22,0)");
  shade.addColorStop(0.55, "rgba(4,10,22,.74)");
  shade.addColorStop(1, "rgba(4,10,22,.9)");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  g.textAlign = "center";
  g.textBaseline = "alphabetic";
  dropShadow(g, 14 * ui);
  g.fillStyle = "rgba(255,247,230,.8)";
  g.fillText(fit(g, show.title, serif, 27 * ui, max), w / 2, y - 92 * ui);
  // Numbers count up as they appear.
  const up = smooth((f.into - start) / (quick ? 0.7 : 1.3));
  g.fillStyle = CREAM;
  const big = seen
    ? `${Math.max(1, Math.round(seen * up))} of ${WORLD_TOTAL} countries`
    : `${stats.stops} stops`;
  g.fillText(fit(g, big, serif, 58 * ui, max), w / 2, y - 34 * ui);
  g.fillStyle = AMBER;
  const laps = stats.km / EARTH_AROUND;
  const rides = stops.filter((s, i) => i && !s.cut && distanceKm(stops[i - 1]!, s) > 1);
  const flights = rides.filter((s) => (s.by ?? "plane") === "plane").length;
  const long = show.trips ? longestLeg(stops) : null;
  if (long) {
    const label = `Longest: ${placeName(long.from)} → ${placeName(long.to)}, ${formatKm(distanceKm(long.from, long.to))}`;
    g.fillText(fit(g, label, sans, 14 * ui, max), w / 2, y + 24 * ui);
  }
  const line = [
    show.trips > 1 ? `${show.trips} trips` : `${stats.stops} stops`,
    show.trips ? `${flights} ${flights === 1 ? "flight" : "flights"}` : "",
    formatKm(stats.km * up),
    laps >= 0.05 ? `${laps.toFixed(1)}× around the Earth` : "",
  ];
  g.fillText(fit(g, line.filter(Boolean).join("  ·  "), sans, 18 * ui, max), w / 2, y);
  dropShadow(g, 0);
  if (ending) {
    const k = pop((f.into - start - (quick ? 0.5 : 1.1)) / 0.35);
    g.globalAlpha = clamp01((f.into - start - (quick ? 0.5 : 1.1)) / 0.15);
    g.save();
    g.translate(w / 2, base - 14 * ui);
    g.scale(k, k);
    const text = fit(g, ending, bold, 19 * ui, max - 40 * ui);
    const tw = g.measureText(text).width + 40 * ui;
    g.fillStyle = AMBER;
    g.beginPath();
    g.roundRect(-tw / 2, -20 * ui, tw, 40 * ui, 20 * ui);
    g.fill();
    g.fillStyle = "#1b1508";
    g.textBaseline = "middle";
    g.fillText(text, 0, ui);
    g.restore();
  }
  g.globalAlpha = 1;
}

/** Still picture for a thumbnail or Story. */
export function drawCover(g: Ctx, ui: number, stops: Stop[], show: Show) {
  const { width: w, height: h } = g.canvas;
  const tall = h > w * 1.2;
  const shade = g.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "rgba(4,10,22,.72)");
  shade.addColorStop(0.32, "rgba(4,10,22,.08)");
  shade.addColorStop(0.62, "rgba(4,10,22,0)");
  shade.addColorStop(1, "rgba(4,10,22,.7)");
  g.fillStyle = shade;
  g.fillRect(0, 0, w, h);
  const hook = show.studio.hook.trim() || suggestHook(stops);
  // Landscape puts the words beside the globe; upright puts them above it.
  const cx = tall ? w / 2 : w * 0.27;
  const max = tall ? w * 0.86 : w * 0.46;
  const { lines, px } = wrap(g, hook, bold, Math.min(w * 0.1, h * 0.14), max, 4);
  g.textAlign = "center";
  g.textBaseline = "top";
  dropShadow(g, 20 * ui);
  lines.forEach((line, i) => {
    g.font = bold(px);
    g.fillStyle = i === lines.length - 1 && lines.length > 1 ? AMBER : "#ffffff";
    g.fillText(line, cx, h * (tall ? 0.08 : 0.09) + i * px * 1.18);
  });
  dropShadow(g, 0);
  drawTicket(g, ui, stops, show, {
    torn: -1,
    into: 9,
    x: cx,
    y: h * 0.77,
    width: tall ? w * 0.88 : w * 0.48,
  });
}
