import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

/** A small regional jet: swept wing, two engines on the tail, T-tail. Nose +Z, up +Y, about 1 unit long. */
export function createPlane() {
  const paint = (g: THREE.BufferGeometry, hex: string) => {
    const flat = g.index ? g.toNonIndexed() : g;
    const c = new THREE.Color(hex);
    const n = flat.getAttribute("position").count;
    const colours = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) c.toArray(colours, i * 3);
    flat.setAttribute("color", new THREE.BufferAttribute(colours, 3));
    flat.deleteAttribute("uv");
    return flat;
  };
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

  const white = "#ffffff";
  const amber = "#f4a340";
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
  ].map(([r, z]) => new THREE.Vector2(r, z));

  const parts = [
    paint(new THREE.LatheGeometry(body, 28).rotateX(Math.PI / 2), white),
    // Cockpit glass and cheat line
    paint(
      new THREE.SphereGeometry(0.036, 16, 10).scale(1, 0.5, 1).translate(0, 0.024, 0.415),
      "#14202e",
    ),
    ...both(
      () => new THREE.BoxGeometry(0.004, 0.011, 0.6).translate(0.0575, 0.008, 0.06),
      "#24364a",
    ),
    ...both(
      () =>
        panel(
          [
            [0.03, 0.13],
            [0.46, -0.13],
            [0.46, -0.18],
            [0.2, -0.1],
            [0.03, -0.1],
          ],
          0.008,
        )
          .rotateZ(0.06)
          .translate(0, -0.03, 0),
      "#e9eef3",
    ),
    ...both(
      () =>
        panel(
          [
            [0, -0.12],
            [0.065, -0.17],
            [0.065, -0.2],
            [0, -0.185],
          ],
          0.006,
        )
          .rotateZ(1.25)
          .translate(0.458, -0.003, 0),
      amber,
    ),
    ...both(
      () =>
        new THREE.CylinderGeometry(0.03, 0.022, 0.15, 20)
          .rotateX(Math.PI / 2)
          .translate(0.098, 0.022, -0.24),
      "#c9d3dd",
    ),
    ...both(
      () =>
        new THREE.CylinderGeometry(0.025, 0.025, 0.004, 20)
          .rotateX(Math.PI / 2)
          .translate(0.098, 0.022, -0.164),
      "#1a2430",
    ),
    ...both(() => new THREE.BoxGeometry(0.05, 0.012, 0.08).translate(0.062, 0.022, -0.25), white),
    // Fin, then the tailplane sitting on top of it
    paint(
      panel(
        [
          [0.03, -0.33],
          [0.2, -0.45],
          [0.2, -0.53],
          [0.03, -0.47],
        ],
        0.01,
      )
        .rotateZ(Math.PI / 2)
        .translate(0.005, 0, 0),
      amber,
    ),
    ...both(
      () =>
        panel(
          [
            [0, -0.43],
            [0.16, -0.5],
            [0.16, -0.54],
            [0, -0.535],
          ],
          0.007,
        ).translate(0, 0.205, 0),
      "#e9eef3",
    ),
  ];
  const geometry = mergeGeometries(parts)!;
  parts.forEach((p) => p.dispose());
  // Marked transparent only so it is drawn after the ground markers; it is fully opaque.
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.42,
    metalness: 0.08,
    transparent: true,
    side: THREE.DoubleSide,
  });
  return new THREE.Mesh(geometry, material);
}
