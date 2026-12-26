import { Music, Plane, X } from "lucide-react";
import { lazy, Suspense, type ReactNode } from "react";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import type { useTripStudio } from "@/hooks/use-trip-studio";
import { suggestHook } from "@/lib/globe/show";
import { MOODS, PLANES, SKINS, type Opening, type Rider } from "@/lib/studio";
import type { Stop } from "@/lib/trip";

const RiderPreview = lazy(() => import("@/components/RiderPreview"));

const OPENINGS: { id: Opening; name: string }[] = [
  { id: "hook", name: "Mid-flight" },
  { id: "ticket", name: "Boarding pass" },
  { id: "title", name: "Title" },
];
const CUTS = [
  { id: "full", name: "Full story" },
  { id: "quick", name: "Quick, about 15 s" },
] as const;

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-3 rounded-2xl border bg-card p-3">
      <h2 className="text-sm font-semibold">{title}</h2>
      {children}
    </section>
  );
}
function Choice<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { id: T; name: string }[];
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex gap-1 rounded-lg bg-secondary p-1">
      {options.map((o) => (
        <button
          key={o.id}
          type="button"
          role="radio"
          aria-checked={o.id === value}
          onClick={() => onChange(o.id)}
          className={`flex-1 rounded-md px-2 py-2 text-sm ${o.id === value ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground hover:text-foreground"}`}
        >
          {o.name}
        </button>
      ))}
    </div>
  );
}
function Toggle({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-3 text-sm">
      <span>
        {label}
        {hint && <span className="block text-xs text-muted-foreground">{hint}</span>}
      </span>
      <Switch checked={on} onCheckedChange={onChange} />
    </label>
  );
}
function Field({
  label,
  ...props
}: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="block text-xs text-muted-foreground">
      {label}
      <input className="field mt-1 text-foreground" {...props} />
    </label>
  );
}
const HAIR = { low: "Low cut", afro: "Afro", locs: "Locs", long: "Long", bald: "Bald" };
const BEARD = { none: "None", moustache: "Moustache", goatee: "Goatee", full: "Full beard" };
const EYES = { none: "None", glasses: "Glasses", shades: "Sunglasses", goggles: "Goggles, up" };
const HATS = { none: "None", headset: "Pilot headset", cap: "Cap", helmet: "Helmet" };
function Pick<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: Record<T, string>;
  value: T;
  onChange: (id: T) => void;
}) {
  return (
    <label className="block text-xs text-muted-foreground">
      {label}
      <select
        className="field mt-1 text-foreground"
        value={value}
        onChange={(e) => onChange(e.target.value as T)}
      >
        {(Object.entries(options) as [T, string][]).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}
/** Ready-made captions, dated from the trip itself. */
function captionIdeas(stops: Stop[]) {
  const year = stops
    .map((s) => s.date.slice(0, 4))
    .sort()
    .at(-1);
  return [
    ...(year ? [`${year} in a nutshell`] : []),
    "POV: you said yes to every trip",
    "Catch me if you can",
  ];
}
const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function StylePanel({
  stops,
  kit,
  caption = "",
}: {
  stops: Stop[];
  /** Used when the traveller leaves the intro caption empty. */
  caption?: string;
  kit: ReturnType<typeof useTripStudio>;
}) {
  const { studio, change, song } = kit;
  const { rider } = studio;
  const ride = (patch: Partial<Rider>) => change({ rider: { ...rider, ...patch } });
  return (
    <div className="mt-4 space-y-3">
      <Section title="Opening">
        <Choice
          label="Opening"
          options={OPENINGS}
          value={studio.opening}
          onChange={(opening) => change({ opening })}
        />
        <Field
          label="Intro caption"
          maxLength={90}
          placeholder={caption || suggestHook(stops)}
          value={studio.hook}
          onChange={(e) => change({ hook: e.target.value })}
        />
        <div className="flex flex-wrap gap-1.5">
          {captionIdeas(stops).map((idea) => (
            <button
              key={idea}
              type="button"
              onClick={() => change({ hook: idea })}
              className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:text-foreground"
            >
              {idea}
            </button>
          ))}
        </div>
        <Field
          label="Name on the boarding pass"
          maxLength={40}
          placeholder="The traveller"
          autoComplete="name"
          value={studio.traveller}
          onChange={(e) => change({ traveller: e.target.value })}
        />
        <Choice
          label="Length"
          options={CUTS}
          value={studio.cut}
          onChange={(cut) => change({ cut })}
        />
      </Section>

      <Section title="You on the plane">
        <Toggle
          label="Ride the plane"
          hint="A cartoon you, steering it like a motorbike"
          on={rider.on}
          onChange={(on) => ride({ on })}
        />
        {rider.on && (
          <>
            <Suspense fallback={<div className="aspect-[34/22] w-full rounded-xl bg-secondary" />}>
              <RiderPreview studio={studio} />
            </Suspense>
            <div role="radiogroup" aria-label="Skin" className="flex gap-2">
              {SKINS.map((c, i) => (
                <button
                  key={c}
                  type="button"
                  role="radio"
                  aria-checked={c === rider.skin}
                  aria-label={`Skin tone ${i + 1} of ${SKINS.length}`}
                  onClick={() => ride({ skin: c })}
                  className={`h-8 flex-1 rounded-md border-2 ${c === rider.skin ? "border-primary" : "border-transparent"}`}
                  style={{ background: c }}
                />
              ))}
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Pick
                label="Hair"
                value={rider.hair}
                options={HAIR}
                onChange={(hair) => ride({ hair })}
              />
              <Pick
                label="Facial hair"
                value={rider.beard}
                options={BEARD}
                onChange={(beard) => ride({ beard })}
              />
              <Pick
                label="Eyewear"
                value={rider.eyewear}
                options={EYES}
                onChange={(eyewear) => ride({ eyewear })}
              />
              <Pick
                label="Headwear"
                value={rider.headwear}
                options={HATS}
                onChange={(headwear) => ride({ headwear })}
              />
            </div>
            <Toggle
              label="Close-ups and reactions"
              hint="Dozing on long flights, shivering in the cold"
              on={rider.reactions}
              onChange={(reactions) => ride({ reactions })}
            />
            <Toggle
              label="A hat from every country"
              hint="Worn after each stamp, in its flag's colours"
              on={rider.hats}
              onChange={(hats) => ride({ hats })}
            />
            <div className="flex gap-4 text-sm">
              {(["jacket", "hairColour"] as const).map((part) => (
                <label key={part} className="flex cursor-pointer items-center gap-2">
                  <input
                    type="color"
                    value={rider[part]}
                    onChange={(e) => ride({ [part]: e.target.value })}
                    className="h-8 w-10 cursor-pointer rounded bg-transparent"
                  />
                  {part === "jacket" ? "Jacket" : "Hair"}
                </label>
              ))}
            </div>
          </>
        )}
      </Section>

      <Section title="Map">
        <div role="radiogroup" aria-label="Map look" className="grid grid-cols-4 gap-2">
          {MOODS.map((m) => (
            <button
              key={m.id}
              type="button"
              role="radio"
              aria-checked={m.id === studio.mood}
              onClick={() => change({ mood: m.id })}
              className="text-xs"
            >
              <span
                className={`mb-1 block h-12 rounded-lg border-2 ${m.id === studio.mood ? "border-primary" : "border-transparent"}`}
                style={{ background: m.swatch }}
              />
              {m.name}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Vehicles">
        <div role="radiogroup" aria-label="Plane" className="grid grid-cols-2 gap-1.5">
          {PLANES.map((p) => (
            <button
              key={p.id}
              type="button"
              role="radio"
              aria-checked={p.id === studio.plane}
              onClick={() => change({ plane: p.id })}
              className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${p.id === studio.plane ? "border-primary" : "text-muted-foreground"}`}
            >
              <Plane className="h-4 w-4" /> {p.name}
            </button>
          ))}
        </div>
        <div className="flex gap-4 text-sm">
          {(["body", "accent"] as const).map((part) => (
            <label key={part} className="flex cursor-pointer items-center gap-2">
              <input
                type="color"
                value={studio[part]}
                onChange={(e) => change({ [part]: e.target.value })}
                className="h-8 w-10 cursor-pointer rounded bg-transparent"
              />
              {part === "body" ? "Body" : "Tail and stripe"}
            </label>
          ))}
        </div>
        <Toggle
          label="Cockpit display"
          hint="Speed, altitude and heading (for show)"
          on={studio.hud}
          onChange={(hud) => change({ hud })}
        />
        <Toggle
          label="Passport stamps"
          hint="One for each new country"
          on={studio.stamps}
          onChange={(stamps) => change({ stamps })}
        />
      </Section>

      <Section title="Sound">
        <Toggle
          label="Flight sounds"
          hint="Take-off, touchdown, cabin chime"
          on={studio.effects}
          onChange={(effects) => change({ effects })}
        />
        {song ? (
          <>
            <div className="flex items-center gap-2 text-sm">
              <Music className="h-4 w-4 shrink-0 text-primary" />
              <span className="min-w-0 flex-1 truncate">{song.name}</span>
              <button
                type="button"
                className="icon-btn"
                aria-label="Remove song"
                onClick={kit.removeSong}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="text-xs text-muted-foreground">
              <div className="mb-2 flex justify-between">
                <span>Start the song at</span>
                <span className="tabular-nums">{clock(studio.musicStart)}</span>
              </div>
              <Slider
                aria-label="Start the song at"
                min={0}
                max={Math.max(1, Math.floor(song.buffer.duration - 5))}
                step={1}
                value={[studio.musicStart]}
                onValueChange={([v = 0]) => change({ musicStart: v })}
              />
            </div>
            {song.beat ? (
              <Toggle
                label="Land on the beat"
                hint={`About ${Math.round(60 / song.beat.period)} beats a minute`}
                on={studio.beat}
                onChange={(beat) => change({ beat })}
              />
            ) : (
              <p className="text-xs text-muted-foreground">
                No steady beat found, so landings keep their normal timing.
              </p>
            )}
          </>
        ) : (
          <label className="btn-ghost flex cursor-pointer items-center justify-center gap-2 text-sm focus-within:ring-2">
            <Music className="h-4 w-4" />
            {kit.adding === "song" ? "Reading the song…" : "Add a song"}
            <input
              type="file"
              accept="audio/*,.mp3,.m4a,.wav"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = "";
                if (file) void kit.addSong(file);
              }}
            />
          </label>
        )}
        <p className="text-xs text-muted-foreground">
          Using a trending sound? Leave the song out and add it inside TikTok or Instagram.
        </p>
      </Section>

      <Section title="Ending">
        <Field
          label="Question for the comments"
          maxLength={60}
          placeholder="Leave empty for none"
          value={studio.ending}
          onChange={(e) => change({ ending: e.target.value })}
        />
      </Section>
    </div>
  );
}
