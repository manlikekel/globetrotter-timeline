import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  CalendarArrowDown,
  Download,
  Play,
  Plus,
  Square,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { AppHeader } from "@/components/AppHeader";
import { ExportDialog, ResultDialog } from "@/components/ExportDialog";
import { PlacePicker } from "@/components/PlacePicker";
import { StopMedia } from "@/components/StopMedia";
import { StylePanel } from "@/components/StylePanel";
import { Progress } from "@/components/ui/progress";
import type { TripGlobeHandle } from "@/components/TripGlobe";
import { useTripStudio } from "@/hooks/use-trip-studio";
import { supabase } from "@/integrations/supabase/client";
import type { VideoFormat } from "@/lib/globe/encode";
import { filmOf } from "@/lib/globe/film";
import { flagUrl } from "@/lib/globe/flags";
import { countries, locate, relocate, statesOf } from "@/lib/places";
import {
  formatKm,
  inDateOrder,
  isValidDate,
  placeName,
  sortByDate,
  tripStats,
  type Stop,
} from "@/lib/trip";
import { tripQuery } from "@/lib/trips-api";

const TripGlobe = lazy(() => import("@/components/TripGlobe"));
const countryOptions = countries.map((c) => ({
  code: c.isoCode,
  name: c.name,
  flag: flagUrl(c.isoCode),
}));

export const Route = createFileRoute("/_authenticated/trips/$tripId")({
  head: () => ({
    meta: [
      { title: "Trip — Flightpath" },
      { name: "description", content: "Plan and fly your trip on a 3D globe." },
      { property: "og:title", content: "Trip — Flightpath" },
      { property: "og:description", content: "Plan and fly your trip on a 3D globe." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(tripQuery(params.tripId)),
  errorComponent: TripMissing,
  component: TripPage,
});

function TripMissing({ reset }: { reset: () => void }) {
  return (
    <main className="globe-bg grid min-h-screen place-items-center px-6 text-center">
      <div>
        <h1 className="font-display text-5xl">This trip didn't open</h1>
        <p className="mt-3 text-muted-foreground">
          It may have been deleted, or your connection dropped.
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <button className="btn-ghost" onClick={reset}>
            Try again
          </button>
          <Link to="/trips" className="btn-primary">
            All trips
          </Link>
        </div>
      </div>
    </main>
  );
}

type Busy = null | { kind: "playing" } | { kind: "cover" } | { kind: "exporting"; done: number };

function TripPage() {
  const { tripId } = Route.useParams();
  // Remounts when moving between trips so half-filled forms never carry over.
  return <Trip key={tripId} tripId={tripId} />;
}

function Trip({ tripId }: { tripId: string }) {
  const { data } = useSuspenseQuery(tripQuery(tripId));
  const { trip } = data;
  const stops = useMemo(() => data.stops.map(relocate), [data.stops]);
  const stats = useMemo(() => tripStats(stops), [stops]);
  const qc = useQueryClient();
  const refresh = async () => {
    await qc.invalidateQueries({ queryKey: ["trip", tripId] });
    void qc.invalidateQueries({ queryKey: ["trips"] });
  };

  const [cc, setCc] = useState("");
  const [sc, setSc] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [choosing, setChoosing] = useState(false);
  const [result, setResult] = useState<File | null>(null);
  const [tab, setTab] = useState<"stops" | "style">("stops");
  const kit = useTripStudio(tripId);
  const { studio, media, song } = kit;
  const seconds = useMemo(
    () => filmOf(stops, studio, media, song).duration,
    [stops, studio, media, song],
  );
  const globe = useRef<TripGlobeHandle>(null);
  const cancel = useRef<AbortController | null>(null);

  const states = useMemo(() => statesOf(cc), [cc]);
  const stateOptions = useMemo(
    () => states.map((s) => ({ code: s.isoCode, name: s.name })),
    [states],
  );
  const draft = useMemo(() => {
    const c = countries.find((x) => x.isoCode === cc);
    return c
      ? {
          ...locate(
            c,
            states.find((s) => s.isoCode === sc),
          ),
          country: c.name,
        }
      : null;
  }, [cc, sc, states]);

  /** Runs a change, reports failure, and always reloads so the list shows what was really saved. */
  const save = async (work: () => Promise<{ error: { message: string } | null }[]>) => {
    setSaving(true);
    try {
      const failed = (await work()).find((r) => r.error);
      if (failed?.error) toast.error(failed.error.message);
      await refresh();
      return !failed;
    } catch {
      toast.error("Couldn't save. Check your connection and try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };

  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    const c = countries.find((x) => x.isoCode === cc);
    if (!c || saving) return;
    if (!isValidDate(date)) {
      toast.error("Pick a full date for this stop.");
      return;
    }
    const s = states.find((x) => x.isoCode === sc);
    const ok = await save(async () => [
      await supabase.from("stops").insert({
        trip_id: tripId,
        country: c.name,
        state: s?.name ?? "",
        label: s ? `${s.name}, ${c.isoCode}` : c.name,
        ...locate(c, s),
        date,
        position: Math.max(-1, ...stops.map((x) => x.position)) + 1,
      }),
    ]);
    if (ok) {
      setCc("");
      setSc("");
      setDate("");
    }
  };
  const updateDate = async (s: Stop, input: HTMLInputElement) => {
    if (input.value === s.date) return;
    if (!isValidDate(input.value)) {
      input.value = s.date;
      return;
    }
    const next = input.value;
    if (
      await save(async () => [await supabase.from("stops").update({ date: next }).eq("id", s.id)])
    )
      toast.success("Date updated");
  };
  const remove = async (s: Stop) => {
    if (!(await save(async () => [await supabase.from("stops").delete().eq("id", s.id)]))) return;
    const { id, country, state, label, lat, lng, date: when, position } = s;
    toast(`${placeName(s)} removed`, {
      action: {
        label: "Undo",
        onClick: () =>
          void save(async () => [
            await supabase.from("stops").insert({
              id,
              trip_id: tripId,
              country,
              state,
              label,
              lat,
              lng,
              date: when,
              position,
            }),
          ]),
      },
    });
  };
  const reorder = (next: Stop[]) => {
    const moved = next.flatMap((s, i) => (s.position === i ? [] : [{ id: s.id, position: i }]));
    // Show the new order at once; save() reloads the real one if anything fails.
    qc.setQueryData(tripQuery(tripId).queryKey, {
      trip,
      stops: next.map((s, i) => ({ ...s, position: i })),
    });
    return save(() =>
      Promise.all(
        moved.map(async ({ id, position }) =>
          supabase.from("stops").update({ position }).eq("id", id),
        ),
      ),
    );
  };
  const shift = (i: number, by: 1 | -1) => {
    const next = [...stops];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    void reorder(next);
  };
  const rename = async (input: HTMLInputElement) => {
    const name = input.value.trim();
    if (!name) input.value = trip.name;
    if (!name || name === trip.name) return;
    await save(async () => [await supabase.from("trips").update({ name }).eq("id", tripId)]);
  };

  const replay = async () => {
    setBusy({ kind: "playing" });
    await globe.current?.play();
    setBusy(null);
  };
  const fileName = (format: VideoFormat, ending: string) => {
    const safe = trip.name.replace(/[\\/:*?"<>|]+/g, " ").trim() || "My trip";
    return `${safe} - ${format.name.toLowerCase()}.${ending}`;
  };
  const exportCover = async (format: VideoFormat) => {
    setChoosing(false);
    if (!globe.current) return;
    setBusy({ kind: "cover" });
    try {
      const blob = await globe.current.exportCover(format);
      setResult(new File([blob], fileName(format, "jpg"), { type: blob.type }));
    } catch (e) {
      console.error(e);
      toast.error("The picture couldn't be created. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  const exportVideo = async (format: VideoFormat) => {
    setChoosing(false);
    if (!globe.current) return;
    const job = new AbortController();
    cancel.current = job;
    setBusy({ kind: "exporting", done: 0 });
    try {
      let shown = -1;
      const blob = await globe.current.exportVideo(
        format,
        (done) => {
          const pct = Math.floor(done * 100);
          if (pct === shown) return;
          shown = pct;
          setBusy({ kind: "exporting", done: pct });
        },
        job.signal,
      );
      setResult(
        new File([blob], fileName(format, blob.type.includes("mp4") ? "mp4" : "webm"), {
          type: blob.type,
        }),
      );
    } catch (e) {
      if (!job.signal.aborted) {
        console.error(e);
        toast.error(
          e instanceof Error ? e.message : "The video couldn't be created. Please try again.",
        );
      }
    } finally {
      cancel.current = null;
      setBusy(null);
    }
  };

  return (
    <div className="flex h-dvh flex-col">
      <AppHeader>
        <Link to="/trips" className="icon-btn" aria-label="All trips">
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </AppHeader>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="globe-bg relative h-[48dvh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
          <Suspense fallback={null}>
            <TripGlobe
              ref={globe}
              title={trip.name}
              stops={stops}
              draft={draft}
              studio={studio}
              media={media}
              song={song}
            />
          </Suspense>
          {busy?.kind === "exporting" && (
            <div className="glass absolute left-1/2 top-4 w-72 max-w-[90%] -translate-x-1/2 rounded-2xl px-4 py-3 text-sm">
              <div className="flex items-center justify-between">
                <span role="status">Creating your video… {busy.done}%</span>
                <button
                  className="icon-btn -mr-2"
                  aria-label="Cancel export"
                  onClick={() => cancel.current?.abort()}
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <Progress value={busy.done} className="mt-1" aria-label="Export progress" />
              <p className="mt-2 text-xs text-muted-foreground">
                Keep this tab open until it finishes.
              </p>
            </div>
          )}
          {stops.length > 1 && busy?.kind !== "exporting" && busy?.kind !== "cover" && (
            <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 whitespace-nowrap">
              {busy ? (
                <button
                  className="btn-ghost glass flex items-center gap-2"
                  onClick={() => globe.current?.stop()}
                >
                  <Square className="h-4 w-4" /> Stop
                </button>
              ) : (
                <>
                  <button className="btn-ghost glass flex items-center gap-2" onClick={replay}>
                    <Play className="h-4 w-4" /> Replay
                  </button>
                  <button
                    className="btn-primary flex items-center gap-2"
                    onClick={() => setChoosing(true)}
                  >
                    <Download className="h-4 w-4" /> Export
                  </button>
                </>
              )}
            </div>
          )}
        </section>
        <aside className="min-h-0 flex-1 overflow-y-auto p-4 lg:order-1 lg:w-[400px] lg:flex-none lg:border-r">
          <fieldset disabled={!!busy} className="min-w-0 disabled:opacity-60">
            <input
              defaultValue={trip.name}
              key={trip.name}
              maxLength={80}
              aria-label="Trip name"
              onBlur={(e) => void rename(e.target)}
              onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
              className="w-full rounded bg-transparent font-display text-4xl outline-none focus-visible:bg-secondary"
            />
            {stops.length > 1 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {stats.stops} stops · {stats.countries}{" "}
                {stats.countries === 1 ? "country" : "countries"} · {formatKm(stats.km)}
              </p>
            )}
            <div role="tablist" aria-label="Trip editor" className="mt-4 flex gap-5 border-b">
              {(["stops", "style"] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  role="tab"
                  aria-selected={tab === t}
                  onClick={() => setTab(t)}
                  className={`-mb-px border-b-2 pb-2 text-sm font-semibold ${tab === t ? "border-primary" : "border-transparent text-muted-foreground"}`}
                >
                  {t === "stops" ? "Stops" : "Video style"}
                </button>
              ))}
            </div>
            {tab === "style" && <StylePanel stops={stops} kit={kit} />}
            {tab === "stops" && (
              <>
                <form onSubmit={add} className="mt-4 space-y-2 rounded-2xl border bg-card p-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                    {stops.length ? "Next stop" : "Starting point"}
                  </div>
                  <PlacePicker
                    label="Country"
                    placeholder="Choose a country"
                    options={countryOptions}
                    value={cc}
                    clearLabel="Clear country"
                    onChange={(v) => {
                      setCc(v);
                      setSc("");
                    }}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <PlacePicker
                      label="State"
                      placeholder={cc && !states.length ? "No states" : "State (optional)"}
                      options={stateOptions}
                      value={sc}
                      onChange={setSc}
                      disabled={!states.length}
                      clearLabel="Whole country"
                    />
                    <input
                      type="date"
                      className="field"
                      value={date}
                      min="1900-01-01"
                      max="2199-12-31"
                      onChange={(e) => setDate(e.target.value)}
                      aria-label="Date"
                    />
                  </div>
                  <button
                    className="btn-primary flex w-full items-center justify-center gap-2"
                    disabled={!cc || !date || saving}
                  >
                    <Plus className="h-4 w-4" /> {stops.length ? "Add stop" : "Add first stop"}
                  </button>
                </form>
                {!inDateOrder(stops) && (
                  <button
                    className="btn-ghost mt-3 flex w-full items-center justify-center gap-2"
                    disabled={saving}
                    onClick={() => void reorder(sortByDate(stops))}
                  >
                    <CalendarArrowDown className="h-4 w-4" /> Sort stops by date
                  </button>
                )}
                <ol className="mt-5 space-y-2">
                  {stops.map((s, i) => (
                    <li key={s.id} className="rounded-xl border bg-card py-2 pl-3 pr-1">
                      <div className="flex items-center gap-2">
                        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary text-xs font-bold text-primary-foreground">
                          {i + 1}
                        </span>
                        <div className="min-w-0 flex-1">
                          <button
                            type="button"
                            onClick={() => globe.current?.focus(s)}
                            className="block max-w-full truncate text-left text-sm font-semibold hover:text-primary"
                            title={s.state ? `${s.state}, ${s.country}` : s.country}
                          >
                            {s.state ? `${s.state}, ${s.country}` : s.country}
                          </button>
                          <input
                            type="date"
                            defaultValue={s.date}
                            key={s.date}
                            min="1900-01-01"
                            max="2199-12-31"
                            onBlur={(e) => void updateDate(s, e.target)}
                            onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                            className="date-inline"
                            aria-label={`Date for ${s.label}`}
                          />
                        </div>
                        <div className="flex shrink-0">
                          <button
                            type="button"
                            onClick={() => shift(i, -1)}
                            disabled={!i || saving}
                            className="icon-btn !w-8 disabled:opacity-25"
                            aria-label={`Move ${s.label} earlier`}
                          >
                            <ArrowUp className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => shift(i, 1)}
                            disabled={i === stops.length - 1 || saving}
                            className="icon-btn !w-8 disabled:opacity-25"
                            aria-label={`Move ${s.label} later`}
                          >
                            <ArrowDown className="h-4 w-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void remove(s)}
                            disabled={saving}
                            className="icon-btn !w-8"
                            aria-label={`Delete ${s.label}`}
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </div>
                      <StopMedia
                        name={placeName(s)}
                        items={media.filter((m) => m.stopId === s.id)}
                        busy={kit.adding === s.id}
                        onAdd={(files) => void kit.addMedia(s.id, files)}
                        onRemove={kit.removeMedia}
                      />
                    </li>
                  ))}
                </ol>
                {!stops.length && (
                  <p className="mt-6 text-center text-sm text-muted-foreground">
                    Add where your journey began.
                  </p>
                )}
              </>
            )}
          </fieldset>
        </aside>
      </div>
      <ExportDialog
        open={choosing}
        onOpenChange={setChoosing}
        seconds={seconds}
        onVideo={(f) => void exportVideo(f)}
        onCover={(f) => void exportCover(f)}
      />
      <ResultDialog file={result} onClose={() => setResult(null)} />
    </div>
  );
}
