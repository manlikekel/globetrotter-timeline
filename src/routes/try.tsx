import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Save } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { AppHeader } from "@/components/AppHeader";
import { TripEditor } from "@/components/TripEditor";
import { supabase } from "@/integrations/supabase/client";
import type { Stop } from "@/lib/trip";
import { guestStore, newGuest, readGuest, writeGuest, type GuestTrip } from "@/lib/trip-store";

export const Route = createFileRoute("/try")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Make a trip — Flightpath" },
      { name: "description", content: "Map a trip and turn it into a video. No account needed." },
      { property: "og:title", content: "Make a trip — Flightpath" },
      { property: "og:description", content: "Map a trip and turn it into a video." },
      { property: "og:type", content: "website" },
    ],
  }),
  component: TryPage,
});

function TryPage() {
  const nav = useNavigate();
  const [trip, setTrip] = useState<GuestTrip>(() => readGuest() ?? newGuest());
  const now = useRef(trip);
  const store = useMemo(
    () =>
      guestStore(
        () => now.current,
        (next) => {
          now.current = next;
          writeGuest(next);
          setTrip(next);
        },
      ),
    [],
  );
  const keep = async () => {
    writeGuest({ ...now.current, wanted: true });
    const { data } = await supabase.auth.getSession();
    nav({ to: data.session ? "/trips" : "/auth" });
  };
  return (
    <div className="flex h-dvh flex-col">
      <AppHeader guest>
        <button
          className="btn-primary flex items-center gap-2 !py-2"
          onClick={() => void keep()}
          disabled={!trip.stops.length}
        >
          <Save className="h-4 w-4" /> Save trip
        </button>
      </AppHeader>
      <TripEditor
        id={trip.id}
        name={trip.name}
        rows={trip.stops as Stop[]}
        store={store}
        notice={
          <p className="mb-4 rounded-xl bg-secondary px-3 py-2 text-sm text-muted-foreground">
            You're trying Flightpath. This trip is only in this browser until you save it to a free
            account.
          </p>
        }
      />
    </div>
  );
}
