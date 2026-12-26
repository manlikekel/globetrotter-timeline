import { useEffect, useState } from "react";
import type { LatLng } from "./trip";

export type City = LatLng & { id: string; name: string; state: string };
const cache = new Map<string, Promise<City[]>>();

/** Every city of a country. One small file per country, fetched when that country is picked. */
export function loadCities(countryCode: string) {
  let list = cache.get(countryCode);
  if (!list) {
    list = fetch(`/cities/${countryCode}.json`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error("cities"))))
      .then((byState: Record<string, [string, number, number][]>) =>
        Object.entries(byState).flatMap(([state, rows]) =>
          rows.map(([name, lat, lng]) => ({ id: `${state}/${name}`, name, state, lat, lng })),
        ),
      );
    list.catch(() => cache.delete(countryCode));
    cache.set(countryCode, list);
  }
  return list;
}

export function useCities(countryCode: string) {
  const [found, setFound] = useState<{ code: string; cities: City[] }>({ code: "", cities: [] });
  useEffect(() => {
    if (!countryCode) return;
    let live = true;
    loadCities(countryCode).then(
      (cities) => live && setFound({ code: countryCode, cities }),
      () => live && setFound({ code: countryCode, cities: [] }),
    );
    return () => {
      live = false;
    };
  }, [countryCode]);
  return found.code === countryCode ? found.cities : null;
}
