import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { Line2 } from "three/addons/lines/Line2.js";
import { LineGeometry } from "three/addons/lines/LineGeometry.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { angleBetween, lerpGreatCircle, type LatLng, type Stop, type Transport } from "@/lib/trip";
import { DEFAULT_STUDIO, type Mood, type Rider } from "@/lib/studio";
import { createPlane, type Paint } from "./plane";
import { RiderModel, type Hat } from "./rider";
import { seatOn, vehicleGeometry } from "./vehicles";
import {
  airFragment,
  airVertex,
  borderFragment,
  borderVertex,
  globeFragment,
  globeVertex,
} from "./shaders";
import type { Camera, Mood as Feeling } from "./timeline";
import { unwrap } from "./rings";

const R = 100;
/** Colours that go with each map mood. */
const LOOKS: Record<
  Mood,
  {
    id: number;
    sky: string;
    air: [number, number, number];
    border: string;
    borderOpacity: number;
    route: string;
    glow: string;
    stars: boolean;
  }
> = {
  day: {
    id: 0,
    sky: "#050b18",
    air: [0.3, 0.58, 1],
    border: "#ffffff",
    borderOpacity: 0.42,
    route: "#ffb84d",
    glow: "#ff9a3d",
    stars: true,
  },
  night: {
    id: 1,
    sky: "#02040c",
    air: [0.1, 0.26, 0.7],
    border: "#9db8ff",
    borderOpacity: 0.26,
    route: "#7fe3ff",
    glow: "#2aa8ff",
    stars: true,
  },
  vintage: {
    id: 2,
    sky: "#1d120a",
    air: [0.5, 0.3, 0.12],
    border: "#3a2210",
    borderOpacity: 0.7,
    route: "#b3261a",
    glow: "#7a1710",
    stars: false,
  },
  neon: {
    id: 3,
    sky: "#07020f",
    air: [0.85, 0.08, 0.75],
    border: "#22e6ff",
    borderOpacity: 0.75,
    route: "#fff04a",
    glow: "#ffb800",
    stars: true,
  },
};
const UP = new THREE.Vector3(0, 1, 0);

export function toWorld({ lat, lng }: LatLng, radius = R, out = new THREE.Vector3()) {
  const theta = THREE.MathUtils.degToRad(90 - lat);
  const phi = THREE.MathUtils.degToRad(lng + 180);
  return out.set(
    -radius * Math.sin(theta) * Math.cos(phi),
    radius * Math.cos(theta),
    radius * Math.sin(theta) * Math.sin(phi),
  );
}

/** Flight height above the ground at fraction t of a leg spanning `angle` radians. */
const cruise = (angle: number, t: number, by: Transport) =>
  // Everything but the plane stays on the ground, just clear of the hills.
  by !== "plane" ? 1.6 : 1.6 + Math.sin(Math.PI * t) ** 0.85 * Math.min(34, 1.2 + angle * 13);
const alongLeg = (
  a: LatLng,
  b: LatLng,
  angle: number,
  t: number,
  by: Transport,
  out?: THREE.Vector3,
) => toWorld(lerpGreatCircle(a, b, t), R + cruise(angle, t, by), out);

type Borders = {
  scale: [number, number];
  translate: [number, number];
  arcs: [number, number][][];
  countries: Record<string, number[][][]>;
};
type Leg = { a: LatLng; b: LatLng; angle: number; line: Line2; glow: Line2; steps: number };
export type LegStyle = "route" | "draft";

export class GlobeScene {
  readonly renderer: THREE.WebGLRenderer;
  readonly camera = new THREE.PerspectiveCamera(40, 1, 1, 4000);
  readonly controls: OrbitControls;
  /** Resolves once the sharpest map this device can hold is on screen. */
  readonly ready: Promise<void>;
  private scene = new THREE.Scene();
  private light = new THREE.DirectionalLight("#ffffff", 3.4);
  private globe: THREE.ShaderMaterial;
  private plane = createPlane(DEFAULT_STUDIO);
  private paint = "";
  private rider: RiderModel | null = null;
  private saddle = new THREE.Group();
  private riderLook = "";
  /** Seconds, and how the rider feels: set before each render. */
  act: { time: number; mood: Feeling } = { time: 0, mood: "smile" };
  private by: Transport = "plane";
  private look3d: Paint = DEFAULT_STUDIO;
  private shapes = new Map<Transport, THREE.BufferGeometry>();
  /** How big the plane is on screen: 0 for its usual size, or a share of the picture. */
  private closeUp = 0;
  private look = LOOKS.day;
  private air: THREE.ShaderMaterial;
  private sky = stars();
  private borderLines: THREE.LineSegments | null = null;
  private night: Promise<void> | null = null;
  private shadow: THREE.Mesh;
  private dots: THREE.Group[] = [];
  private legs: Leg[] = [];
  private draft: Leg | null = null;
  private visitedLines: THREE.LineSegments | null = null;
  private visitedCodes = "";
  private borders: Borders | null = null;
  private lonLat: [number, number][][] = [];
  /** Device pixels per CSS pixel, so strokes keep their weight at any output size. */
  ui = 1;
  private disposed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true,
      powerPreference: "high-performance",
    });
    this.renderer.setClearColor("#050b18");

    const blank = new THREE.DataTexture(new Uint8Array([10, 34, 72, 255]), 1, 1);
    blank.colorSpace = THREE.SRGBColorSpace;
    blank.needsUpdate = true;
    const none = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
    none.needsUpdate = true;
    this.globe = new THREE.ShaderMaterial({
      vertexShader: globeVertex,
      fragmentShader: globeFragment,
      uniforms: {
        map: { value: blank },
        surface: { value: none },
        visited: { value: none },
        night: { value: none },
        mood: { value: 0 },
        light: { value: new THREE.Vector3(0, 0, 1) },
      },
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(R, 512, 256), this.globe));
    this.air = new THREE.ShaderMaterial({
      vertexShader: airVertex,
      fragmentShader: airFragment,
      uniforms: { tint: { value: new THREE.Vector3(...LOOKS.day.air) } },
      side: THREE.BackSide,
      blending: THREE.AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.scene.add(new THREE.Mesh(new THREE.SphereGeometry(R * 1.26, 96, 64), this.air));
    this.scene.add(this.sky);
    this.scene.add(
      new THREE.HemisphereLight("#dcebff", "#6b7f99", 1.5),
      this.light,
      this.light.target,
    );

    this.shadow = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshBasicMaterial({
        map: softDot(),
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.shadow.renderOrder = 2;
    this.plane.renderOrder = 5;
    this.plane.visible = this.shadow.visible = false;
    this.plane.add(this.saddle);
    this.shapes.set("plane", this.plane.geometry);
    this.scene.add(this.shadow, this.plane);

    this.controls = new OrbitControls(this.camera, canvas);
    Object.assign(this.controls, {
      enablePan: false,
      enableDamping: true,
      dampingFactor: 0.08,
      rotateSpeed: 0.45,
      minDistance: 122,
      maxDistance: 480,
      autoRotateSpeed: 0.35,
    });
    this.setCamera({ lat: 15, lng: 10, alt: 2.3, tilt: 0 });
    this.ready = this.load();
    // Callers that care await `ready`; everyone else still gets a usable globe.
    this.ready.catch(() => {});
  }

  /** Repaints or swaps the aircraft (and the other vehicles, which share its colours). */
  setAircraft(paint: Paint) {
    const key = `${paint.plane} ${paint.body} ${paint.accent}`;
    if (key === this.paint) return;
    this.paint = key;
    this.look3d = paint;
    this.shapes.forEach((g) => g.dispose());
    this.shapes.clear();
    this.ride(this.by, true);
  }
  /** Swaps to the vehicle used on this leg. */
  private ride(by: Transport, force = false) {
    if (by === this.by && !force) return;
    this.by = by;
    let shape = this.shapes.get(by);
    if (!shape) this.shapes.set(by, (shape = vehicleGeometry(by, this.look3d)));
    this.plane.geometry = shape;
    this.seat();
  }
  private seat() {
    if (!this.rider) return;
    const { y, z, scale } = seatOn(this.by, this.look3d);
    this.saddle.position.set(0, y, z);
    this.saddle.scale.setScalar(scale);
  }
  wearHat(hat: Hat | null) {
    this.rider?.wear(hat);
  }
  /** Where words beside the rider's head go, in device pixels. */
  headSpot() {
    if (!this.rider || !this.plane.visible) return null;
    const v = this.rider.crown().project(this.camera);
    const { width, height } = this.renderer.domElement;
    return { x: ((v.x + 1) / 2) * width, y: ((1 - v.y) / 2) * height };
  }

  setRider(look: Rider) {
    const key = JSON.stringify(look);
    if (key !== this.riderLook) {
      this.riderLook = key;
      if (this.rider) {
        this.saddle.remove(this.rider.group);
        this.rider.dispose();
      }
      this.rider = look.on ? new RiderModel(look) : null;
      if (this.rider) this.saddle.add(this.rider.group);
    }
    this.seat();
  }

  /** Films the plane from just ahead of its nose, with the world behind. `at` runs 0 to 1. */
  heroCamera(at: number, share: number) {
    const pos = this.plane.position;
    const q = this.plane.quaternion;
    const axis = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(q);
    this.closeUp = share;
    this.camera.position
      .copy(pos)
      .addScaledVector(axis(0, 0, 1), 19)
      .addScaledVector(axis(0, 1, 0), 17)
      .addScaledVector(axis(1, 0, 0), 13 - at * 9);
    this.camera.up.copy(axis(0, 1, 0));
    this.camera.lookAt(pos.clone().addScaledVector(axis(0, 1, 0), 0.6));
    this.camera.up.copy(UP);
    this.camera.updateMatrixWorld();
  }

  /** Changes the look of the whole globe; resolves once any extra map has arrived. */
  async setMood(mood: Mood) {
    const look = LOOKS[mood];
    if (look !== this.look) {
      this.look = look;
      this.globe.uniforms["mood"]!.value = look.id;
      this.air.uniforms["tint"]!.value.set(...look.air);
      this.renderer.setClearColor(look.sky);
      this.sky.visible = look.stars;
      const tint = (lines: THREE.LineSegments | null, colour: string, opacity: number) => {
        if (!lines) return;
        const u = (lines.material as THREE.ShaderMaterial).uniforms;
        u["colour"]!.value.set(colour);
        u["opacity"]!.value = opacity;
      };
      tint(this.borderLines, look.border, look.borderOpacity);
      tint(this.visitedLines, look.route, 0.95);
      for (const leg of [...this.legs, ...(this.draft ? [this.draft] : [])]) {
        leg.line.material.color.set(look.route);
        leg.glow.material.color.set(look.glow);
      }
    }
    if (mood !== "night") return;
    this.night ??= new THREE.TextureLoader().loadAsync("/globe/night-4k.webp").then((t) => {
      if (this.disposed) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = 8;
      this.globe.uniforms["night"]!.value = t;
    });
    this.night.catch(() => (this.night = null));
    await this.night;
  }

  private async load() {
    const texture = async (url: string, colour: boolean) => {
      const t = await new THREE.TextureLoader().loadAsync(url);
      if (this.disposed) {
        t.dispose();
        return t;
      }
      t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.wrapS = THREE.RepeatWrapping;
      t.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
      return t;
    };
    const show = (name: "map" | "surface", t: THREE.Texture) => {
      if (this.disposed) return;
      const old = this.globe.uniforms[name]!.value as THREE.Texture;
      this.renderer.initTexture(t);
      this.globe.uniforms[name]!.value = t;
      if (name === "map") old.dispose();
    };
    const borders = fetch("/globe/borders.json")
      .then((r) => (r.ok ? (r.json() as Promise<Borders>) : Promise.reject(new Error("borders"))))
      .then((b) => this.addBorders(b))
      .catch((e) => console.warn("Country borders unavailable", e));
    const surface = texture("/globe/surface-2k.webp", false)
      .then((t) => show("surface", t))
      .catch((e) => console.warn("Terrain unavailable", e));
    // The 4K map appears first; desktops then swap in the 8K one.
    show("map", await texture("/globe/earth-4k.webp", true));
    const small =
      window.matchMedia("(pointer: coarse)").matches && Math.min(screen.width, screen.height) < 820;
    if (!small && this.renderer.capabilities.maxTextureSize >= 8192 && !this.disposed)
      await texture("/globe/earth-8k.webp", true)
        .then((t) => show("map", t))
        .catch(() => {});
    await Promise.all([borders, surface]);
  }

  private addBorders(b: Borders) {
    if (this.disposed) return;
    this.borders = b;
    this.lonLat = b.arcs.map((arc) => {
      let x = 0;
      let y = 0;
      return arc.map(([dx, dy]) => {
        x += dx;
        y += dy;
        return [x * b.scale[0] + b.translate[0], y * b.scale[1] + b.translate[1]];
      });
    });
    this.borderLines = this.arcLines(this.lonLat.keys(), this.look.border, this.look.borderOpacity);
    this.borderLines.renderOrder = 1;
    this.scene.add(this.borderLines);
    const codes = this.visitedCodes;
    this.visitedCodes = "";
    this.setVisited(codes ? codes.split(",") : []);
  }

  private arcLines(ids: Iterable<number>, colour: string, opacity: number) {
    const pos: number[] = [];
    const v = new THREE.Vector3();
    for (const id of ids) {
      const arc = this.lonLat[id]!;
      for (let i = 1; i < arc.length; i++) {
        const [a, b] = [arc[i - 1]!, arc[i]!];
        // Skip the artificial seams Natural Earth draws along the date line and the pole.
        if ((Math.abs(a[0]) > 179.99 && Math.abs(b[0]) > 179.99) || (a[1] < -89 && b[1] < -89))
          continue;
        for (const [lng, lat] of [a, b]) pos.push(...toWorld({ lat, lng }, R * 1.002, v).toArray());
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    const lines = new THREE.LineSegments(
      g,
      new THREE.ShaderMaterial({
        vertexShader: borderVertex,
        fragmentShader: borderFragment,
        uniforms: { colour: { value: new THREE.Color(colour) }, opacity: { value: opacity } },
        transparent: true,
        depthTest: false,
        depthWrite: false,
      }),
    );
    lines.frustumCulled = false;
    return lines;
  }

  /** Tints and outlines the given countries (ISO alpha-2 codes). */
  setVisited(codes: string[]) {
    const key = [...new Set(codes)].sort().join(",");
    if (key === this.visitedCodes) return;
    this.visitedCodes = key;
    if (!this.borders) return;
    if (this.visitedLines) {
      this.scene.remove(this.visitedLines);
      release(this.visitedLines);
      this.visitedLines = null;
    }

    const c = document.createElement("canvas");
    c.width = 4096;
    c.height = 2048;
    const g = c.getContext("2d")!;
    g.fillStyle = "#000";
    g.fillRect(0, 0, c.width, c.height);
    g.fillStyle = "#fff";
    const ids = new Set<number>();
    for (const code of key.split(","))
      for (const polygon of this.borders.countries[code] ?? []) {
        // Rings that cross the date line (Russia, Fiji) are unwrapped, then drawn once per side.
        const rings = polygon.map((ring) => {
          for (const ref of ring) ids.add(ref < 0 ? ~ref : ref);
          return unwrap(
            ring.flatMap((ref) =>
              ref < 0 ? [...this.lonLat[~ref]!].reverse() : this.lonLat[ref]!,
            ),
          );
        });
        g.beginPath();
        for (const shift of [-360, 0, 360])
          for (const ring of rings) {
            ring.forEach(([lng, lat], i) => {
              const x = ((lng + shift + 180) / 360) * c.width;
              const y = ((90 - lat) / 180) * c.height;
              if (i) g.lineTo(x, y);
              else g.moveTo(x, y);
            });
            g.closePath();
          }
        g.fill("evenodd");
      }
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    (this.globe.uniforms["visited"]!.value as THREE.Texture).dispose();
    this.globe.uniforms["visited"]!.value = t;
    this.visitedLines = this.arcLines(ids, this.look.route, 0.95);
    this.visitedLines.renderOrder = 2;
    this.scene.add(this.visitedLines);
  }

  private makeLeg(a: LatLng, b: LatLng, style: LegStyle, by: Transport): Leg {
    const angle = angleBetween(a, b);
    const steps = Math.round(48 + angle * 60);
    const pts: number[] = [];
    for (let i = 0; i <= steps; i++) pts.push(...alongLeg(a, b, angle, i / steps, by).toArray());
    const geometry = new LineGeometry();
    geometry.setPositions(pts);
    const make = (width: number, opacity: number, colour: string) => {
      const m = new LineMaterial({
        color: colour,
        linewidth: width,
        transparent: true,
        opacity,
        depthWrite: false,
      });
      m.userData["width"] = width;
      if (style === "draft") Object.assign(m, { dashed: true, dashSize: 1.6, gapSize: 1.2 });
      const line = new Line2(geometry, m);
      if (style === "draft") line.computeLineDistances();
      line.renderOrder = 3;
      line.frustumCulled = false;
      this.scene.add(line);
      return line;
    };
    return {
      a,
      b,
      angle,
      steps,
      glow: make(9, style === "draft" ? 0 : 0.2, this.look.glow),
      line: make(2.6, style === "draft" ? 0.85 : 1, this.look.route),
    };
  }
  private dropLeg(leg: Leg) {
    this.scene.remove(leg.line, leg.glow);
    leg.line.geometry.dispose();
    leg.line.material.dispose();
    leg.glow.material.dispose();
  }

  setRoute(stops: Stop[]) {
    this.legs.forEach((l) => this.dropLeg(l));
    this.legs = stops.slice(1).map((s, i) =>
      // Separate trips in a recap get an empty leg between them.
      this.makeLeg(s.cut ? s : stops[i]!, s, "route", s.by ?? "plane"),
    );
    this.dots.forEach((d) => {
      this.scene.remove(d);
      d.children.forEach((c) => release(c as THREE.Mesh));
    });
    this.dots = stops.map((s) => this.makeDot(s));
  }
  setDraft(from: LatLng | null, to: LatLng | null, by: Transport = "plane") {
    if (this.draft) this.dropLeg(this.draft);
    this.draft =
      from && to && angleBetween(from, to) > 1e-6 ? this.makeLeg(from, to, "draft", by) : null;
  }

  private makeDot(at: LatLng) {
    const group = new THREE.Group();
    const disc = (inner: number, outer: number, colour: string, opacity = 1) => {
      const m = new THREE.Mesh(
        new THREE.RingGeometry(inner, outer, 48),
        new THREE.MeshBasicMaterial({
          color: colour,
          opacity,
          transparent: true,
          depthTest: false,
          depthWrite: false,
        }),
      );
      m.renderOrder = 4;
      group.add(m);
    };
    disc(0, 1.9, "#ff9a3d", 0.3);
    disc(0, 1, "#ffffff");
    disc(0, 0.68, "#f08a24");
    toWorld(at, R * 1.004, group.position);
    group.lookAt(group.position.clone().multiplyScalar(2));
    this.scene.add(group);
    return group;
  }

  /** Shows the first `legs` legs, the last of them only up to fraction `p`, and `dots` stops.
   * Legs before `from` stay hidden. */
  reveal(legs: number, p: number, dots: number, from = 0) {
    this.legs.forEach((leg, i) => {
      const part = i < from ? 0 : i < legs - 1 ? 1 : i === legs - 1 ? p : 0;
      leg.line.visible = leg.glow.visible = part > 0;
      leg.line.geometry.instanceCount = Math.max(1, Math.round(part * leg.steps));
    });
    if (this.draft) this.draft.line.visible = this.draft.glow.visible = legs === Infinity;
    this.dots.forEach((d, i) => (d.userData["on"] = i < dots));
  }

  /** Puts the plane a fraction `p` along the way from a to b, nose forward. */
  setPlane(a: LatLng | null, b: LatLng | null, p = 1, by: Transport = "plane") {
    this.ride(by);
    this.plane.visible = this.shadow.visible = !!a;
    if (!a) return;
    const to = b ?? a;
    const angle = angleBetween(a, to);
    const pos = this.plane.position;
    const up = new THREE.Vector3();
    const ahead = new THREE.Vector3();
    if (angle > 1e-6) {
      alongLeg(a, to, angle, p, by, pos);
      const e = 0.01;
      alongLeg(a, to, angle, Math.min(1, p + e), by, ahead).sub(
        alongLeg(a, to, angle, Math.max(0, p - e), by),
      );
      up.copy(pos).normalize();
      // Follow the climb and descent gently instead of pointing at the sky.
      ahead.normalize().addScaledVector(up, -ahead.dot(up) * 0.55);
    } else {
      toWorld(a, R + 1.6, ahead);
      // Two stops in the same place: stay parked, facing the same way.
      const parked = pos.distanceTo(ahead) < 0.5;
      pos.copy(ahead);
      this.placeShadow();
      if (parked) return;
      up.copy(pos).normalize();
      ahead.copy(UP).cross(up).normalize();
    }
    ahead.normalize();
    const right = new THREE.Vector3().crossVectors(up, ahead).normalize();
    up.crossVectors(ahead, right);
    this.plane.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right, up, ahead));
    this.placeShadow();
  }
  private placeShadow() {
    const pos = this.plane.position;
    this.shadow.position.copy(pos).setLength(R * 1.006);
    this.shadow.lookAt(this.shadow.position.clone().multiplyScalar(2));
    this.shadow.userData["height"] = pos.length() - R;
  }

  /** Parks at `at`, turning from the arrival heading (and vehicle) to the departure one. */
  parkPlane(before: LatLng | null, at: Stop, next: Stop | null, turn: number) {
    const inbound = before && !at.cut && angleBetween(before, at) > 1e-6;
    const outbound = next && !next.cut && angleBetween(at, next) > 1e-6;
    if (inbound) this.setPlane(before, at, 1, at.by);
    else if (outbound) this.setPlane(at, next, 0, next.by);
    else this.setPlane(at, null, 1, at.by);
    if (!inbound || !outbound || turn <= 0) return;
    const arriving = this.plane.quaternion.clone();
    this.setPlane(at, next, 0, turn < 0.5 ? at.by : next.by);
    this.plane.quaternion.slerpQuaternions(arriving, this.plane.quaternion.clone(), turn);
  }

  setCamera(c: Camera) {
    this.closeUp = 0;
    // Narrow screens see less sideways, so stand further back.
    const back = c.alt * Math.min(1.75, Math.max(1, 1.15 / this.camera.aspect) ** 0.75);
    const lat = THREE.MathUtils.clamp(c.lat, -78, 78);
    const ground = toWorld({ lat, lng: c.lng });
    const up = ground.clone().normalize();
    const north = UP.clone().addScaledVector(up, -up.y).normalize();
    const tilt = THREE.MathUtils.degToRad(c.tilt);
    this.camera.position
      .copy(ground)
      .addScaledVector(up, Math.cos(tilt) * back * R)
      .addScaledVector(north, -Math.sin(tilt) * back * R);
    this.camera.up.copy(north);
    this.camera.lookAt(ground);
    this.camera.up.copy(UP);
    this.camera.updateMatrixWorld();
  }
  /** Where the camera is now, in the same terms setCamera takes. */
  getCamera(): Camera {
    const p = this.camera.position;
    const d = p.length();
    const back = Math.min(1.75, Math.max(1, 1.15 / this.camera.aspect) ** 0.75);
    return {
      lat: 90 - THREE.MathUtils.radToDeg(Math.acos(p.y / d)),
      lng: THREE.MathUtils.radToDeg(Math.atan2(p.z, -p.x)) - 180,
      alt: (d / R - 1) / back,
      tilt: 0,
    };
  }

  /** Screen position in device pixels, or null when the place is over the horizon. */
  project(at: LatLng): { x: number; y: number } | null {
    const v = toWorld(at, R * 1.004);
    const facing = v.clone().normalize().dot(this.camera.position.clone().sub(v).normalize());
    if (facing < 0.08) return null;
    v.project(this.camera);
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return { x: ((v.x + 1) / 2) * size.x, y: ((1 - v.y) / 2) * size.y };
  }

  /** Slides the globe sideways by a fraction of the picture, to leave room for text. */
  slide(part: number) {
    const { width, height } = this.renderer.domElement;
    if (part) this.camera.setViewOffset(width, height, -part * width, 0, width, height);
    else this.camera.clearViewOffset();
  }

  resize(width: number, height: number, ui: number) {
    this.ui = ui;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  render() {
    const cam = this.camera;
    cam.updateMatrixWorld();
    const dir = new THREE.Vector3(-0.55, 0.6, 1).applyQuaternion(cam.quaternion).normalize();
    this.globe.uniforms["light"]!.value.copy(dir);
    this.light.position.copy(dir).multiplyScalar(300);

    const height = this.renderer.domElement.height;
    /** World units covered by one CSS pixel at a given point. */
    const unit = (p: THREE.Vector3) =>
      ((2 * cam.position.distanceTo(p) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) /
        height) *
      this.ui;
    for (const leg of [...this.legs, ...(this.draft ? [this.draft] : [])])
      for (const l of [leg.line, leg.glow])
        l.material.linewidth = l.material.userData["width"] * this.ui;
    for (const d of this.dots) {
      const facing = d.position
        .clone()
        .normalize()
        .dot(cam.position.clone().sub(d.position).normalize());
      d.visible = !!d.userData["on"] && facing > 0.04;
      d.scale.setScalar(unit(d.position) * 6);
    }
    if (this.plane.visible) {
      // Ground trips are short, so their vehicles are drawn smaller than the gap they cross.
      const usual = (this.rider ? 104 : 62) * (this.by === "plane" ? 1 : 0.66);
      const picture = Math.min(this.renderer.domElement.width, height) / this.ui;
      const size = unit(this.plane.position) * (this.closeUp ? picture * this.closeUp : usual);
      this.plane.scale.setScalar(size);
      this.plane.updateMatrixWorld();
      this.rider?.pose(
        this.act.time,
        this.act.mood,
        this.rider.group.worldToLocal(cam.position.clone()),
      );
      const s = this.shadow;
      const facing = s.position
        .clone()
        .normalize()
        .dot(cam.position.clone().sub(s.position).normalize());
      s.visible = facing > 0.04;
      const h = s.userData["height"] as number;
      s.scale.setScalar(size * (0.9 + h * 0.012));
      (s.material as THREE.MeshBasicMaterial).opacity = Math.max(0.12, 0.5 - h * 0.012);
    }
    this.renderer.render(this.scene, cam);
    this.shadow.visible = this.plane.visible;
  }

  dispose() {
    this.disposed = true;
    this.controls.dispose();
    this.rider?.dispose();
    this.shapes.forEach((g) => g.dispose());
    this.scene.traverse((o) => release(o as THREE.Mesh));
    for (const u of Object.values(this.globe.uniforms))
      if (u.value instanceof THREE.Texture) u.value.dispose();
    this.renderer.dispose();
  }
}

function release(o: {
  geometry?: THREE.BufferGeometry;
  material?: THREE.Material | THREE.Material[];
}) {
  o.geometry?.dispose();
  for (const m of [o.material ?? []].flat()) m.dispose();
}

function softDot() {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const fade = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(0,0,0,1)");
  fade.addColorStop(0.4, "rgba(0,0,0,.55)");
  fade.addColorStop(1, "rgba(0,0,0,0)");
  g.fillStyle = fade;
  g.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function stars() {
  // Fixed seed: the sky must not jump between the replay and the export.
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const group = new THREE.Group();
  for (const [count, size, opacity] of [
    [2600, 2.2, 0.5],
    [500, 4, 0.85],
  ] as const) {
    const pos: number[] = [];
    for (let i = 0; i < count; i++) {
      const y = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - y * y);
      pos.push(r * Math.cos(a) * 1800, y * 1800, r * Math.sin(a) * 1800);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    group.add(
      new THREE.Points(
        g,
        new THREE.PointsMaterial({
          color: "#dfe9ff",
          size,
          sizeAttenuation: true,
          transparent: true,
          opacity,
          depthWrite: false,
        }),
      ),
    );
  }
  return group;
}
