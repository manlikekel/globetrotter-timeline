import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Country, State } from "country-state-city";
import { ArrowLeft, Download, Play, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { tripQuery } from "@/lib/trips-api";
import type { TripGlobeHandle } from "@/components/TripGlobe";
import { AppHeader } from "@/components/AppHeader";

const TripGlobe = lazy(() => import("@/components/TripGlobe"));
const countries = Country.getAllCountries();

export const Route = createFileRoute("/_authenticated/trips/$tripId")({
  head: () => ({ meta: [
    { title: "Trip — Flightpath" }, { name: "description", content: "Plan and fly your trip on a 3D globe." },
    { property: "og:title", content: "Trip — Flightpath" }, { property: "og:description", content: "Plan and fly your trip on a 3D globe." },
    { property: "og:type", content: "website" }, { name: "twitter:card", content: "summary" },
  ] }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(tripQuery(params.tripId)),
  component: TripPage,
});

function TripPage() {
  const { tripId } = Route.useParams();
  const { data } = useSuspenseQuery(tripQuery(tripId));
  const { trip, stops } = data;
  const qc = useQueryClient();
  const refresh = () => qc.invalidateQueries({ queryKey: ["trip", tripId] }).then(() => qc.invalidateQueries({ queryKey: ["trips"] }));
  const [cc, setCc] = useState(""); const [sc, setSc] = useState(""); const [date, setDate] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 400, h: 400 });
  const box = useRef<HTMLDivElement>(null); const globe = useRef<TripGlobeHandle>(null);

  useEffect(() => {
    const el = box.current!; const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const states = cc ? State.getStatesOfCountry(cc) : [];
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = Country.getCountryByCode(cc); if (!c || !date) return;
    const s = states.find((x) => x.isoCode === sc);
    const { error } = await supabase.from("stops").insert({
      trip_id: tripId, country: c.name, state: s?.name ?? "", label: s ? `${s.name}, ${c.isoCode}` : c.name,
      lat: Number(s?.latitude ?? c.latitude), lng: Number(s?.longitude ?? c.longitude), date,
      position: (stops.at(-1)?.position ?? -1) + 1,
    });
    if (error) return toast.error(error.message);
    setSc(""); setDate(""); refresh();
  };
  const updateDate = async (id: string, d: string) => {
    if (!d) return;
    const { error } = await supabase.from("stops").update({ date: d }).eq("id", id);
    if (error) toast.error(error.message); else { toast.success("Date updated"); refresh(); }
  };
  const remove = async (id: string) => {
    const { error } = await supabase.from("stops").delete().eq("id", id);
    if (error) toast.error(error.message); else refresh();
  };
  const rename = async (name: string) => {
    if (!name.trim() || name === trip.name) return;
    await supabase.from("trips").update({ name: name.trim() }).eq("id", tripId); refresh();
  };
  const run = async (record: boolean) => {
    setBusy(record ? "Recording your trip…" : "Flying…");
    const blob = await globe.current?.play(record);
    if (blob) { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = `${trip.name}.${blob.type.includes("mp4") ? "mp4" : "webm"}`; a.click(); toast.success("Video downloaded"); }
    setBusy(null);
  };

  return (
    <div className="flex h-screen flex-col">
      <AppHeader>
        <Link to="/trips" className="icon-btn" aria-label="All trips"><ArrowLeft className="h-4 w-4" /></Link>
      </AppHeader>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section ref={box} className="globe-bg relative h-[45vh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
          <Suspense fallback={null}><TripGlobe ref={globe} stops={stops} width={size.w} height={size.h} /></Suspense>
          {busy && <div className="glass absolute left-1/2 top-4 -translate-x-1/2 rounded-full px-4 py-1.5 text-sm text-primary">{busy}</div>}
          {stops.length > 1 && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2">
              <button className="btn-ghost glass flex items-center gap-2" disabled={!!busy} onClick={() => run(false)}><Play className="h-4 w-4" /> Replay</button>
              <button className="btn-primary flex items-center gap-2" disabled={!!busy} onClick={() => run(true)}><Download className="h-4 w-4" /> Export video</button>
            </div>
          )}
        </section>
        <aside className="min-h-0 flex-1 overflow-y-auto p-4 lg:order-1 lg:w-[400px] lg:flex-none lg:border-r">
          <input defaultValue={trip.name} key={trip.name} onBlur={(e) => rename(e.target.value)} className="w-full bg-transparent font-display text-4xl outline-none" aria-label="Trip name" />
          <form onSubmit={add} className="mt-4 space-y-2 rounded-2xl border bg-card p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">{stops.length ? "Next stop" : "Starting point"}</div>
            <select className="field" value={cc} onChange={(e) => { setCc(e.target.value); setSc(""); }}>
              <option value="">Country</option>
              {countries.map((c) => <option key={c.isoCode} value={c.isoCode}>{c.flag} {c.name}</option>)}
            </select>
            <div className="grid grid-cols-2 gap-2">
              <select className="field" value={sc} onChange={(e) => setSc(e.target.value)} disabled={!states.length}>
                <option value="">{states.length ? "State (optional)" : "—"}</option>
                {states.map((s) => <option key={s.isoCode} value={s.isoCode}>{s.name}</option>)}
              </select>
              <input type="date" className="field" value={date} onChange={(e) => setDate(e.target.value)} aria-label="Date" />
            </div>
            <button className="btn-primary flex w-full items-center justify-center gap-2" disabled={!cc || !date}><Plus className="h-4 w-4" /> {stops.length ? "Add & fly there" : "Add first stop"}</button>
          </form>
          <ol className="relative mt-5 space-y-2">
            {stops.map((s, i) => (
              <li key={s.id} className="flex items-center gap-3 rounded-xl border bg-card px-3 py-2">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold">{s.label}</div>
                  <input type="date" defaultValue={s.date} key={s.date} onChange={(e) => updateDate(s.id, e.target.value)} className="date-inline" aria-label={`Date for ${s.label}`} />
                </div>
                <button onClick={() => remove(s.id)} className="icon-btn" aria-label={`Delete ${s.label}`}><Trash2 className="h-4 w-4" /></button>
              </li>
            ))}
          </ol>
          {!stops.length && <p className="mt-6 text-center text-sm text-muted-foreground">Add where your journey began.</p>}
        </aside>
      </div>
    </div>
  );
}
