import { useMemo, useRef, useState, type ReactNode } from "react";
import { ArrowDown, ArrowUp, CalendarArrowDown, Cloud, CloudOff, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { FilmStage, type FilmStageHandle } from "@/components/FilmStage";
import { PlacePicker } from "@/components/PlacePicker";
import { ShareButton } from "@/components/ShareButton";
import { StopMedia } from "@/components/StopMedia";
import { StylePanel } from "@/components/StylePanel";
import { useTripStudio } from "@/hooks/use-trip-studio";
import { useCities } from "@/lib/cities";
import { flagUrl } from "@/lib/globe/flags";
import { countries, labelWith, locate, makeLabel, prepareStops, statesOf } from "@/lib/places";
import {
  formatKm,
  inDateOrder,
  isValidDate,
  placeName,
  regionOf,
  sortByDate,
  tripStats,
  type Stop,
  type Transport,
} from "@/lib/trip";
import { toRow, type TripStore } from "@/lib/trip-store";

const countryOptions = countries.map((c) => ({
  code: c.isoCode,
  name: c.name,
  flag: flagUrl(c.isoCode),
}));
const RIDES: { id: Transport; name: string }[] = [
  { id: "plane", name: "by plane" },
  { id: "car", name: "by car" },
  { id: "train", name: "by train" },
  { id: "boat", name: "by boat" },
];
const whole = (s: Stop) => [placeName(s), regionOf(s)].filter(Boolean).join(", ");

/** Everything for building a trip: used for saved trips and for trying the app before signing up. */
export function TripEditor({
  id,
  name,
  rows,
  store,
  synced = false,
  notice,
}: {
  id: string;
  name: string;
  rows: Stop[];
  store: TripStore;
  /** Copies photos and style to the traveller's account. */
  synced?: boolean;
  notice?: ReactNode;
}) {
  const stops = useMemo(() => prepareStops(rows), [rows]);
  const stats = useMemo(() => tripStats(stops), [stops]);
  const kit = useTripStudio(id, { synced });
  const { studio, media, song } = kit;
  const stage = useRef<FilmStageHandle>(null);
  const [cc, setCc] = useState("");
  const [sc, setSc] = useState("");
  const [cityId, setCityId] = useState("");
  const [date, setDate] = useState("");
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<"stops" | "style">("stops");

  const country = countries.find((c) => c.isoCode === cc);
  const states = useMemo(() => statesOf(cc), [cc]);
  const stateOptions = useMemo(
    () => states.map((s) => ({ code: s.isoCode, name: s.name })),
    [states],
  );
  const cities = useCities(cc);
  const cityOptions = useMemo(() => {
    const names = new Map(states.map((s) => [s.isoCode, s.name]));
    return (cities ?? [])
      .filter((c) => !sc || c.state === sc)
      .map((c) => ({ code: c.id, name: c.name, ...(sc ? {} : { hint: names.get(c.state) ?? "" }) }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [cities, sc, states]);
  const city = cities?.find((c) => c.id === cityId);
  const state = states.find((s) => s.isoCode === sc);
  const draft = useMemo(() => {
    if (!country) return null;
    const at = city ? { lat: city.lat, lng: city.lng } : locate(country, state);
    return { ...at, country: country.name };
  }, [country, state, city]);

  const save = async (work: () => Promise<void>) => {
    setSaving(true);
    try {
      await work();
      return true;
    } catch (e) {
      const why = e instanceof Error && !/fetch/i.test(e.message) ? e.message : "";
      toast.error(why || "Couldn't save. Check your connection and try again.");
      return false;
    } finally {
      setSaving(false);
    }
  };
  const add = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!country || !draft || saving) return;
    if (!isValidDate(date)) {
      toast.error("Pick a full date for this stop.");
      return;
    }
    const ok = await save(() =>
      store.add({
        id: crypto.randomUUID(),
        country: country.name,
        state: state?.name ?? "",
        label: makeLabel({
          country: country.name,
          code: country.isoCode,
          state: state?.name,
          city: city?.name,
        }),
        lat: draft.lat,
        lng: draft.lng,
        date,
        position: Math.max(-1, ...stops.map((x) => x.position)) + 1,
      }),
    );
    if (!ok) return;
    setCc("");
    setSc("");
    setCityId("");
    setDate("");
  };
  const updateDate = async (s: Stop, input: HTMLInputElement) => {
    const next = input.value;
    if (next === s.date) return;
    if (!isValidDate(next)) {
      input.value = s.date;
      return;
    }
    if (await save(() => store.update(s.id, { date: next }))) toast.success("Date updated");
  };
  const changeRide = (s: Stop, by: Transport) =>
    save(() => store.update(s.id, { label: labelWith(s, by) }));
  const remove = async (s: Stop) => {
    if (!(await save(() => store.remove(s.id)))) return;
    toast(`${placeName(s)} removed`, {
      action: { label: "Undo", onClick: () => void save(() => store.add(toRow(s))) },
    });
  };
  const shift = (i: number, by: 1 | -1) => {
    const next = [...stops];
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    void save(() => store.order(next));
  };
  const rename = async (input: HTMLInputElement) => {
    const next = input.value.trim();
    if (!next) input.value = name;
    if (next && next !== name) await save(() => store.rename(next));
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section className="globe-bg relative h-[48dvh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
        <FilmStage
          ref={stage}
          title={name}
          stops={stops}
          draft={draft}
          studio={studio}
          media={media}
          song={song}
          onBusy={setBusy}
          actions={<ShareButton trip={{ name, stops, studio }} />}
        />
      </section>
      <aside className="min-h-0 flex-1 overflow-y-auto p-4 lg:order-1 lg:w-[400px] lg:flex-none lg:border-r">
        {notice}
        <fieldset disabled={busy} className="min-w-0 disabled:opacity-60">
          <input
            defaultValue={name}
            key={name}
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
                    setCityId("");
                  }}
                />
                <div className="grid grid-cols-2 gap-2">
                  <PlacePicker
                    label="State"
                    placeholder={cc && !states.length ? "No states" : "State (optional)"}
                    options={stateOptions}
                    value={sc}
                    onChange={(v) => {
                      setSc(v);
                      setCityId("");
                    }}
                    disabled={!states.length}
                    clearLabel="Whole country"
                  />
                  <PlacePicker
                    label="City"
                    placeholder={cc && !cities ? "Loading…" : "City (optional)"}
                    options={cityOptions}
                    value={cityId}
                    onChange={(v) => {
                      setCityId(v);
                      // A city settles which state it's in.
                      if (v) setSc(v.slice(0, v.indexOf("/")));
                    }}
                    disabled={!cityOptions.length}
                    clearLabel="No city"
                  />
                </div>
                <input
                  type="date"
                  className="field"
                  value={date}
                  min="1900-01-01"
                  max="2199-12-31"
                  onChange={(e) => setDate(e.target.value)}
                  aria-label="Date"
                />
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
                  onClick={() => void save(() => store.order(sortByDate(stops)))}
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
                          onClick={() => stage.current?.focus(s)}
                          className="block max-w-full truncate text-left text-sm font-semibold hover:text-primary"
                          title={whole(s)}
                        >
                          {whole(s)}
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
                          aria-label={`Date for ${placeName(s)}`}
                        />
                        {i > 0 && (
                          <select
                            value={s.by ?? "plane"}
                            disabled={saving}
                            onChange={(e) => void changeRide(s, e.target.value as Transport)}
                            className="date-inline ml-1"
                            aria-label={`How you got to ${placeName(s)}`}
                          >
                            {RIDES.map((r) => (
                              <option key={r.id} value={r.id}>
                                {r.name}
                              </option>
                            ))}
                          </select>
                        )}
                      </div>
                      <div className="flex shrink-0">
                        <button
                          type="button"
                          onClick={() => shift(i, -1)}
                          disabled={!i || saving}
                          className="icon-btn !w-8 disabled:opacity-25"
                          aria-label={`Move ${placeName(s)} earlier`}
                        >
                          <ArrowUp className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => shift(i, 1)}
                          disabled={i === stops.length - 1 || saving}
                          className="icon-btn !w-8 disabled:opacity-25"
                          aria-label={`Move ${placeName(s)} later`}
                        >
                          <ArrowDown className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void remove(s)}
                          disabled={saving}
                          className="icon-btn !w-8"
                          aria-label={`Delete ${placeName(s)}`}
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
              {synced && media.length > 0 && kit.backedUp !== null && (
                <p className="mt-4 flex items-center gap-2 text-xs text-muted-foreground">
                  {kit.backedUp ? <Cloud className="h-4 w-4" /> : <CloudOff className="h-4 w-4" />}
                  {kit.backedUp
                    ? "Photos are saved to your account and show on all your devices."
                    : "Some photos are only on this device for now."}
                </p>
              )}
            </>
          )}
        </fieldset>
      </aside>
    </div>
  );
}
