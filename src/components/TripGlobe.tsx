import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { filmOf } from "@/lib/globe/film";
import { loadFlags } from "@/lib/globe/flags";
import { captionBase, drawLabels, loadFonts } from "@/lib/globe/overlay";
import { encodeVideo, type VideoFormat } from "@/lib/globe/encode";
import { GlobeScene } from "@/lib/globe/scene";
import { drawCover, drawShow, type Show } from "@/lib/globe/show";
import { renderSound, type Song } from "@/lib/globe/sound";
import {
  buildTimeline,
  flightCamera,
  frameAt,
  overview,
  turnAt,
  type Camera,
  type Timeline,
} from "@/lib/globe/timeline";
import type { LoadedMedia } from "@/lib/media";
import { countryCodeOf } from "@/lib/places";
import { DEFAULT_STUDIO, type Studio } from "@/lib/studio";
import { angleBetween, lerpGreatCircle, type LatLng, type Stop } from "@/lib/trip";

export type TripGlobeHandle = {
  /** Plays the trip; resolves when it ends or is stopped. */
  play: () => Promise<void>;
  stop: () => void;
  focus: (at: LatLng) => void;
  exportVideo: (
    format: VideoFormat,
    onProgress: (done: number) => void,
    signal: AbortSignal,
  ) => Promise<Blob>;
  /** A still picture for a thumbnail or Story. */
  exportCover: (format: VideoFormat) => Promise<Blob>;
};
type Props = {
  title: string;
  stops: Stop[];
  /** Place picked in the form but not added yet: the plane flies there as a preview. */
  draft?: (LatLng & { country: string }) | null;
  /** Loops the trip with no captions or controls, for the landing page. */
  demo?: boolean;
  studio?: Studio;
  media?: LoadedMedia[];
  song?: Song | null;
};
const NO_MEDIA: LoadedMedia[] = [];

type Move = { from: Camera; to: Camera; route: [LatLng, LatLng] | null; start: number; ms: number };
type Film = {
  timeline: Timeline;
  time: number;
  last: number;
  done: () => void;
  sound: { ctx: AudioContext; node: AudioBufferSourceNode; start: number } | null;
};

const same = (a: LatLng | null | undefined, b: LatLng | null | undefined) =>
  a === b || (!!a && !!b && a.lat === b.lat && a.lng === b.lng);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

class Engine {
  readonly scene: GlobeScene;
  private g: CanvasRenderingContext2D;
  private frameId = 0;
  private stops: Stop[] = [];
  private show: Show = { title: "", studio: DEFAULT_STUDIO, media: new Map() };
  private media: LoadedMedia[] = NO_MEDIA;
  private song: Song | null = null;
  private mood: Promise<void> = Promise.resolve();
  private flags: Promise<unknown> = Promise.resolve();
  /** Counts play and stop requests, so a slow start can tell it was cancelled. */
  private takes = 0;
  private draft: LatLng | null = null;
  private plane: LatLng | null = null;
  private move: Move | null = null;
  private film: Film | null = null;
  private exporting = false;
  private started = false;
  /** A trip change that arrived mid-export; the film must not change under the encoder. */
  private pending: (() => void) | null = null;
  private box = { w: 1, h: 1 };

  constructor(
    private gl: HTMLCanvasElement,
    private top: HTMLCanvasElement,
    private demo: boolean,
  ) {
    this.scene = new GlobeScene(gl);
    this.g = top.getContext("2d")!;
    this.scene.controls.autoRotate = !reducedMotion();
    this.scene.controls.enabled = !demo;
    void loadFonts();
    this.frameId = requestAnimationFrame(this.tick);
  }
  dispose() {
    cancelAnimationFrame(this.frameId);
    this.takes++;
    this.endSound(this.film);
    this.film?.done();
    this.scene.dispose();
  }

  resize(w: number, h: number) {
    if (!w || !h) return;
    this.box = { w, h };
    if (!this.exporting) this.fitScreen();
  }
  private fitScreen() {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    this.setSize(Math.round(this.box.w * dpr), Math.round(this.box.h * dpr), dpr);
  }
  private setSize(w: number, h: number, ui: number) {
    this.scene.resize(w, h, ui);
    this.top.width = w;
    this.top.height = h;
  }

  setTrip(title: string, stops: Stop[], draft: (LatLng & { country: string }) | null) {
    if (this.exporting) {
      this.pending = () => this.setTrip(title, stops, draft);
      return;
    }
    this.show.title = title;
    const before = this.stops;
    const moved = stops.length !== before.length || stops.some((s, i) => !same(s, before[i]));
    const grew = this.started && stops.length > before.length;
    this.stops = stops;
    const last = stops.at(-1) ?? null;
    if (moved) {
      this.stop();
      this.scene.setRoute(stops);
    }
    if (moved || !same(draft, this.draft)) this.scene.setDraft(last, draft);
    this.scene.setVisited(
      [...stops, ...(draft ? [draft] : [])]
        .map((s) => countryCodeOf(s.country) ?? "")
        .filter(Boolean),
    );
    this.flags = loadFlags([
      ...new Set(stops.map((s) => countryCodeOf(s.country) ?? "").filter(Boolean)),
    ]);
    const hadDraft = !!this.draft;
    this.draft = draft;
    if (this.film) return;
    this.scene.reveal(Infinity, 1, Infinity);

    const target = draft ?? last;
    if (!this.started) {
      this.started = true;
      this.place(last);
      if (stops.length && !this.demo) this.scene.setCamera(overview(stops));
    } else if (!target) this.place(null);
    else if (!same(target, this.plane)) {
      // New places are flown to. Deleting, reordering or clearing the form just glides back.
      if (this.plane && (draft || grew)) this.fly(this.plane, target);
      else {
        this.glide({ ...target, alt: 1.25, tilt: 0 });
        this.place(target);
      }
    } else if (moved && !grew && !hadDraft && stops.length > 1) this.glide(overview(stops));
  }
  setStyle(studio: Studio, media: LoadedMedia[], song: Song | null) {
    const byStop = new Map<string, LoadedMedia[]>();
    for (const m of media) byStop.set(m.stopId, [...(byStop.get(m.stopId) ?? []), m]);
    this.show = { title: this.show.title, studio, media: byStop };
    this.media = media;
    this.song = song;
    this.scene.setAircraft(studio);
    this.scene.setRider(studio.rider, studio);
    this.mood = this.scene.setMood(studio.mood);
    this.mood.catch(() => {});
  }
  private timeline() {
    // The landing page keeps the plain opening.
    return this.demo
      ? buildTimeline(this.stops)
      : filmOf(this.stops, this.show.studio, this.media, this.song);
  }
  private renderSound(tl: Timeline) {
    const { effects, musicStart } = this.show.studio;
    return this.demo
      ? Promise.resolve(null)
      : renderSound(tl, { effects, musicStart, song: this.song });
  }

  private place(at: LatLng | null) {
    this.plane = at && { lat: at.lat, lng: at.lng };
    // Facing the way it arrived from the stop before.
    const i = at ? this.stops.findIndex((s) => same(s, at)) : -1;
    if (at) this.scene.parkPlane(this.stops[i - 1] ?? null, at, null, 0);
    else this.scene.setPlane(null, null);
  }
  private fly(a: LatLng, b: LatLng) {
    const from = this.scene.getCamera();
    this.plane = { lat: b.lat, lng: b.lng };
    this.move = {
      from,
      to: { lat: b.lat, lng: b.lng, alt: 1.1, tilt: 0 },
      route: [a, this.plane],
      start: performance.now(),
      ms: reducedMotion() ? 1 : 1800 + angleBetween(a, b) * 900,
    };
  }
  private glide(to: Camera) {
    this.move = {
      from: this.scene.getCamera(),
      to,
      route: null,
      start: performance.now(),
      ms: reducedMotion() ? 1 : 1300,
    };
  }
  focus(at: LatLng) {
    if (!this.film && !this.exporting) this.glide({ lat: at.lat, lng: at.lng, alt: 0.95, tilt: 0 });
  }

  async play() {
    this.stop();
    if (!this.stops.length || this.exporting) return;
    this.move = null;
    const take = ++this.takes;
    const timeline = this.timeline();
    const { effects } = this.show.studio;
    // Browsers only allow sound that starts from a tap, so open the speaker before any waiting.
    const ctx =
      !this.demo && (effects || this.song) ? new AudioContext({ sampleRate: 48000 }) : null;
    void ctx?.resume();
    const buffer = await this.renderSound(timeline).catch((e) => {
      console.warn("Playing without sound", e);
      return null;
    });
    if (take !== this.takes) {
      void ctx?.close();
      return;
    }
    let sound: Film["sound"] = null;
    if (ctx && buffer) {
      const node = ctx.createBufferSource();
      node.buffer = buffer;
      node.connect(ctx.destination);
      const start = ctx.currentTime + 0.06;
      node.start(start);
      sound = { ctx, node, start };
    } else void ctx?.close();
    await new Promise<void>((done) => {
      this.film = { timeline, time: 0, last: performance.now(), done, sound };
      this.scene.controls.enabled = false;
    });
  }
  private endSound(film: Film | null) {
    if (!film?.sound) return;
    film.sound.node.stop();
    void film.sound.ctx.close();
  }
  stop() {
    this.takes++;
    const film = this.film;
    if (!film) return;
    this.film = null;
    this.endSound(film);
    this.rest();
    film.done();
  }
  /** Back to the interactive globe after a film. */
  private rest() {
    const { scene, stops } = this;
    scene.controls.enabled = !this.demo;
    scene.setDraft(stops.at(-1) ?? null, this.draft);
    scene.reveal(Infinity, 1, Infinity);
    this.place(this.draft ?? stops.at(-1) ?? null);
    scene.setCamera(overview(this.draft ? [...stops, this.draft] : stops));
  }

  /** Paints the film at one moment, on both canvases. */
  private drawFilm(tl: Timeline, time: number, film: boolean) {
    const { scene, g, top } = this;
    const f = frameAt(tl, time);
    const { stops } = tl;
    const moving = f.kind === "fly" || f.kind === "hook";
    if (moving) scene.setPlane(stops[f.i - 1]!, stops[f.i]!, f.p);
    else scene.parkPlane(stops[f.i - 1] ?? null, stops[f.i]!, stops[f.i + 1] ?? null, turnAt(f));
    // The cold open keeps the rest of the route a secret.
    if (f.kind === "hook") scene.reveal(f.i, f.p, 0, f.i - 1);
    else scene.reveal(f.i, f.p, f.kind === "outro" ? stops.length : f.i + 1);
    scene.act = { time, waving: f.kind !== "fly" };
    // With a rider aboard, the cold open is all about the face.
    if (f.kind === "hook" && this.show.studio.rider.on) {
      const tall = top.height > top.width * 1.2;
      scene.heroCamera(f.into / (f.into + f.left), tall ? 0.85 : 0.62);
    } else scene.setCamera(f.camera);
    scene.render();
    g.clearRect(0, 0, top.width, top.height);
    const wide = f.kind === "outro";
    // Up close only the two ends of the leg are named; the finale names everything.
    const named = wide ? stops : stops.slice(Math.max(0, f.i - 1), f.i + 1);
    const numbered = new Map(named.map((s) => [s, stops.indexOf(s) + 1]));
    if (f.kind !== "intro" && f.kind !== "hook")
      drawLabels(
        g,
        scene.ui,
        named,
        (s) => scene.project(s),
        named.length - 1,
        1,
        (s) => numbered.get(s)!,
        this.demo ? Infinity : captionBase(g, scene.ui, film) - (wide ? 130 : 70) * scene.ui,
        this.lift(),
      );
    if (!this.demo) drawShow(g, scene.ui, tl, f, this.show, film);
  }

  /** Takes over the canvases at an exact size, and always gives them back. */
  private async offscreen<T>(
    { width, height }: VideoFormat,
    work: (canvas: HTMLCanvasElement, paint: () => void) => Promise<T>,
  ) {
    if (this.exporting || !this.stops.length) throw new Error("Nothing to export yet.");
    this.stop();
    this.move = null;
    this.exporting = true;
    this.scene.controls.enabled = false;
    try {
      await Promise.all([this.scene.ready, this.mood, this.flags, loadFonts()]);
      this.setSize(width, height, 2);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const out = canvas.getContext("2d", { alpha: false })!;
      return await work(canvas, () => {
        if (this.scene.renderer.getContext().isContextLost())
          throw new Error("The graphics card reset itself. Reload the page and try again.");
        out.drawImage(this.gl, 0, 0);
        out.drawImage(this.top, 0, 0);
      });
    } finally {
      this.exporting = false;
      this.scene.slide(0);
      this.fitScreen();
      this.rest();
      this.pending?.();
      this.pending = null;
    }
  }

  exportVideo(format: VideoFormat, onProgress: (done: number) => void, signal: AbortSignal) {
    return this.offscreen(format, async (canvas, paint) => {
      const tl = this.timeline();
      const sound = await this.renderSound(tl);
      signal.throwIfAborted();
      return encodeVideo({
        canvas,
        duration: tl.duration,
        sound,
        onProgress,
        signal,
        draw: (time) => {
          this.drawFilm(tl, time, true);
          paint();
        },
      });
    });
  }

  exportCover(format: VideoFormat) {
    return this.offscreen(format, async (canvas, paint) => {
      const { scene, g, top, stops } = this;
      scene.setDraft(null, null);
      scene.reveal(Infinity, 1, Infinity);
      this.place(stops.at(-1)!);
      scene.setCamera({ ...overview(stops), tilt: 0 });
      const wide = format.width > format.height;
      const { rider } = this.show.studio;
      if (rider.on && stops.length > 1) {
        const legs = stops.slice(1).map((s, i) => angleBetween(stops[i]!, s));
        const long = legs.indexOf(Math.max(...legs));
        scene.setPlane(stops[long]!, stops[long + 1]!, 0.5);
        scene.reveal(long + 1, 0.5, 0, long);
        scene.act = { time: 0.17, waving: true };
        scene.heroCamera(0.3, wide ? 0.75 : 0.9);
      }
      scene.slide(wide ? 0.23 : 0);
      scene.render();
      g.clearRect(0, 0, top.width, top.height);
      if (!rider.on) drawLabels(g, scene.ui, stops, (s) => scene.project(s), stops.length - 1);
      drawCover(g, scene.ui, stops, this.show);
      paint();
      return new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("The picture couldn't be created."))),
          "image/jpeg",
          0.93,
        ),
      );
    });
  }

  private tick = (now: number) => {
    this.frameId = requestAnimationFrame(this.tick);
    if (this.exporting) return;
    const { scene, g, top, film, move } = this;
    if (film) {
      const { sound } = film;
      if (sound?.ctx.state === "running")
        // Follow the soundtrack, so landings stay on the beat even if frames drop.
        film.time = Math.max(0, sound.ctx.currentTime - sound.start);
      // Capped so coming back to a hidden tab resumes rather than skips.
      else film.time += Math.min(100, now - film.last) / 1000;
      film.last = now;
      this.drawFilm(film.timeline, film.time, false);
      if (film.time >= film.timeline.duration) {
        if (this.demo) film.time = 0;
        else this.stop();
      }
      return;
    }
    if (move) {
      const raw = Math.min(1, Math.max(0, now - move.start) / move.ms);
      const e = raw < 0.5 ? 2 * raw * raw : 1 - (-2 * raw + 2) ** 2 / 2;
      if (move.route) {
        const [a, b] = move.route;
        scene.setPlane(a, b, e);
        // Swing over from wherever the traveller was looking, then track the plane.
        const track = flightCamera(a, b, e);
        const join = Math.min(1, raw * 2.5);
        const alt = track.alt + 0.15;
        scene.setCamera({
          ...lerpGreatCircle(move.from, track, join),
          tilt: 0,
          alt: move.from.alt + (alt - move.from.alt) * join,
        });
      } else
        scene.setCamera({
          ...lerpGreatCircle(move.from, move.to, e),
          tilt: 0,
          alt: move.from.alt + (move.to.alt - move.from.alt) * e,
        });
      scene.controls.enabled = false;
      if (raw >= 1) {
        this.move = null;
        scene.controls.enabled = !this.demo;
        if (move.route) scene.setPlane(...move.route, 1);
      }
    } else scene.controls.update();
    scene.act = { time: now / 1000, waving: !move };
    scene.render();
    g.clearRect(0, 0, top.width, top.height);
    const { stops } = this;
    drawLabels(
      g,
      scene.ui,
      stops,
      (s) => scene.project(s),
      stops.length - 1,
      1,
      undefined,
      Infinity,
      this.lift(),
    );
  };
  /** Name tags float higher when there is a head to clear. */
  private lift() {
    return this.show.studio.rider.on ? 104 : 74;
  }
}

const TripGlobe = forwardRef<TripGlobeHandle, Props>(
  (
    {
      title,
      stops,
      draft = null,
      demo = false,
      studio = DEFAULT_STUDIO,
      media = NO_MEDIA,
      song = null,
    },
    ref,
  ) => {
    const box = useRef<HTMLDivElement>(null);
    const gl = useRef<HTMLCanvasElement>(null);
    const top = useRef<HTMLCanvasElement>(null);
    const engine = useRef<Engine | null>(null);
    const [state, setState] = useState<"loading" | "ready" | "no-map" | "no-webgl">("loading");

    useEffect(() => {
      let e: Engine;
      try {
        e = new Engine(gl.current!, top.current!, demo);
      } catch (err) {
        console.error(err);
        setState("no-webgl");
        return;
      }
      engine.current = e;
      let live = true;
      e.scene.ready.then(
        () => live && setState("ready"),
        () => live && setState("no-map"),
      );
      const el = box.current!;
      const ro = new ResizeObserver(() => e.resize(el.clientWidth, el.clientHeight));
      ro.observe(el);
      e.resize(el.clientWidth, el.clientHeight);
      return () => {
        live = false;
        ro.disconnect();
        e.dispose();
        engine.current = null;
      };
    }, [demo]);

    useEffect(() => {
      engine.current?.setStyle(studio, media, song);
    }, [studio, media, song]);
    useEffect(() => {
      engine.current?.setTrip(title, stops, draft);
    }, [title, stops, draft]);
    useEffect(() => {
      if (demo) void engine.current?.play();
    }, [demo]);

    useImperativeHandle(
      ref,
      () => ({
        play: () => engine.current?.play() ?? Promise.resolve(),
        stop: () => engine.current?.stop(),
        focus: (at) => engine.current?.focus(at),
        exportVideo: (...args) =>
          engine.current?.exportVideo(...args) ??
          Promise.reject(new Error("The globe isn't available in this browser.")),
        exportCover: (format) =>
          engine.current?.exportCover(format) ??
          Promise.reject(new Error("The globe isn't available in this browser.")),
      }),
      [],
    );

    const message = {
      loading: demo ? "" : "Loading HD map…",
      ready: "",
      "no-map": "The map image didn't load. Check your connection and refresh.",
      "no-webgl":
        "This browser can't show 3D graphics. Turn on hardware acceleration or try another browser.",
    }[state];
    return (
      <div ref={box} className="absolute inset-0">
        <canvas
          ref={gl}
          className={`absolute inset-0 h-full w-full object-contain ${demo ? "" : "cursor-grab active:cursor-grabbing"}`}
          aria-label={`3D globe showing ${stops.length} ${stops.length === 1 ? "stop" : "stops"}`}
          role="img"
        />
        <canvas
          ref={top}
          className="pointer-events-none absolute inset-0 h-full w-full object-contain"
          aria-hidden="true"
        />
        {message && (
          <p
            role="status"
            className="glass absolute left-4 top-4 max-w-xs rounded-xl px-3 py-1.5 text-xs text-muted-foreground"
          >
            {message}
          </p>
        )}
      </div>
    );
  },
);
TripGlobe.displayName = "TripGlobe";
export default TripGlobe;
