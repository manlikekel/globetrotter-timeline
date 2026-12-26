import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from "react";
import { drawCaptions, drawLabels, loadFonts } from "@/lib/globe/overlay";
import { encodeVideo, type VideoFormat } from "@/lib/globe/encode";
import { GlobeScene } from "@/lib/globe/scene";
import {
  buildTimeline,
  flightCamera,
  frameAt,
  overview,
  turnAt,
  type Camera,
  type Timeline,
} from "@/lib/globe/timeline";
import { countryCodeOf } from "@/lib/places";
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
};
type Props = {
  title: string;
  stops: Stop[];
  /** Place picked in the form but not added yet: the plane flies there as a preview. */
  draft?: (LatLng & { country: string }) | null;
  /** Loops the trip with no captions or controls, for the landing page. */
  demo?: boolean;
};

type Move = { from: Camera; to: Camera; route: [LatLng, LatLng] | null; start: number; ms: number };
type Film = { timeline: Timeline; time: number; last: number; done: () => void };

const same = (a: LatLng | null | undefined, b: LatLng | null | undefined) =>
  a === b || (!!a && !!b && a.lat === b.lat && a.lng === b.lng);
const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

class Engine {
  readonly scene: GlobeScene;
  private g: CanvasRenderingContext2D;
  private frameId = 0;
  private stops: Stop[] = [];
  private title = "";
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
    this.title = title;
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

  play() {
    this.stop();
    if (!this.stops.length || this.exporting) return Promise.resolve();
    this.move = null;
    return new Promise<void>((done) => {
      this.film = { timeline: buildTimeline(this.stops), time: 0, last: performance.now(), done };
      this.scene.controls.enabled = false;
    });
  }
  stop() {
    const film = this.film;
    if (!film) return;
    this.film = null;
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
    if (f.kind === "fly") scene.setPlane(stops[f.i - 1]!, stops[f.i]!, f.p);
    else scene.parkPlane(stops[f.i - 1] ?? null, stops[f.i]!, stops[f.i + 1] ?? null, turnAt(f));
    scene.reveal(f.i, f.p, f.kind === "outro" ? stops.length : f.i + 1);
    scene.setCamera(f.camera);
    scene.render();
    g.clearRect(0, 0, top.width, top.height);
    const wide = f.kind === "outro";
    // Up close only the two ends of the leg are named; the finale names everything.
    const named = wide ? stops : stops.slice(Math.max(0, f.i - 1), f.i + 1);
    const numbered = new Map(named.map((s) => [s, stops.indexOf(s) + 1]));
    if (f.kind !== "intro")
      drawLabels(
        g,
        scene.ui,
        named,
        (s) => scene.project(s),
        named.length - 1,
        1,
        (s) => numbered.get(s)!,
      );
    if (!this.demo) drawCaptions(g, scene.ui, this.title, stops, f, film);
  }

  async exportVideo(format: VideoFormat, onProgress: (done: number) => void, signal: AbortSignal) {
    if (this.exporting || !this.stops.length) throw new Error("Nothing to export yet.");
    this.stop();
    this.move = null;
    this.exporting = true;
    this.scene.controls.enabled = false;
    try {
      await Promise.all([this.scene.ready, loadFonts()]);
      signal.throwIfAborted();
      this.setSize(format.width, format.height, 2);
      const canvas = document.createElement("canvas");
      canvas.width = format.width;
      canvas.height = format.height;
      const out = canvas.getContext("2d", { alpha: false })!;
      const tl = buildTimeline(this.stops);
      return await encodeVideo({
        canvas,
        duration: tl.duration,
        onProgress,
        signal,
        draw: (time) => {
          if (this.scene.renderer.getContext().isContextLost())
            throw new Error("The graphics card reset itself. Reload the page and try again.");
          this.drawFilm(tl, time, true);
          out.drawImage(this.gl, 0, 0);
          out.drawImage(this.top, 0, 0);
        },
      });
    } finally {
      this.exporting = false;
      this.fitScreen();
      this.rest();
      this.pending?.();
      this.pending = null;
    }
  }

  private tick = (now: number) => {
    this.frameId = requestAnimationFrame(this.tick);
    if (this.exporting) return;
    const { scene, g, top, film, move } = this;
    if (film) {
      // Capped so coming back to a hidden tab resumes rather than skips.
      film.time += Math.min(100, now - film.last) / 1000;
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
    scene.render();
    g.clearRect(0, 0, top.width, top.height);
    drawLabels(g, scene.ui, this.stops, (s) => scene.project(s), this.stops.length - 1);
  };
}

const TripGlobe = forwardRef<TripGlobeHandle, Props>(
  ({ title, stops, draft = null, demo = false }, ref) => {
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
