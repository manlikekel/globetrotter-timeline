import { ClientOnly, createFileRoute, Link } from "@tanstack/react-router";
import { Plane } from "lucide-react";
import { lazy, Suspense } from "react";
import type { Stop } from "@/lib/trip";

const TripGlobe = lazy(() => import("@/components/TripGlobe"));

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Flightpath — Animate your travels on a 3D globe" },
      {
        name: "description",
        content:
          "Log the places you've traveled, watch a plane fly between them on a 3D globe, and export it as a video.",
      },
      { property: "og:title", content: "Flightpath — Animate your travels" },
      {
        property: "og:description",
        content: "Map your trips on a spinning 3D globe and export a video.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Index,
});

const stop = (state: string, country: string, lat: number, lng: number): Stop => ({
  id: state,
  state,
  country,
  label: state,
  lat,
  lng,
  date: "2026-01-01",
  position: 0,
});
const SAMPLE = [
  stop("Lagos", "Nigeria", 6.52, 3.38),
  stop("Berlin", "Germany", 52.52, 13.4),
  stop("Dubai", "United Arab Emirates", 25.2, 55.27),
  stop("Tokyo", "Japan", 35.69, 139.69),
];

function Index() {
  return (
    <main className="globe-bg relative flex min-h-dvh flex-col">
      <div className="absolute inset-0">
        <ClientOnly fallback={null}>
          <Suspense fallback={null}>
            <TripGlobe title="" stops={SAMPLE} demo />
          </Suspense>
        </ClientOnly>
      </div>
      <div className="hero-shade relative mt-auto px-6 pb-14 pt-40 text-center">
        <Plane className="mx-auto h-9 w-9 text-primary" />
        <h1 className="mt-3 font-display text-6xl sm:text-7xl">Flightpath</h1>
        <p className="mx-auto mt-3 max-w-xl text-lg text-foreground/85">
          Log every place you've been. Watch a plane fly your route across a 3D globe, then export
          it as a video.
        </p>
        <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
          <Link to="/try" className="btn-primary px-8 py-3 text-base">
            Make a trip
          </Link>
          <Link to="/trips" className="btn-ghost glass px-6 py-3 text-base">
            My trips
          </Link>
        </div>
        <p className="mt-3 text-sm text-muted-foreground">No account needed to start.</p>
      </div>
    </main>
  );
}
