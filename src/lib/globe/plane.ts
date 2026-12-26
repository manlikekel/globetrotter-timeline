import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { PlaneId } from "@/lib/studio";

type Pts = [number, number][];
type Spec = {
  /** Fuselage radius, and overall size next to the others. */
  girth: number;
  scale: number;
  wing: Pts;
  dihedral: number;
  winglet: number;
  engines: { x: number; y: number; z: number; r: number; length: number; pylon: "side" | "wing" };
  fin: Pts;
  tailplane: Pts;
  /** Height of the tailplane: on top of the fin, or low on the body. */
  tailY: number;
  windows: { size: number; count: number; from: number; to: number };
};
const T_TAIL: Pts = [
  [0, -0.43],
  [0.16, -0.5],
  [0.16, -0.54],
  [0, -0.535],
];
const FIN: Pts = [
  [0.03, -0.33],
  [0.2, -0.45],
  [0.2, -0.53],
  [0.03, -0.47],
];
const SPECS: Record<PlaneId, Spec> = {
  crj200: {
    girth: 0.058,
    scale: 1,
    wing: [
      [0.03, 0.13],
      [0.4, -0.12],
      [0.4, -0.17],
      [0.18, -0.09],
      [0.03, -0.1],
    ],
    dihedral: 0.05,
    winglet: 0.065,
    engines: { x: 0.098, y: 0.022, z: -0.24, r: 0.03, length: 0.15, pylon: "side" },
    fin: FIN,
    tailplane: T_TAIL,
    tailY: 0.205,
    windows: { size: 0.011, count: 14, from: -0.18, to: 0.3 },
  },
  e190: {
    girth: 0.052,
    scale: 1.14,
    wing: [
      [0.03, 0.12],
      [0.41, -0.13],
      [0.41, -0.17],
      [0.16, -0.08],
      [0.03, -0.1],
    ],
    dihedral: 0.08,
    winglet: 0.075,
    engines: { x: 0.155, y: -0.055, z: 0.075, r: 0.032, length: 0.13, pylon: "wing" },
    fin: [
      [0.03, -0.3],
      [0.21, -0.45],
      [0.21, -0.51],
      [0.03, -0.44],
    ],
    tailplane: [
      [0.02, -0.38],
      [0.17, -0.47],
      [0.17, -0.505],
      [0.02, -0.46],
    ],
    tailY: 0.02,
    windows: { size: 0.009, count: 20, from: -0.28, to: 0.32 },
  },
  global7500: {
    girth: 0.045,
    scale: 1.1,
    wing: [
      [0.03, 0.12],
      [0.46, -0.21],
      [0.46, -0.25],
      [0.18, -0.12],
      [0.03, -0.13],
    ],
    dihedral: 0.06,
    winglet: 0.085,
    engines: { x: 0.088, y: 0.022, z: -0.25, r: 0.031, length: 0.17, pylon: "side" },
    fin: FIN,
    tailplane: T_TAIL,
    tailY: 0.205,
    windows: { size: 0.015, count: 13, from: -0.15, to: 0.31 },
  },
  light: {
    girth: 0.06,
    scale: 0.82,
    wing: [
      [0.03, 0.07],
      [0.45, -0.02],
      [0.45, -0.08],
      [0.03, -0.12],
    ],
    dihedral: 0.05,
    winglet: 0.04,
    engines: { x: 0.105, y: 0.035, z: -0.21, r: 0.036, length: 0.16, pylon: "side" },
    fin: FIN,
    tailplane: T_TAIL,
    tailY: 0.205,
    windows: { size: 0.02, count: 6, from: 0, to: 0.28 },
  },
};

/** Gives every corner of a shape one colour, ready for merging. */
export const paint = (g: THREE.BufferGeometry, hex: string) => {
  const flat = g.index ? g.toNonIndexed() : g;
  const c = new THREE.Color(hex);
  const n = flat.getAttribute("position").count;
  const colours = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
  flat.setAttribute("color", new THREE.BufferAttribute(colours, 3));
  flat.deleteAttribute("uv");
  return flat;
};

export type Paint = { plane: PlaneId; body: string; accent: string };

/** A jet with its nose along +Z and up along +Y, about 1 unit long. */
export const planeGirth = (plane: PlaneId) => SPECS[plane].girth * SPECS[plane].scale;

export function planeGeometry({ plane, body: white, accent: amber }: Paint) {
  const spec = SPECS[plane];
  /** Flat aerofoil from (x, z) corners, given thickness and laid in the XZ plane. */
  const panel = (pts: [number, number][], thick: number) => {
    const shape = new THREE.Shape(pts.map(([x, z]) => new THREE.Vector2(x, z)));
    const g = new THREE.ExtrudeGeometry(shape, {
      depth: thick,
      bevelEnabled: true,
      bevelSize: 0.004,
      bevelThickness: 0.004,
      bevelSegments: 2,
    });
    return g.rotateX(Math.PI / 2);
  };
  const both = (make: () => THREE.BufferGeometry, hex: string) => {
    const right = paint(make(), hex);
    const left = right.clone().scale(-1, 1, 1);
    // Mirroring flips the triangles inside out, so swap two corners of each back.
    for (const name of ["position", "normal"]) {
      const a = left.getAttribute(name);
      const v = new THREE.Vector3();
      const w = new THREE.Vector3();
      for (let i = 0; i < a.count; i += 3) {
        v.fromBufferAttribute(a, i + 1);
        w.fromBufferAttribute(a, i + 2);
        a.setXYZ(i + 1, w.x, w.y, w.z);
        a.setXYZ(i + 2, v.x, v.y, v.z);
      }
    }
    return [right, left];
  };

  /** Same paint, a little darker, so the wings read against the body. */
  const shade = `#${new THREE.Color(white).multiplyScalar(0.86).getHexString()}`;
  const g1 = spec.girth / 0.058;
  const body = [
    [0, -0.5],
    [0.012, -0.49],
    [0.03, -0.4],
    [0.05, -0.27],
    [0.058, -0.15],
    [0.058, 0.3],
    [0.053, 0.38],
    [0.04, 0.45],
    [0.02, 0.49],
    [0, 0.5],
  ].map(([r, z]) => new THREE.Vector2(r! * g1, z));

  const parts = [
    paint(new THREE.LatheGeometry(body, 28).rotateX(Math.PI / 2), white),
    // Cockpit glass
    paint(
      new THREE.SphereGeometry(0.036 * g1, 16, 10)
        .scale(1, 0.55, 1.1)
        .translate(0, 0.034 * g1, 0.4),
      "#14202e",
    ),
    // Cheat line in the airline colour, with the windows above it
    ...both(
      () => new THREE.BoxGeometry(0.004, 0.012, 0.54).translate(spec.girth - 0.0015, -0.008, 0.06),
      amber,
    ),
    ...Array.from({ length: spec.windows.count }, (_, i) => {
      const { size, count, from, to } = spec.windows;
      const z = from + ((to - from) * i) / (count - 1);
      return both(
        () =>
          new THREE.BoxGeometry(0.004, size, size * 0.7).translate(spec.girth - 0.001, 0.012, z),
        "#1c2b3c",
      );
    }).flat(),
    ...both(() => panel(spec.wing, 0.008).rotateZ(spec.dihedral).translate(0, -0.03, 0), shade),
    ...both(() => {
      const [x, front] = spec.wing[1]!;
      const back = spec.wing[2]![1];
      return panel(
        [
          [0, front],
          [spec.winglet, front - 0.05],
          [spec.winglet, back - 0.03],
          [0, back],
        ],
        0.006,
      )
        .rotateZ(1.25)
        .translate(x - 0.002, -0.03 + x * Math.tan(spec.dihedral), 0);
    }, amber),
    ...both(() => {
      const e = spec.engines;
      return new THREE.CylinderGeometry(e.r, e.r * 0.72, e.length, 20)
        .rotateX(Math.PI / 2)
        .translate(e.x, e.y, e.z);
    }, "#c9d3dd"),
    ...both(() => {
      const e = spec.engines;
      return new THREE.CylinderGeometry(e.r * 0.84, e.r * 0.84, 0.004, 20)
        .rotateX(Math.PI / 2)
        .translate(e.x, e.y, e.z + e.length / 2 + 0.001);
    }, "#1a2430"),
    ...both(() => {
      const e = spec.engines;
      return e.pylon === "wing"
        ? new THREE.BoxGeometry(0.008, 0.024, e.length * 0.6).translate(
            e.x,
            e.y + 0.026,
            e.z - 0.045,
          )
        : new THREE.BoxGeometry(0.05, 0.012, 0.08).translate(e.x - 0.036, e.y, e.z - 0.01);
    }, white),
    paint(
      panel(spec.fin, 0.01)
        .rotateZ(Math.PI / 2)
        .translate(0.005, 0, 0),
      amber,
    ),
    ...both(() => panel(spec.tailplane, 0.007).translate(0, spec.tailY, 0), shade),
  ];
  const geometry = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  return geometry.scale(spec.scale, spec.scale, spec.scale);
}

export function createPlane(paint: Paint) {
  // Marked transparent only so it is drawn after the ground markers; it is fully opaque.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.08,
    transparent: true,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(planeGeometry(paint), material);
}
