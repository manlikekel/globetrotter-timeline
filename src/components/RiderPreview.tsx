import { useEffect, useRef } from "react";
import * as THREE from "three";
import { createPlane } from "@/lib/globe/plane";
import { RiderModel } from "@/lib/globe/rider";
import type { Studio } from "@/lib/studio";

/** Close-up of the rider, so choices are easy to judge. */
export default function RiderPreview({ studio }: { studio: Studio }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const { rider, plane, body, accent } = studio;
  useEffect(() => {
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas: canvas.current!, antialias: true, alpha: true });
    } catch {
      return;
    }
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.setSize(340, 220, false);
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(26, 340 / 220, 0.1, 20);
    camera.position.set(0.75, 0.78, 1.5);
    camera.lookAt(0, 0.27, 0.16);
    const sun = new THREE.DirectionalLight("#ffffff", 3);
    sun.position.set(-1, 2, 2);
    scene.add(new THREE.HemisphereLight("#eef5ff", "#8794a8", 1.9), sun);
    const jet = createPlane({ plane, body, accent });
    const model = new RiderModel(rider);
    jet.add(model.group);
    scene.add(jet);
    const start = performance.now();
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let id = 0;
    const tick = (now: number) => {
      model.pose((now - start) / 1000, "cheer", camera.position);
      renderer.render(scene, camera);
      if (!still) id = requestAnimationFrame(tick);
    };
    id = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(id);
      model.dispose();
      jet.geometry.dispose();
      jet.material.dispose();
      renderer.dispose();
    };
  }, [rider, plane, body, accent]);
  return (
    <canvas
      ref={canvas}
      width={340}
      height={220}
      role="img"
      aria-label="Your cartoon rider"
      className="aspect-[34/22] w-full rounded-xl bg-[linear-gradient(#5fa8e6,#cfe8fb)]"
    />
  );
}
