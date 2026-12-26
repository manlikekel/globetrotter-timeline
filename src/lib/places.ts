import { Country, State, type ICountry, type IState } from "country-state-city";
import fixes from "./state-coords.json";
import { distanceKm, type LatLng, type Stop, type Transport } from "./trip";

/*
 * country-state-city ships some states with no coordinates and a few hundred with coordinates of a
 * same-named US town (Delta, Nigeria in Mississippi; Liverpool in California). state-coords.json
 * holds the corrected positions, keyed "<country>-<state>". Always read positions through here.
 */
const FIXES = fixes as unknown as Record<string, [number, number]>;

const num = (v: string | null | undefined) => (v == null || v.trim() === "" ? NaN : Number(v));

export const countries: ICountry[] = Country.getAllCountries();
export const statesOf = (countryCode: string): IState[] =>
  countryCode ? State.getStatesOfCountry(countryCode) : [];
export const countryCodeOf = (name: string) => countries.find((c) => c.name === name)?.isoCode;

export function locate(country: ICountry, state?: IState): LatLng {
  if (state) {
    const fix = FIXES[`${country.isoCode}-${state.isoCode}`];
    if (fix) return { lat: fix[0], lng: fix[1] };
    const at = { lat: num(state.latitude), lng: num(state.longitude) };
    if (Number.isFinite(at.lat) && Number.isFinite(at.lng)) return at;
  }
  return { lat: num(country.latitude), lng: num(country.longitude) };
}

/*
 * The database has no columns for the city or the transport, so both live in `label`:
 * "Warri, Delta, NG #car". Everything that reads or writes a label goes through these.
 */
const TRANSPORTS: Transport[] = ["plane", "car", "train", "boat"];
export function makeLabel(at: {
  country: string;
  code: string;
  state?: string | undefined;
  city?: string | undefined;
  by?: Transport | undefined;
}) {
  const place = at.city
    ? [at.city, at.state ?? "", at.code].join(", ")
    : at.state
      ? `${at.state}, ${at.code}`
      : at.country;
  return at.by ? `${place} #${at.by}` : place;
}
export function readLabel(stop: Pick<Stop, "label" | "state" | "country">) {
  const mark = / #(\w+)$/.exec(stop.label);
  const by = TRANSPORTS.find((t) => t === mark?.[1]);
  const place = by ? stop.label.slice(0, mark!.index) : stop.label;
  const tail = `, ${stop.state}, ${countryCodeOf(stop.country) ?? ""}`;
  const city = place.endsWith(tail) ? place.slice(0, -tail.length) : "";
  return { city, by };
}
/** The same label with a different transport. */
export const labelWith = (stop: Stop, by: Transport) =>
  `${stop.label.replace(/ #\w+$/, "")} #${by}`;

/** Under this many km people usually drive. */
const DRIVE_KM = 300;
export const likelyTransport = (from: LatLng, to: LatLng): Transport =>
  distanceKm(from, to) < DRIVE_KM ? "car" : "plane";

/** Turns saved rows into stops ready to show: city, transport, and repaired positions. */
export function prepareStops(rows: Stop[]): Stop[] {
  const placed = rows.map((row) => {
    const { city, by } = readLabel(row);
    const at = city ? row : relocate(row);
    return { ...at, ...(city ? { city } : {}), ...(by ? { by } : {}) };
  });
  return placed.map((s, i) => {
    const before = placed[i - 1];
    return s.by || !before || s.cut ? s : { ...s, by: likelyTransport(before, s) };
  });
}

/** Repairs trips saved before the coordinates were corrected. */
export function relocate(stop: Stop): Stop {
  if (!stop.state) return stop;
  const code = countryCodeOf(stop.country);
  const state = code && statesOf(code).find((s) => s.name === stop.state);
  const fix = state && FIXES[`${code}-${state.isoCode}`];
  return fix ? { ...stop, lat: fix[0], lng: fix[1] } : stop;
}

/** Lower-case and accent-free, so "sao" finds "São Paulo". */
export const searchable = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
