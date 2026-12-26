import { Country, State, type ICountry, type IState } from "country-state-city";
import fixes from "./state-coords.json";
import type { LatLng, Stop } from "./trip";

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
