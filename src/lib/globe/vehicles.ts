import * as THREE from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Transport } from "@/lib/trip";
import { paint, planeGeometry, planeGirth, type Paint } from "./plane";

/** Where the rider sits on each vehicle, and how big they are next to it. */
export function seatOn(by: Transport, look: Paint) {
  return {
    plane: { y: planeGirth(look.plane) - 0.058, z: 0, scale: 1 },
    car: { y: 0.2, z: -0.2, scale: 0.95 },
    train: { y: 0.235, z: -0.02, scale: 0.9 },
    boat: { y: 0.1, z: -0.12, scale: 0.95 },
  }[by];
}

const box = (w: number, h: number, d: number, x: number, y: number, z: number, r = 0.03) => {
  // Rounded in plan, so nothing looks like a crate.
  const s = new THREE.Shape();
  const [a, b] = [w / 2, d / 2];
  s.moveTo(-a + r, -b);
  s.lineTo(a - r, -b).quadraticCurveTo(a, -b, a, -b + r);
  s.lineTo(a, b - r).quadraticCurveTo(a, b, a - r, b);
  s.lineTo(-a + r, b).quadraticCurveTo(-a, b, -a, b - r);
  s.lineTo(-a, -b + r).quadraticCurveTo(-a, -b, -a + r, -b);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: Math.max(0.001, h - 0.02),
    bevelSize: 0.01,
    bevelThickness: 0.01,
    bevelSegments: 2,
  });
  return g.rotateX(-Math.PI / 2).translate(x, y - h / 2 + 0.01, z);
};
const wheel = (x: number, y: number, z: number, r: number, wide = 0.05) =>
  new THREE.CylinderGeometry(r, r, wide, 28).rotateZ(Math.PI / 2).translate(x, y, z);

/** Vehicles share the plane's frame: nose along +Z, up along +Y, about one unit long. */
export function vehicleGeometry(by: Transport, look: Paint) {
  if (by === "plane") return planeGeometry(look);
  const { body, accent } = look;
  const dark = "#1a2430";
  const glass = "#22384f";
  const parts: THREE.BufferGeometry[] = [];
  if (by === "car") {
    parts.push(
      paint(box(0.38, 0.12, 0.86, 0, 0.1, 0, 0.09), accent),
      paint(box(0.31, 0.11, 0.42, 0, 0.205, -0.07, 0.07), glass),
      paint(box(0.32, 0.025, 0.36, 0, 0.268, -0.08, 0.07), accent),
      paint(box(0.385, 0.022, 0.8, 0, 0.075, 0, 0.09), body),
      paint(box(0.2, 0.035, 0.02, 0, 0.09, 0.44, 0.005), dark),
    );
    for (const s of [1, -1]) {
      parts.push(
        paint(
          new THREE.SphereGeometry(0.035, 16, 12)
            .scale(1, 1, 0.5)
            .translate(s * 0.135, 0.125, 0.43),
          "#fff3b0",
        ),
        paint(box(0.06, 0.03, 0.02, s * 0.135, 0.125, -0.435, 0.005), "#e5383b"),
      );
      for (const z of [0.27, -0.27])
        parts.push(
          paint(wheel(s * 0.185, 0.045, z, 0.082), dark),
          paint(wheel(s * 0.195, 0.045, z, 0.04), "#d5dde6"),
        );
    }
  } else if (by === "train") {
    const nose = new THREE.SphereGeometry(0.15, 28, 18)
      .scale(1, 0.95, 1.5)
      .translate(0, 0.145, 0.32);
    parts.push(
      paint(nose, body),
      paint(box(0.3, 0.27, 0.78, 0, 0.15, -0.07, 0.05), body),
      paint(box(0.306, 0.035, 0.8, 0, 0.09, -0.07, 0.05), accent),
      paint(box(0.306, 0.07, 0.66, 0, 0.19, -0.1, 0.03), glass),
      paint(
        new THREE.SphereGeometry(0.1, 20, 14).scale(1.05, 0.55, 1).translate(0, 0.2, 0.43),
        glass,
      ),
      paint(box(0.22, 0.03, 0.8, 0, -0.005, -0.05, 0.02), dark),
      paint(box(0.3, 0.25, 0.4, 0, 0.145, -0.7, 0.05), body),
      paint(box(0.306, 0.035, 0.4, 0, 0.09, -0.7, 0.05), accent),
      paint(box(0.306, 0.07, 0.32, 0, 0.19, -0.7, 0.03), glass),
    );
    for (const s of [1, -1])
      for (const z of [0.2, 0.05, -0.28, -0.6, -0.8])
        parts.push(paint(wheel(s * 0.11, 0, z, 0.045, 0.03), "#59636f"));
  } else {
    const hull = new THREE.Shape();
    hull.moveTo(0, 0.52);
    hull.quadraticCurveTo(0.2, 0.25, 0.19, -0.1).lineTo(0.16, -0.46).lineTo(-0.16, -0.46);
    hull.lineTo(-0.19, -0.1).quadraticCurveTo(-0.2, 0.25, 0, 0.52);
    const slab = (y: number, h: number, k: number) =>
      new THREE.ExtrudeGeometry(hull, { depth: h, bevelEnabled: false })
        .rotateX(Math.PI / 2)
        .scale(k, 1, k)
        .translate(0, y, 0);
    parts.push(
      paint(slab(0.13, 0.05, 1), body),
      paint(slab(0.08, 0.05, 0.94), accent),
      paint(slab(0.03, 0.06, 0.84), dark),
      paint(slab(0.134, 0.006, 0.9), "#c08a55"),
      paint(box(0.22, 0.1, 0.24, 0, 0.18, -0.25, 0.04), body),
      paint(box(0.225, 0.04, 0.2, 0, 0.195, -0.24, 0.04), glass),
      paint(new THREE.CylinderGeometry(0.035, 0.045, 0.13, 20).translate(0, 0.28, -0.3), accent),
      paint(new THREE.CylinderGeometry(0.038, 0.038, 0.03, 20).translate(0, 0.335, -0.3), dark),
    );
    // Life rings
    for (const s of [1, -1])
      parts.push(
        paint(
          new THREE.TorusGeometry(0.03, 0.009, 10, 24)
            .rotateY(Math.PI / 2)
            .translate(s * 0.118, 0.185, -0.3),
          "#ff6b35",
        ),
      );
  }
  const flat = parts.map((p) => {
    for (const name of Object.keys(p.attributes))
      if (!["position", "normal", "color"].includes(name)) p.deleteAttribute(name);
    return p;
  });
  const g = mergeGeometries(flat)!;
  parts.forEach((p) => p.dispose());
  return g;
}
