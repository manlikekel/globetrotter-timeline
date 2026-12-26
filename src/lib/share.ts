import { countries } from "./places";
import { cleanStudio, type Studio } from "./studio";
import { isValidDate, type Stop } from "./trip";

/*
 * A shared trip travels inside its own link, after the #. Browsers never send that part to a
 * server, so nothing is stored anywhere and only people given the link can see the trip.
 */
export type SharedTrip = { name: string; stops: Stop[]; studio: Studio };
const MAX_STOPS = 200;

const pipe = async (
  data: Uint8Array<ArrayBuffer>,
  through: CompressionStream | DecompressionStream,
) =>
  new Uint8Array(await new Response(new Response(data).body!.pipeThrough(through)).arrayBuffer());

export async function encodeTrip({ name, stops, studio }: SharedTrip) {
  // Song choices refer to a file that stays on the sender's device.
  const { musicStart: _start, beat: _beat, ...style } = studio;
  const rows = stops.map((s) => [
    countries.findIndex((c) => c.name === s.country),
    s.state,
    s.label,
    +s.lat.toFixed(3),
    +s.lng.toFixed(3),
    s.date,
  ]);
  const json = new TextEncoder().encode(JSON.stringify([1, name, rows, style]));
  const packed = await pipe(json, new CompressionStream("deflate-raw"));
  let text = "";
  for (const b of packed) text += String.fromCharCode(b);
  return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** Reads a link's trip. Links can be edited by anyone, so every value is checked. */
export async function decodeTrip(code: string): Promise<SharedTrip> {
  const raw = atob(code.replace(/-/g, "+").replace(/_/g, "/"));
  const bytes = await pipe(
    Uint8Array.from(raw, (c) => c.charCodeAt(0)),
    new DecompressionStream("deflate-raw"),
  );
  const data = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
  if (!Array.isArray(data) || data[0] !== 1 || !Array.isArray(data[2])) throw new Error("link");
  const text = (v: unknown) => (typeof v === "string" ? v.slice(0, 160) : "");
  const stops = data[2].slice(0, MAX_STOPS).map((row: unknown, position): Stop => {
    const [at, state, label, lat, lng, date] = Array.isArray(row) ? (row as unknown[]) : [];
    const country = countries[Number(at)];
    const ok =
      country &&
      Math.abs(Number(lat)) <= 90 &&
      Math.abs(Number(lng)) <= 180 &&
      isValidDate(text(date));
    if (!ok) throw new Error("link");
    return {
      id: `shared-${position}`,
      country: country.name,
      state: text(state),
      label: text(label),
      lat: Number(lat),
      lng: Number(lng),
      date: text(date),
      position,
    };
  });
  if (!stops.length) throw new Error("link");
  return { name: text(data[1]) || "A trip", stops, studio: cleanStudio(data[3]) };
}

export async function shareLink(trip: SharedTrip) {
  return `${window.location.origin}/t#${await encodeTrip(trip)}`;
}
