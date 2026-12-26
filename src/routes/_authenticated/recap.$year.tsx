import { createFileRoute, Link } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { FilmStage } from "@/components/FilmStage";
import { StylePanel } from "@/components/StylePanel";
import { useTripStudio } from "@/hooks/use-trip-studio";
import { prepareStops } from "@/lib/places";
import { formatKm, longestLeg, placeName, tripStats, type Stop } from "@/lib/trip";
import { yearQuery } from "@/lib/trips-api";

export const Route = createFileRoute("/_authenticated/recap/$year")({
  head: ({ params }) => ({
    meta: [
      { title: `${params.year} recap — Flightpath` },
      { name: "description", content: "A whole year of trips in one film." },
    ],
  }),
  loader: ({ context, params }) => context.queryClient.ensureQueryData(yearQuery(params.year)),
  component: RecapPage,
});

function RecapPage() {
  const { year } = Route.useParams();
  return <Recap key={year} year={year} />;
}

function Recap({ year }: { year: string }) {
  const { data: trips } = useSuspenseQuery(yearQuery(year));
  const [skipped, setSkipped] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const ids = useMemo(() => trips.map((t) => t.id), [trips]);
  const kit = useTripStudio(`recap-${year}`, { synced: true, alsoFrom: ids });
  const used = useMemo(() => trips.filter((t) => !skipped.includes(t.id)), [trips, skipped]);
  const stops = useMemo(
    () =>
      used.flatMap((t, n): Stop[] =>
        // Trips aren't joined by a flight nobody took: the film cuts between them.
        prepareStops(t.stops).map((s, i) => (n && !i ? { ...s, cut: true } : s)),
      ),
    [used],
  );
  const studio = useMemo(
    () => ({ ...kit.studio, hook: kit.studio.hook.trim() || `${year} in a nutshell` }),
    [kit.studio, year],
  );
  const stats = tripStats(stops);
  const long = longestLeg(stops);
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader>
        <Link to="/trips" className="icon-btn" aria-label="All trips">
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </AppHeader>
      <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
        <section className="globe-bg relative h-[48dvh] shrink-0 lg:order-2 lg:h-auto lg:flex-1">
          <FilmStage
            title={`My ${year}`}
            stops={stops}
            studio={studio}
            media={kit.media}
            song={kit.song}
            trips={used.length}
            onBusy={setBusy}
          />
        </section>
        <aside className="min-h-0 flex-1 overflow-y-auto p-4 lg:order-1 lg:w-[400px] lg:flex-none lg:border-r">
          <fieldset disabled={busy} className="min-w-0 disabled:opacity-60">
            <h1 className="font-display text-4xl">Your {year}</h1>
            {stops.length > 0 && (
              <p className="mt-1 text-sm text-muted-foreground">
                {used.length} {used.length === 1 ? "trip" : "trips"} · {stats.countries}{" "}
                {stats.countries === 1 ? "country" : "countries"} · {formatKm(stats.km)}
                {long && ` · longest leg ${placeName(long.from)} to ${placeName(long.to)}`}
              </p>
            )}
            <ul className="mt-4 space-y-1 rounded-2xl border bg-card p-3">
              {trips.map((t) => (
                <li key={t.id}>
                  <label className="flex cursor-pointer items-center gap-3 py-1 text-sm">
                    <input
                      type="checkbox"
                      className="h-4 w-4 accent-[var(--primary)]"
                      checked={!skipped.includes(t.id)}
                      onChange={(e) =>
                        setSkipped((all) =>
                          e.target.checked ? all.filter((x) => x !== t.id) : [...all, t.id],
                        )
                      }
                    />
                    <span className="min-w-0 flex-1 truncate">{t.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {t.stops.length} {t.stops.length === 1 ? "stop" : "stops"}
                    </span>
                  </label>
                </li>
              ))}
              {!trips.length && (
                <li className="text-sm text-muted-foreground">No stops dated {year} yet.</li>
              )}
            </ul>
            <StylePanel stops={stops} kit={kit} caption={`${year} in a nutshell`} />
          </fieldset>
        </aside>
      </div>
    </div>
  );
}
