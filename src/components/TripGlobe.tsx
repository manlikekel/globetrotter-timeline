import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from "react";
import Globe, { type GlobeMethods } from "react-globe.gl";
import * as THREE from "three";
import { lerpGreatCircle, type Stop } from "@/lib/trip";

export type TripGlobeHandle = { play: (record: boolean) => Promise<Blob | null> };

function planeSprite() {
  const c = document.createElement("canvas"); c.width = c.height = 128;
  const g = c.getContext("2d")!; g.font = "100px serif"; g.textAlign = "center"; g.textBaseline = "middle";
  g.fillText("✈️", 64, 70);
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), depthTest: false }));
  s.scale.set(8, 8, 1); return s;
}

const TripGlobe = forwardRef<TripGlobeHandle, { stops: Stop[]; width: number; height: number }>(({ stops, width, height }, ref) => {
  const g = useRef<GlobeMethods | undefined>(undefined);
  const [plane, setPlane] = useState<{ lat: number; lng: number } | null>(null);
  const sprite = useMemo(() => planeSprite(), []);
  const playing = useRef(false);

  useEffect(() => {
    const c = g.current?.controls(); if (c) { c.autoRotate = true; c.autoRotateSpeed = 0.6; }
  }, []);
  const prevLen = useRef(-1);
  useEffect(() => {
    const prev = prevLen.current; prevLen.current = stops.length;
    const last = stops[stops.length - 1];
    if (!last || playing.current) { if (!last) setPlane(null); return; }
    const before = stops[stops.length - 2];
    if (prev === -1 || stops.length <= prev || !before) { g.current?.pointOfView({ lat: last.lat, lng: last.lng, altitude: 2 }, 1500); setPlane(last); return; }
    fly(before, last, 2500);
  }, [stops]); // eslint-disable-line

  function fly(a: Stop, b: Stop, ms: number) {
    return new Promise<void>((res) => {
      const c = g.current?.controls(); if (c) c.autoRotate = false;
      const t0 = performance.now();
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const e = t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
        const p = lerpGreatCircle(a, b, e);
        setPlane(p);
        g.current?.pointOfView({ ...p, altitude: 2 + Math.sin(Math.PI * e) * 0.8 }, 0);
        if (t < 1) requestAnimationFrame(step); else { if (c) c.autoRotate = true; res(); }
      };
      requestAnimationFrame(step);
    });
  }

  useImperativeHandle(ref, () => ({
    async play(record) {
      if (!stops.length) return null;
      playing.current = true;
      let rec: MediaRecorder | null = null; const chunks: Blob[] = [];
      if (record) {
        const canvas = g.current!.renderer().domElement as HTMLCanvasElement;
        const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) => MediaRecorder.isTypeSupported(t));
        rec = new MediaRecorder(canvas.captureStream(30), type ? { mimeType: type } : undefined);
        rec.ondataavailable = (e) => e.data.size && chunks.push(e.data); rec.start();
      }
      g.current?.pointOfView({ lat: stops[0]!.lat, lng: stops[0]!.lng, altitude: 2 }, 1200);
      setPlane(stops[0]!);
      await new Promise((r) => setTimeout(r, 1500));
      for (let i = 1; i < stops.length; i++) { await fly(stops[i - 1]!, stops[i]!, 3000); await new Promise((r) => setTimeout(r, 600)); }
      playing.current = false;
      if (!rec) return null;
      await new Promise((r) => { rec!.onstop = r; rec!.stop(); });
      return new Blob(chunks, { type: rec.mimeType });
    },
  }));

  const arcs = stops.slice(1).map((s, i) => ({ startLat: stops[i]!.lat, startLng: stops[i]!.lng, endLat: s.lat, endLng: s.lng }));
  return (
    <Globe
      ref={g} width={width} height={height} backgroundColor="rgba(0,0,0,0)"
      rendererConfig={{ preserveDrawingBuffer: true, antialias: true }}
      globeImageUrl="https://unpkg.com/three-globe/example/img/earth-blue-marble.jpg"
      bumpImageUrl="https://unpkg.com/three-globe/example/img/earth-topology.png"
      atmosphereColor="#f4b860" atmosphereAltitude={0.18}
      pointsData={stops} pointLat="lat" pointLng="lng" pointColor={() => "#f4b860"} pointAltitude={0.02} pointRadius={0.5}
      labelsData={stops} labelLat="lat" labelLng="lng" labelText={(d) => (d as Stop).label} labelSize={1.2} labelColor={() => "#fff7e6"} labelDotRadius={0.4}
      arcsData={arcs} arcColor={() => ["#f4b860", "#ff7a59"]} arcDashLength={0.4} arcDashGap={0.2} arcDashAnimateTime={2500} arcStroke={0.6}
      objectsData={plane ? [plane] : []} objectLat="lat" objectLng="lng" objectAltitude={() => 0.08} objectThreeObject={() => sprite}
    />
  );
});
export default TripGlobe;
