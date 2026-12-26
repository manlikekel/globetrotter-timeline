import { queryOptions } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Stop } from "@/lib/trip";

export type Trip = { id: string; name: string; created_at: string };

export const tripsQuery = () =>
  queryOptions({
    queryKey: ["trips"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id,name,created_at,stops(date)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map(({ stops, ...t }) => ({ ...t, dates: stops.map((s) => s.date) }));
    },
  });

export const tripQuery = (id: string) =>
  queryOptions({
    queryKey: ["trip", id],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("trips")
        .select("id,name,created_at")
        .eq("id", id)
        .single();
      if (error) throw error;
      const s = await supabase
        .from("stops")
        .select("*")
        .eq("trip_id", id)
        .order("position")
        .order("created_at");
      if (s.error) throw s.error;
      return { trip: data as Trip, stops: s.data as unknown as Stop[] };
    },
  });

export type YearTrip = { id: string; name: string; stops: Stop[] };
/** Every trip's stops in one calendar year, trips in the order they happened. */
export const yearQuery = (year: string) =>
  queryOptions({
    queryKey: ["trip", "year", year],
    queryFn: async (): Promise<YearTrip[]> => {
      const { data, error } = await supabase.from("trips").select("id,name,stops(*)");
      if (error) throw error;
      return data
        .map((t) => ({
          id: t.id,
          name: t.name,
          stops: t.stops
            .filter((s) => s.date.startsWith(`${year}-`))
            .sort((a, b) => a.position - b.position || a.created_at.localeCompare(b.created_at)),
        }))
        .filter((t) => t.stops.length)
        .sort((a, b) => firstDate(a).localeCompare(firstDate(b)));
    },
  });
const firstDate = (t: YearTrip) => t.stops.map((s) => s.date).sort()[0]!;
