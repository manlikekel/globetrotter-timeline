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
        .select("id,name,created_at,stops(count)")
        .order("created_at", { ascending: false });
      if (error) throw error;
      return data.map((t) => ({
        ...t,
        stopCount: (t.stops as unknown as { count: number }[])[0]?.count ?? 0,
      }));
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
