import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Rider } from "@/lib/studio";
import { paint } from "./plane";
import type { Mood } from "./timeline";

/*
 * A cartoon traveller astride the plane as if it were a motorbike. Sizes are in plane lengths and
 * wildly out of scale on purpose: a big head keeps the smile readable at phone size.
 */
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HEAD = V(0, 0.4, 0.21);
const HEAD_R = 0.125;
const SHOULDER = V(0.068, 0.235, 0.19);
const GRIP = V(0.125, 0.185, 0.375);

/** Rounded limb from a to b. */
function limb(a: THREE.Vector3, b: THREE.Vector3, r: number) {
  const dir = b.clone().sub(a);
  return new THREE.CapsuleGeometry(r, dir.length(), 6, 14)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), dir.normalize()))
    .translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const ball = (at: THREE.Vector3, r: number, sx = 1, sy = 1, sz = 1) =>
  new THREE.SphereGeometry(r, 24, 16).scale(sx, sy, sz).translate(at.x, at.y, at.z);
const flip = (v: THREE.Vector3) => V(-v.x, v.y, v.z);

export class RiderModel {
  readonly group = new THREE.Group();
  private skin: THREE.MeshStandardMaterial;
  private solid = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.6,
    transparent: true,
    side: THREE.DoubleSide,
  });
  private head = new THREE.Group();
  private grip: THREE.Mesh;
  private wave = new THREE.Group();
  private scarf: THREE.Group[] = [];
  private topper = new THREE.Group();
  private under = new THREE.Group();
  private hats = new Map<string, THREE.Group>();
  private wearing = "";
  private faces = new Map<Mood, THREE.Texture>();

  constructor(private look: Rider) {
    const { skin, jacket } = look;
    const dark = "#1d2330";
    const chrome = "#d5dde6";
    const jeans = "#2c4a78";
    const body = [
      paint(limb(V(0, 0.115, 0.13), V(0, 0.225, 0.18), 0.062), jacket),
      paint(limb(V(-0.05, 0.232, 0.188), V(0.05, 0.232, 0.188), 0.036), jacket),
      paint(limb(V(0, 0.24, 0.19), V(0, 0.3, 0.2), 0.034), skin),
      // Handlebars, headlight and mirrors on the nose
      paint(limb(V(0, 0.03, 0.36), V(0, 0.17, 0.4), 0.009), chrome),
      paint(limb(V(-0.15, 0.185, 0.365), V(0, 0.165, 0.405), 0.008), chrome),
      paint(limb(V(0.15, 0.185, 0.365), V(0, 0.165, 0.405), 0.008), chrome),
      paint(ball(V(0, 0.135, 0.425), 0.034, 1, 1, 0.8), chrome),
      paint(ball(V(0, 0.135, 0.437), 0.029, 1, 1, 0.8), "#fff3b0"),
    ];
    for (const s of [1, -1]) {
      const m = (x: number, y: number, z: number) => V(x * s, y, z);
      body.push(
        paint(limb(m(0.035, 0.105, 0.12), m(0.1, 0.075, 0.23), 0.034), jeans),
        paint(limb(m(0.1, 0.075, 0.23), m(0.098, -0.035, 0.15), 0.027), jeans),
        paint(limb(m(0.099, -0.05, 0.14), m(0.104, -0.055, 0.195), 0.025), dark),
        paint(limb(m(0.105, 0.183, 0.377), m(0.155, 0.187, 0.362), 0.013), dark),
        paint(limb(m(0.115, 0.19, 0.375), m(0.13, 0.245, 0.375), 0.005), chrome),
        paint(ball(m(0.133, 0.255, 0.375), 0.022, 1.2, 0.8, 0.4), chrome),
      );
    }
    const arm = (from: THREE.Vector3, elbow: THREE.Vector3, hand: THREE.Vector3) => [
      paint(limb(from, elbow, 0.025), jacket),
      paint(limb(elbow, hand, 0.021), jacket),
      paint(ball(hand, 0.027), skin),
    ];
    const elbow = V(0.13, 0.185, 0.27);
    body.push(...arm(flip(SHOULDER), flip(elbow), flip(GRIP)));
    this.grip = this.mesh(arm(SHOULDER, elbow, GRIP));

    // The waving arm hangs from the shoulder so it can swing.
    const o = V(0, 0, 0);
    const up = V(0.12, 0.03, 0);
    const palm = V(0.175, 0.15, 0.01);
    const fingers = [-0.4, -0.13, 0.13, 0.4].map((a) =>
      paint(
        limb(palm, palm.clone().add(V(Math.sin(a) * 0.045, Math.cos(a) * 0.045, 0)), 0.008),
        skin,
      ),
    );
    this.wave.add(this.mesh([...arm(o, up, palm), ...fingers]));
    this.wave.position.copy(SHOULDER);

    this.skin = new THREE.MeshStandardMaterial({
      map: this.face("smile"),
      roughness: 0.62,
      transparent: true,
    });
    this.buildHead(look);

    // Scarf: a chain of links, each hanging off the last.
    let parent: THREE.Object3D = this.group;
    for (let i = 0; i < 6; i++) {
      const link = new THREE.Group();
      link.position.copy(i ? V(0, 0, -0.045) : V(0.02, 0.275, 0.155));
      link.add(
        this.mesh([
          paint(
            new THREE.BoxGeometry(0.045 - i * 0.002, 0.009, 0.05).translate(0, 0, -0.024),
            i % 2 ? "#ffffff" : "#e5383b",
          ),
        ]),
      );
      parent.add(link);
      parent = link;
      this.scarf.push(link);
    }
    body.push(
      paint(
        new THREE.TorusGeometry(0.042, 0.018, 12, 28)
          .rotateX(Math.PI / 2)
          .translate(0, 0.28, 0.195),
        "#e5383b",
      ),
    );
    this.group.add(this.mesh(body), this.grip, this.wave, this.head);
  }

  private face(mood: Mood) {
    let t = this.faces.get(mood);
    if (!t) this.faces.set(mood, (t = drawFace(this.look, mood)));
    return t;
  }

  private mesh(parts: THREE.BufferGeometry[]) {
    const geometry = mergeGeometries(parts)!;
    parts.forEach((p) => p.dispose());
    const m = new THREE.Mesh(geometry, this.solid);
    m.renderOrder = 5;
    return m;
  }

  private buildHead({ skin, hair, hairColour, eyewear, headwear }: Rider) {
    const r = HEAD_R;
    const skull = new THREE.Mesh(
      new THREE.SphereGeometry(r, 56, 40).scale(1, 1.08, 0.98),
      this.skin,
    );
    skull.renderOrder = 5;
    const parts = [paint(ball(V(0, -0.004, r * 1.0), 0.021, 1.15, 0.9, 0.8), skin)];
    for (const s of [1, -1])
      parts.push(paint(ball(V(s * r * 1.01, 0, 0), 0.026, 0.5, 1, 0.8), skin));
    /** Shell over the top and back of the skull, leaving the face clear. */
    const cap = (size: number, colour: string, drop: number, tip: number) =>
      paint(
        new THREE.SphereGeometry(r * size, 40, 24, 0, Math.PI * 2, 0, drop)
          .rotateX(-tip)
          .scale(1, 1.08, 0.98),
        colour,
      );
    // Hair and hats go in their own piece, swapped out when a country's hat goes on.
    const topper: THREE.BufferGeometry[] = [];
    const under: THREE.BufferGeometry[] = [];
    if (hair !== "bald") under.push(cap(1.035, hairColour, 1.32, 0.42));
    const covered = headwear === "helmet" || headwear === "cap";
    if (hair === "low" || (covered && hair !== "bald" && hair !== "locs" && hair !== "long"))
      topper.push(cap(1.035, hairColour, 1.32, 0.42));
    else if (hair === "afro") {
      // Lots of small puffs read as texture even when tiny.
      for (let i = 0; i < 90; i++) {
        const y = 1 - (i / 89) * 1.35;
        const a = i * 2.39996;
        const q = Math.sqrt(1 - y * y);
        const p = V(Math.cos(a) * q, y, Math.sin(a) * q).applyAxisAngle(V(1, 0, 0), -0.45);
        // Keep the forehead and glasses clear
        if (p.z > 0.3 && p.y < 0.62) continue;
        topper.push(
          paint(
            new THREE.IcosahedronGeometry(r * 0.27, 1).translate(
              p.x * r * 1.2,
              p.y * r * 1.25 + 0.012,
              p.z * r * 1.15 - 0.01,
            ),
            hairColour,
          ),
        );
      }
    } else if (hair === "locs" || hair === "long") {
      topper.push(cap(1.06, hairColour, 1.36, 0.45));
      const n = hair === "locs" ? 17 : 26;
      for (let i = 0; i < n; i++) {
        // From one temple round the back to the other
        const a = Math.PI * (0.02 + (i / (n - 1)) * 0.96);
        const top = V(Math.cos(a) * r * 1.02, r * 0.3, -Math.sin(a) * r * 1.0 + 0.012);
        const low = top
          .clone()
          .multiply(V(1.16, 0, 1.2))
          .setY(-r * (hair === "locs" ? 1.25 + (i % 3) * 0.12 : 1.5));
        const strand = paint(limb(top, low, hair === "locs" ? 0.011 : 0.014), hairColour);
        topper.push(strand);
        under.push(strand.clone());
      }
    }
    if (headwear === "helmet") {
      topper.push(cap(1.13, "#e5383b", 1.5, 0.42));
      topper.push(
        paint(
          new THREE.TorusGeometry(r * 1.135, 0.006, 8, 48, Math.PI)
            .rotateY(Math.PI / 2)
            .scale(1, 1.06, 0.98)
            .rotateX(-0.42),
          "#ffffff",
        ),
      );
    } else if (headwear === "cap") {
      topper.push(cap(1.09, "#20293a", 1.36, 0.22));
      topper.push(
        paint(
          new THREE.CylinderGeometry(r * 0.8, r * 0.8, 0.008, 32, 1, false, -Math.PI / 2, Math.PI)
            .scale(1, 1, 1.1)
            .rotateX(0.12)
            .translate(0, r * 0.42, r * 0.78),
          "#20293a",
        ),
      );
    } else if (headwear === "headset") {
      topper.push(
        paint(
          new THREE.TorusGeometry(r * 1.13, 0.009, 10, 40, Math.PI).scale(1, 1.12, 1),
          "#20293a",
        ),
      );
      for (const s of [1, -1])
        topper.push(
          paint(
            new THREE.CylinderGeometry(0.04, 0.04, 0.03, 24)
              .rotateZ(Math.PI / 2)
              .translate(s * r * 1.09, 0, 0),
            "#3a9b5c",
          ),
        );
      topper.push(
        paint(limb(V(r * 1.1, -0.025, 0.02), V(0.05, -0.068, r * 1.0), 0.005), "#20293a"),
        paint(ball(V(0.045, -0.069, r * 1.02), 0.012), "#20293a"),
      );
    }
    if (eyewear !== "none") {
      const goggles = eyewear === "goggles";
      const into = goggles ? topper : parts;
      const glass = eyewear === "glasses" ? "" : goggles ? "#8fd3ff" : "#10151f";
      const frame = goggles ? "#8a5a2b" : eyewear === "glasses" ? "#141820" : "#d8a83a";
      // Goggles rest on the forehead so the eyes stay visible.
      const y = goggles ? r * 0.62 : r * 0.17;
      const z = goggles ? r * 0.86 : r * 1.0;
      for (const s of [1, -1]) {
        const place = (g: THREE.BufferGeometry) =>
          g
            .scale(1.12, 1, 1)
            .rotateX(goggles ? -0.62 : -0.1)
            .rotateY(s * 0.3)
            .translate(s * 0.05, y, z);
        into.push(
          paint(place(new THREE.TorusGeometry(0.036, goggles ? 0.01 : 0.0055, 12, 36)), frame),
        );
        if (glass)
          into.push(paint(place(new THREE.SphereGeometry(0.036, 24, 16).scale(1, 1, 0.22)), glass));
        into.push(
          paint(limb(V(s * 0.09, y, z * 0.86), V(s * r * 1.03, y * 0.8, 0), 0.0045), frame),
        );
      }
      into.push(paint(limb(V(-0.014, y, z * 1.06), V(0.014, y, z * 1.06), 0.005), frame));
    }
    this.head.add(skull, this.mesh(parts));
    if (topper.length) this.topper.add(this.mesh(topper));
    if (under.length) this.under.add(this.mesh(under));
    this.under.visible = false;
    this.head.add(this.topper, this.under);
    this.head.position.copy(HEAD);
    this.head.rotation.order = "YXZ";
  }

  /** Puts on a hat in a country's colours, or null for the traveller's own look. */
  wear(hat: Hat | null) {
    const key = hat ? `${hat.shape} ${hat.code}` : "";
    if (key === this.wearing) return;
    this.wearing = key;
    this.hats.forEach((h, k) => (h.visible = k === key));
    this.topper.visible = !hat;
    this.under.visible = !!hat;
    if (hat && !this.hats.has(key)) {
      const made = makeHat(hat);
      this.hats.set(key, made);
      this.head.add(made);
    }
  }

  /** Poses the rider at a moment in the film, facing `camera` (in the rider's own coordinates). */
  pose(time: number, mood: Mood, camera: THREE.Vector3) {
    const waving = mood === "cheer";
    this.skin.map = this.face(waving ? "smile" : mood);
    const to = camera.clone().sub(HEAD);
    let yaw = Math.atan2(to.x, to.z);
    const most = 2.7;
    // From behind he looks back over the same shoulder; the head whips round between the two sides.
    if (yaw > most || yaw < -most - 0.4) yaw = most;
    else if (yaw < -most) yaw = -most + ((-most - yaw) / 0.4) * most * 2;
    const pitch = THREE.MathUtils.clamp(Math.atan2(to.y, Math.hypot(to.x, to.z)), -0.3, 0.85);
    const { rotation, position } = this.head;
    position.copy(HEAD);
    this.group.rotation.x = 0;
    this.group.position.x = 0;
    if (mood === "doze") {
      // Chin sinks slowly, then jerks back up.
      const nod = (time * 0.45) % 1;
      const sink = nod < 0.85 ? nod / 0.85 : (1 - nod) / 0.15;
      rotation.set(-pitch * 0.45 + 0.1 + sink * 0.24, yaw * 0.75, 0.2);
      position.y -= sink * 0.012;
    } else {
      rotation.set(-pitch + Math.sin(time * 7) * 0.03, yaw, Math.sin(time * 3.4) * 0.07);
      position.y += Math.abs(Math.sin(time * 5)) * 0.006;
    }
    if (mood === "wow") {
      this.group.rotation.x = -0.16 + Math.sin(time * 31) * 0.012;
      rotation.x -= 0.1;
    }
    if (mood === "cold") {
      this.group.position.x = Math.sin(time * 75) * 0.0045;
      rotation.z = Math.sin(time * 61) * 0.045;
    }
    this.grip.visible = !waving;
    this.wave.visible = waving;
    this.wave.rotation.z = 0.05 + Math.sin(time * 9) * 0.28;
    this.scarf.forEach((l, i) => {
      l.rotation.x = Math.sin(time * 11 - i * 0.9) * 0.24 + (i ? 0 : -0.1);
      l.rotation.y = Math.sin(time * 7 - i * 0.7) * 0.16;
    });
  }
  /** Top of the head in world space, for words that float beside it. */
  crown(out = new THREE.Vector3()) {
    return this.group.localToWorld(out.copy(HEAD).setY(HEAD.y + HEAD_R));
  }

  dispose() {
    this.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    this.faces.forEach((t) => t.dispose());
    this.hats.forEach((h) =>
      h.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        m?.map?.dispose();
        m?.dispose();
      }),
    );
    this.skin.dispose();
    this.solid.dispose();
  }
}

/** Cartoon face, painted flat and wrapped round the skull. */
function drawFace({ skin, beard, hairColour }: Rider, mood: Mood) {
  const c = document.createElement("canvas");
  c.width = 2048;
  c.height = 1024;
  const g = c.getContext("2d")!;
  g.fillStyle = skin;
  g.fillRect(0, 0, c.width, c.height);
  // The front of the sphere is a quarter of the way across.
  g.translate(512, 512);
  g.lineCap = g.lineJoin = "round";
  const oval = (x: number, y: number, rx: number, ry: number, fill: string, turn = 0) => {
    g.fillStyle = fill;
    g.beginPath();
    g.ellipse(x, y, rx, ry, turn, 0, Math.PI * 2);
    g.fill();
  };
  const shade = `#${new THREE.Color(skin).multiplyScalar(0.62).getHexString()}`;

  if (beard === "full" || beard === "goatee") {
    g.fillStyle = hairColour;
    g.beginPath();
    if (beard === "full") {
      g.moveTo(-420, -30);
      g.bezierCurveTo(-360, 60, -250, 70, -190, 90);
      g.bezierCurveTo(-120, 62, 120, 62, 190, 90);
      g.bezierCurveTo(250, 70, 360, 60, 420, -30);
      g.lineTo(440, 200);
      g.bezierCurveTo(330, 420, 140, 440, 0, 440);
      g.bezierCurveTo(-140, 440, -330, 420, -440, 200);
    } else g.ellipse(0, 196, 146, 142, 0, 0, Math.PI * 2);
    g.fill();
  }
  if (beard !== "none") {
    g.strokeStyle = hairColour;
    g.lineWidth = 34;
    g.beginPath();
    g.moveTo(-122, 112);
    g.quadraticCurveTo(-60, 74, 0, 90);
    g.quadraticCurveTo(60, 74, 122, 112);
    g.stroke();
  }
  oval(-232, 78, 54, 38, "rgba(255,110,90,.16)");
  oval(232, 78, 54, 38, "rgba(255,110,90,.16)");
  const brows = mood === "wow" ? -34 : 0;
  for (const s of [-1, 1]) {
    if (mood === "doze") {
      // Closed, resting on the lashes
      g.strokeStyle = shade;
      g.lineWidth = 15;
      g.beginPath();
      g.arc(s * 132, -92, 56, Math.PI * 0.12, Math.PI * 0.88);
      g.stroke();
      continue;
    }
    const wide = mood === "wow" ? 1.2 : 1;
    oval(s * 132, -72, 62 * wide, 74 * wide, "#ffffff");
    oval(s * 127, -66, 41, 48, "#3b2314");
    oval(s * 127, -65, 23, 28, "#0c0705");
    oval(s * 127 + 15, -86, 13, 15, "#ffffff");
    g.strokeStyle = hairColour;
    g.lineWidth = 24;
    g.beginPath();
    g.moveTo(s * 72, -182 + brows);
    g.quadraticCurveTo(s * 136, -222 + brows, s * 208, -176 + brows);
    g.stroke();
  }
  if (mood !== "doze" && mood !== "wow") {
    // Upper lids, creased by the smile
    g.strokeStyle = shade;
    g.lineWidth = 9;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * 132, -72, 63, 75, 0, Math.PI * 1.1, Math.PI * 1.9);
      g.stroke();
    }
  }
  if (mood === "wow") {
    oval(0, 178, 62, 78, "#6b2230");
    oval(0, 222, 40, 26, "#d9707a");
  } else if (mood === "doze") {
    oval(0, 160, 30, 24, "#6b2230");
  } else if (mood === "cold") {
    // Teeth chattering in a wobbly line
    g.fillStyle = "#fffdf8";
    g.strokeStyle = shade;
    g.lineWidth = 9;
    g.beginPath();
    g.roundRect(-104, 128, 208, 62, 22);
    g.fill();
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(-104, 159);
    for (let x = -78; x <= 104; x += 26) g.lineTo(x, 159 + (((x + 78) / 26) % 2 ? 9 : -9));
    for (let x = -66; x <= 66; x += 33) {
      g.moveTo(x, 130);
      g.lineTo(x, 188);
    }
    g.stroke();
    oval(0, 10, 70, 46, "rgba(255,70,70,.35)");
  } else {
    // Warm open smile
    g.beginPath();
    g.moveTo(-122, 122);
    g.quadraticCurveTo(0, 166, 122, 122);
    g.quadraticCurveTo(96, 236, 0, 238);
    g.quadraticCurveTo(-96, 236, -122, 122);
    g.closePath();
    g.fillStyle = "#6b2230";
    g.fill();
    g.save();
    g.clip();
    oval(0, 250, 66, 38, "#d9707a");
    g.fillStyle = "#fffdf8";
    g.beginPath();
    g.moveTo(-124, 116);
    g.quadraticCurveTo(0, 162, 124, 116);
    g.lineTo(104, 158);
    g.quadraticCurveTo(0, 194, -104, 158);
    g.fill();
    g.restore();
    g.strokeStyle = shade;
    g.lineWidth = 9;
    g.stroke();
    for (const s of [-1, 1]) {
      g.beginPath();
      g.arc(s * 128, 120, 20, s > 0 ? -1 : Math.PI - 0.9, s > 0 ? 0.9 : Math.PI + 1);
      g.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export type Hat = { code: string; shape: "beanie" | "sunhat" | "cap"; flag: HTMLImageElement };

/** A hat that suits the weather, wrapped in the country's flag. */
function makeHat({ shape, flag }: Hat) {
  const r = HEAD_R;
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const g = c.getContext("2d")!;
  // Once across the front and once across the back.
  for (const x of [0, 512]) g.drawImage(flag, x, 0, 512, 512);
  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 8;
  const cloth = new THREE.MeshStandardMaterial({
    map,
    roughness: 0.8,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const trim = new THREE.MeshStandardMaterial({
    color: shape === "sunhat" ? "#ead09a" : shape === "beanie" ? "#ffffff" : "#20293a",
    roughness: 0.85,
    transparent: true,
    side: THREE.DoubleSide,
  });
  const group = new THREE.Group();
  const add = (geometry: THREE.BufferGeometry, m: THREE.Material) => {
    const mesh = new THREE.Mesh(geometry, m);
    mesh.renderOrder = 5;
    group.add(mesh);
  };
  const crown = (size: number, tall: number) =>
    new THREE.SphereGeometry(r * size, 48, 28, 0, Math.PI * 2, 0, 1.42).scale(1, tall, 0.98);
  if (shape === "beanie") {
    add(crown(1.13, 1.2), cloth);
    add(
      new THREE.TorusGeometry(r * 1.1, 0.02, 14, 48).rotateX(Math.PI / 2).translate(0, r * 0.2, 0),
      trim,
    );
    add(new THREE.IcosahedronGeometry(0.038, 2).translate(0, r * 1.4, 0), trim);
  } else if (shape === "sunhat") {
    add(crown(1.09, 1.14), cloth);
    const brim = new THREE.LatheGeometry(
      [1.0, 1.35, 1.7, 1.95].map((x, i) => new THREE.Vector2(r * x, [0, 0.004, 0, -0.012][i])),
      56,
    );
    add(brim.translate(0, r * 0.36, 0), trim);
  } else {
    add(crown(1.09, 1.12), cloth);
    const peak = new THREE.CylinderGeometry(
      r * 0.82,
      r * 0.82,
      0.009,
      32,
      1,
      false,
      -Math.PI / 2,
      Math.PI,
    );
    add(
      peak
        .scale(1, 1, 1.15)
        .rotateX(0.12)
        .translate(0, r * 0.32, r * 0.8),
      trim,
    );
  }
  group.rotation.x = -0.24;
  return group;
}
