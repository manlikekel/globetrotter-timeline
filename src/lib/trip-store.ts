import type { QueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import type { Stop } from "./trip";
import { tripQuery } from "./trips-api";

export type StopRow = Pick<
  Stop,
  "id" | "country" | "state" | "label" | "lat" | "lng" | "date" | "position"
>;
/** Where a trip's changes go: the traveller's account, or this browser before they have one. */
export type TripStore = {
  add: (stop: StopRow) => Promise<void>;
  update: (id: string, patch: Partial<Pick<Stop, "date" | "label">>) => Promise<void>;
  remove: (id: string) => Promise<void>;
  /** Saves a new order, given every stop in it. */
  order: (stops: Stop[]) => Promise<void>;
  rename: (name: string) => Promise<void>;
};
export const toRow = (s: Stop): StopRow => {
  const { id, country, state, label, lat, lng, date, position } = s;
  return { id, country, state, label, lat, lng, date, position };
};

const check = ({ error }: { error: { message: string } | null }) => {
  if (error) throw new Error(error.message);
};

export function accountStore(tripId: string, qc: QueryClient): TripStore {
  const { queryKey } = tripQuery(tripId);
  /** Reloads even after a failure, so the list always shows what was really saved. */
  const then = async (work: PromiseLike<unknown>) => {
    try {
      await work;
    } finally {
      await qc.invalidateQueries({ queryKey });
      void qc.invalidateQueries({ queryKey: ["trips"] });
    }
  };
  const stops = () => supabase.from("stops");
  return {
    add: (stop) =>
      then(
        stops()
          .insert({ ...stop, trip_id: tripId })
          .then(check),
      ),
    update: (id, patch) => then(stops().update(patch).eq("id", id).then(check)),
    remove: (id) => then(stops().delete().eq("id", id).then(check)),
    order: (next) => {
      const moved = next.flatMap((s, i) => (s.position === i ? [] : [{ id: s.id, position: i }]));
      qc.setQueryData(queryKey, (old) =>
        old ? { ...old, stops: next.map((s, i) => ({ ...s, position: i })) } : old,
      );
      return then(
        Promise.all(
          moved.map(({ id, position }) => stops().update({ position }).eq("id", id).then(check)),
        ),
      );
    },
    rename: (name) => then(supabase.from("trips").update({ name }).eq("id", tripId).then(check)),
  };
}

// ---- Before signing up ----

export type GuestTrip = {
  id: string;
  name: string;
  stops: StopRow[];
  /** They pressed Save, so it should go into the account as soon as there is one. */
  wanted?: boolean;
};
const GUEST = "flightpath:guest";
let held: GuestTrip | null = null;

export function readGuest(): GuestTrip | null {
  try {
    const raw = JSON.parse(localStorage.getItem(GUEST) ?? "null") as GuestTrip | null;
    if (raw && Array.isArray(raw.stops) && typeof raw.id === "string") return raw;
  } catch {
    // Storage blocked: fall back to this tab's memory.
  }
  return held;
}
export function writeGuest(trip: GuestTrip | null) {
  held = trip;
  try {
    if (trip) localStorage.setItem(GUEST, JSON.stringify(trip));
    else localStorage.removeItem(GUEST);
  } catch {
    // Kept in memory only.
  }
}
export const newGuest = (): GuestTrip => ({ id: crypto.randomUUID(), name: "My trip", stops: [] });

export function guestStore(get: () => GuestTrip, set: (trip: GuestTrip) => void): TripStore {
  const edit = async (change: (stops: StopRow[]) => StopRow[]) => {
    const trip = get();
    set({ ...trip, stops: change(trip.stops).sort((a, b) => a.position - b.position) });
  };
  return {
    add: (stop) => edit((all) => [...all, stop]),
    update: (id, patch) => edit((all) => all.map((s) => (s.id === id ? { ...s, ...patch } : s))),
    remove: (id) => edit((all) => all.filter((s) => s.id !== id)),
    order: (next) => edit(() => next.map((s, i) => ({ ...toRow(s), position: i }))),
    rename: async (name) => set({ ...get(), name }),
  };
}

let moving: Promise<string | null> | null = null;
/**
 * Moves the trip made before signing up into the account. It keeps its ids, so photos and style
 * already on this device still belong to it. Returns the trip's id.
 */
export function adoptGuest(): Promise<string | null> {
  moving ??= (async () => {
    const guest = readGuest();
    if (!guest?.stops.length) return null;
    check(await supabase.from("trips").insert({ id: guest.id, name: guest.name }));
    const rows = guest.stops.map((s) => ({ ...s, trip_id: guest.id }));
    const { error } = await supabase.from("stops").insert(rows);
    if (error) {
      // All or nothing: leave the guest trip as it was, ready to try again.
      await supabase.from("trips").delete().eq("id", guest.id);
      throw new Error(error.message);
    }
    writeGuest(null);
    return guest.id;
  })().finally(() => (moving = null));
  return moving;
}
