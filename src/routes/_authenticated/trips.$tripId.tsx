import { createFileRoute, Link } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { ArrowLeft } from "lucide-react";
import { useMemo } from "react";
import { AppHeader } from "@/components/AppHeader";
import { TripEditor } from "@/components/TripEditor";
import { accountStore } from "@/lib/trip-store";
import { tripQuery } from "@/lib/trips-api";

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

function TripPage() {
  const { tripId } = Route.useParams();
  const { data } = useSuspenseQuery(tripQuery(tripId));
  const qc = useQueryClient();
  const store = useMemo(() => accountStore(tripId, qc), [tripId, qc]);
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader>
        <Link to="/trips" className="icon-btn" aria-label="All trips">
          <ArrowLeft className="h-4 w-4" />
        </Link>
      </AppHeader>
      {/* The key remounts between trips, so half-filled forms never carry over. */}
      <TripEditor
        key={tripId}
        id={tripId}
        name={data.trip.name}
        rows={data.stops}
        store={store}
        synced
      />
    </div>
  );
}
