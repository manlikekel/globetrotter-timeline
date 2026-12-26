import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useState } from "react";
import { MapPin, Plus, Sparkles, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { clearCloud } from "@/lib/cloud";
import { dropTrip } from "@/lib/media";
import { adoptGuest, readGuest, writeGuest } from "@/lib/trip-store";
import { tripsQuery } from "@/lib/trips-api";
import { AppHeader } from "@/components/AppHeader";

export const Route = createFileRoute("/_authenticated/trips/")({
  head: () => ({
    meta: [
      { title: "My trips — Flightpath" },
      { name: "description", content: "All your saved travel maps." },
      { property: "og:title", content: "My trips — Flightpath" },
      { property: "og:description", content: "All your saved travel maps." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loader: ({ context }) => context.queryClient.ensureQueryData(tripsQuery()),
  component: TripsPage,
});

function TripsPage() {
  const { data: trips } = useSuspenseQuery(tripsQuery());
  const qc = useQueryClient();
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [guest, setGuest] = useState(() => readGuest());
  const adopt = useCallback(async () => {
    try {
      const id = await adoptGuest();
      setGuest(null);
      if (!id) return;
      await qc.invalidateQueries({ queryKey: ["trips"] });
      toast.success("Your trip is saved to your account.");
      nav({ to: "/trips/$tripId", params: { tripId: id } });
    } catch (e) {
      console.error(e);
      toast.error("Your trip couldn't be saved yet. It's still in this browser, so try again.");
      setGuest(readGuest());
    }
  }, [qc, nav]);
  useEffect(() => {
    // They pressed Save before signing in, so finish the job.
    if (readGuest()?.wanted) void adopt();
  }, [adopt]);
  // Newest year first; one stop isn't enough for a film.
  const tally = new Map<string, number>();
  for (const d of trips.flatMap((t) => t.dates)) {
    const year = d.slice(0, 4);
    tally.set(year, (tally.get(year) ?? 0) + 1);
  }
  const years = [...tally]
    .flatMap(([y, n]) => (n > 1 ? [y] : []))
    .sort()
    .reverse();
  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    const { data, error } = await supabase
      .from("trips")
      .insert({ name: name.trim() || "New trip" })
      .select("id")
      .single();
    setBusy(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    qc.invalidateQueries({ queryKey: ["trips"] });
    nav({ to: "/trips/$tripId", params: { tripId: data.id } });
  };
  const remove = async (id: string) => {
    if (!confirm("Delete this trip and all its stops?")) return;
    const { error } = await supabase.from("trips").delete().eq("id", id);
    if (error) {
      toast.error(error.message);
      return;
    }
    // Photos and songs for this trip are stored separately; clear them too.
    void dropTrip(id).catch(() => {});
    void clearCloud(id).catch(() => {});
    qc.invalidateQueries({ queryKey: ["trips"] });
  };
  return (
    <div className="min-h-screen">
      <AppHeader />
      <main className="mx-auto max-w-3xl px-4 py-8">
        <h1 className="font-display text-5xl">Your trips</h1>
        <p className="mt-1 text-muted-foreground">Pick a trip to fly it, or start a new one.</p>
        <form onSubmit={create} className="glass mt-6 flex gap-2 rounded-2xl p-2">
          <input
            className="field flex-1 border-0 bg-transparent"
            placeholder="Name a new trip, e.g. Summer in Europe"
            maxLength={80}
            aria-label="Trip name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button className="btn-primary flex shrink-0 items-center gap-1" disabled={busy}>
            <Plus className="h-4 w-4" /> New trip
          </button>
        </form>
        {guest && guest.stops.length > 0 && !guest.wanted && (
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl border bg-card p-4 text-sm">
            <span className="mr-auto">
              You made “{guest.name}” in this browser before signing in.
            </span>
            <button
              className="btn-ghost !py-2"
              onClick={() => {
                writeGuest(null);
                setGuest(null);
              }}
            >
              Discard
            </button>
            <button className="btn-primary !py-2" onClick={() => void adopt()}>
              Save it here
            </button>
          </div>
        )}
        {years.length > 0 && (
          <div className="mt-6 flex flex-wrap gap-2">
            {years.map((year) => (
              <Link
                key={year}
                to="/recap/$year"
                params={{ year }}
                className="btn-primary flex items-center gap-2"
              >
                <Sparkles className="h-4 w-4" /> {year} in a nutshell
              </Link>
            ))}
          </div>
        )}
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {trips.map((t) => (
            <li key={t.id} className="card-lift group relative rounded-2xl border bg-card p-5">
              <Link to="/trips/$tripId" params={{ tripId: t.id }} className="block">
                <div className="truncate pr-8 font-display text-2xl">{t.name}</div>
                <div className="mt-2 flex items-center gap-1 text-sm text-muted-foreground">
                  <MapPin className="h-3.5 w-3.5" /> {t.dates.length}{" "}
                  {t.dates.length === 1 ? "stop" : "stops"}
                </div>
              </Link>
              <button
                onClick={() => remove(t.id)}
                className="icon-btn absolute right-3 top-3"
                aria-label={`Delete ${t.name}`}
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
        </ul>
        {!trips.length && (
          <p className="mt-10 text-center text-muted-foreground">
            No trips yet — create your first one above.
          </p>
        )}
      </main>
    </div>
  );
}
