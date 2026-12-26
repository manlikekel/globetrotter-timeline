/** Everything about how a trip's film looks and sounds. Kept on this device, per trip. */
export type Opening = "hook" | "ticket" | "title";
export type Mood = "day" | "night" | "vintage" | "neon";
export type PlaneId = "crj200" | "e190" | "global7500" | "light";
export type Studio = {
  opening: Opening;
  /** Opening line; empty means one is written from the trip. */
  hook: string;
  traveller: string;
  ending: string;
  cut: "full" | "quick";
  effects: boolean;
  /** Seconds into the song where the film starts. */
  musicStart: number;
  beat: boolean;
  plane: PlaneId;
  body: string;
  accent: string;
  hud: boolean;
  stamps: boolean;
  mood: Mood;
};

export const DEFAULT_STUDIO: Studio = {
  opening: "hook",
  hook: "",
  traveller: "",
  ending: "Where should I go next?",
  cut: "full",
  effects: true,
  musicStart: 0,
  beat: true,
  plane: "crj200",
  body: "#ffffff",
  accent: "#f4a340",
  hud: true,
  stamps: true,
  mood: "day",
};

export const PLANES: { id: PlaneId; name: string }[] = [
  { id: "crj200", name: "CRJ-200" },
  { id: "e190", name: "Embraer 190" },
  { id: "global7500", name: "Global 7500" },
  { id: "light", name: "Light jet" },
];
export const MOODS: { id: Mood; name: string; swatch: string }[] = [
  { id: "day", name: "Daylight", swatch: "linear-gradient(135deg,#2f6fb0,#3f7a35 55%,#d9b27a)" },
  {
    id: "night",
    name: "City lights",
    swatch: "radial-gradient(circle at 60% 40%,#ffd27a 6%,#1b2545 22%,#070b18)",
  },
  { id: "vintage", name: "Explorer", swatch: "linear-gradient(135deg,#d9c290,#a67c46)" },
  { id: "neon", name: "Neon", swatch: "linear-gradient(135deg,#12052e,#ff2fb9 60%,#21e6ff)" },
];

const key = (tripId: string) => `flightpath:studio:${tripId}`;
export function loadStudio(tripId: string): Studio {
  try {
    const saved = JSON.parse(localStorage.getItem(key(tripId)) ?? "{}") as Partial<Studio>;
    const out = { ...DEFAULT_STUDIO, ...saved };
    // A retired option must not break the film.
    if (!PLANES.some((p) => p.id === out.plane)) out.plane = DEFAULT_STUDIO.plane;
    if (!MOODS.some((m) => m.id === out.mood)) out.mood = DEFAULT_STUDIO.mood;
    return out;
  } catch {
    return DEFAULT_STUDIO;
  }
}
export function saveStudio(tripId: string, studio: Studio) {
  try {
    localStorage.setItem(key(tripId), JSON.stringify(studio));
  } catch {
    // Private browsing: the choices last until the tab closes.
  }
}
