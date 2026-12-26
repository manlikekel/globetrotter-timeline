import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { FilmStage } from "@/components/FilmStage";
import { prepareStops } from "@/lib/places";
import { decodeTrip, type SharedTrip } from "@/lib/share";
import { formatKm, tripStats } from "@/lib/trip";

export const Route = createFileRoute("/t")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Watch this trip — Flightpath" },
      { name: "description", content: "Watch a trip fly across a 3D globe, then make your own." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Watch my trip on a 3D globe" },
      { property: "og:description", content: "Press play, then make your own on Flightpath." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: SharedPage,
});

function SharedPage() {
  const [trip, setTrip] = useState<SharedTrip | null>(null);
  const [broken, setBroken] = useState(false);
  useEffect(() => {
    const read = () => {
      setBroken(false);
      decodeTrip(window.location.hash.slice(1)).then(setTrip, () => {
        setTrip(null);
        setBroken(true);
      });
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  const stops = useMemo(() => (trip ? prepareStops(trip.stops) : []), [trip]);
  if (broken)
    return (
      <main className="globe-bg grid min-h-dvh place-items-center px-6 text-center">
        <div>
          <h1 className="font-display text-5xl">This link is incomplete</h1>
          <p className="mt-3 text-muted-foreground">
            Part of it may have been cut off. Ask for the full link again.
          </p>
          <Link to="/try" className="btn-primary mt-6 inline-block">
            Make your own trip
          </Link>
        </div>
      </main>
    );
  const stats = tripStats(stops);
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader guest>
        <Link to="/try" className="btn-primary !py-2">
          Make your own
        </Link>
      </AppHeader>
      {trip && (
        <main className="globe-bg relative min-h-0 flex-1">
          <FilmStage title={trip.name} stops={stops} studio={trip.studio} media={[]} song={null} />
          <div className="pointer-events-none absolute right-4 top-4 max-w-[60%] text-right">
            <h1 className="font-display text-3xl sm:text-4xl">{trip.name}</h1>
            <p className="text-sm text-muted-foreground">
              {stats.stops} stops · {stats.countries}{" "}
              {stats.countries === 1 ? "country" : "countries"} · {formatKm(stats.km)}
            </p>
          </div>
        </main>
      )}
    </div>
  );
}
