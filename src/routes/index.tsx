import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Country, State } from "country-state-city";
import TripGlobe, { type TripGlobeHandle } from "@/components/TripGlobe";
import type { Stop } from "@/lib/trip";

export const Route = createFileRoute("/")({
  ssr: false,
  head: () => ({ meta: [
    { title: "Flightpath — Animate your travels on a 3D globe" },
    { name: "description", content: "Add the places you've traveled, watch a plane fly between them on a 3D globe, and export it as a video." },
    { property: "og:title", content: "Flightpath — Animate your travels" },
    { property: "og:description", content: "Map your trips on a spinning 3D globe and export a video." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary_large_image" },
  ] }),
  component: Index,
});

const countries = Country.getAllCountries();

function Index() {
  const [stops, setStops] = useState<Stop[]>([]);
  const [cc, setCc] = useState(""); const [sc, setSc] = useState(""); const [date, setDate] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 400, h: 400 });
  const box = useRef<HTMLDivElement>(null); const globe = useRef<TripGlobeHandle>(null);

  useEffect(() => { const s = localStorage.getItem("trip"); if (s) setStops(JSON.parse(s)); }, []);
  useEffect(() => { localStorage.setItem("trip", JSON.stringify(stops)); }, [stops]);
  useEffect(() => {
    const el = box.current!; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const states = cc ? State.getStatesOfCountry(cc) : [];
  const add = () => {
    const c = Country.getCountryByCode(cc); if (!c || !date) return;
    const s = states.find((x) => x.isoCode === sc);
    const lat = Number(s?.latitude ?? c.latitude), lng = Number(s?.longitude ?? c.longitude);
    setStops([...stops, { id: crypto.randomUUID(), country: c.name, state: s?.name ?? "", label: s ? `${s.name}, ${c.isoCode}` : c.name, lat, lng, date }]);
    setSc(""); setDate("");
  };
  const run = async (record: boolean) => {
    setBusy(record ? "Recording…" : "Playing…");
    const blob = await globe.current?.play(record);
    if (blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `my-travels.${blob.type.includes("mp4") ? "mp4" : "webm"}`; a.click(); }
    setBusy(null);
  };

  return (
    <main className="min-h-screen bg-background text-foreground lg:grid lg:grid-cols-[400px_1fr]">
      <section className="order-2 p-5 lg:order-1 lg:h-screen lg:overflow-y-auto">
        <h1 className="font-display text-4xl">Flightpath</h1>
        <p className="mt-1 text-sm text-muted-foreground">Log your journey. Watch it fly.</p>
        <div className="mt-6 space-y-3 rounded-xl border bg-card p-4">
          <select className="field" value={cc} onChange={(e) => { setCc(e.target.value); setSc(""); }}>
            <option value="">Select country</option>
            {countries.map((c) => <option key={c.isoCode} value={c.isoCode}>{c.flag} {c.name}</option>)}
          </select>
          <select className="field" value={sc} onChange={(e) => setSc(e.target.value)} disabled={!states.length}>
            <option value="">{states.length ? "Select state / region (optional)" : "No states"}</option>
            {states.map((s) => <option key={s.isoCode} value={s.isoCode}>{s.name}</option>)}
          </select>
          <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} />
          <button className="btn-primary w-full" disabled={!cc || !date} onClick={add}>
            {stops.length ? "Add waypoint & fly" : "Add first location"}
          </button>
        </div>
        <ol className="mt-6 space-y-2">
          {stops.map((s, i) => (
            <li key={s.id} className="flex items-center gap-3 rounded-lg border bg-card px-3 py-2">
              <span className="grid h-7 w-7 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
              <div className="flex-1"><div className="text-sm font-medium">{s.label}</div><div className="text-xs text-muted-foreground">{s.date}</div></div>
              <button className="text-xs text-muted-foreground hover:text-destructive" onClick={() => setStops(stops.filter((x) => x.id !== s.id))}>Remove</button>
            </li>
          ))}
        </ol>
        {stops.length > 1 && (
          <div className="mt-6 grid grid-cols-2 gap-2">
            <button className="btn-ghost" disabled={!!busy} onClick={() => run(false)}>▶ Replay trip</button>
            <button className="btn-primary" disabled={!!busy} onClick={() => run(true)}>● Export video</button>
          </div>
        )}
        {busy && <p className="mt-3 text-sm text-primary">{busy}</p>}
      </section>
      <section ref={box} className="globe-bg order-1 h-[55vh] lg:order-2 lg:h-screen">
        <TripGlobe ref={globe} stops={stops} width={size.w} height={size.h} />
      </section>
    </main>
  );
}
