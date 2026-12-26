/** Everything about how a trip's film looks and sounds. One per trip. */
export type Opening = "hook" | "ticket" | "title";
export type Mood = "day" | "night" | "vintage" | "neon";
export type PlaneId = "crj200" | "e190" | "global7500" | "light";
export type Rider = {
  on: boolean;
  skin: string;
  hair: "low" | "afro" | "locs" | "long" | "bald";
  hairColour: string;
  beard: "none" | "moustache" | "goatee" | "full";
  eyewear: "none" | "glasses" | "shades" | "goggles";
  headwear: "none" | "headset" | "cap" | "helmet";
  jacket: string;
  /** Close-ups with reactions during flights. */
  reactions: boolean;
  /** Hats in the colours of each country visited. */
  hats: boolean;
};
export type Studio = {
  /** The cartoon traveller riding on top of the plane. */
  rider: Rider;
  opening: Opening;
  /** Intro caption; empty means one is written from the trip. */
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

export const SKINS = ["#ffdbc2", "#eab88f", "#c98d5e", "#a5683c", "#7a4a2a", "#4f2e1b"];

export const DEFAULT_STUDIO: Studio = {
  rider: {
    on: true,
    skin: SKINS[3]!,
    hair: "low",
    hairColour: "#17110d",
    beard: "none",
    eyewear: "goggles",
    headwear: "none",
    jacket: "#ffb703",
    reactions: true,
    hats: true,
  },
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

/** Fills gaps and drops anything unknown, so old, damaged or shared settings can't break a film. */
export function cleanStudio(raw: unknown): Studio {
  const out = structuredClone(DEFAULT_STUDIO);
  const saved = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const take = <T extends object>(into: T, from: Record<string, unknown>) => {
    for (const k of Object.keys(into) as (keyof T & string)[]) {
      const v = from[k];
      if (typeof v !== typeof into[k] || typeof v === "object") continue;
      const ok =
        typeof v === "string"
          ? k in COLOURS
            ? /^#[0-9a-f]{6}$/i.test(v)
            : !(k in CHOICES) || CHOICES[k]!.includes(v)
          : typeof v !== "number" || (Number.isFinite(v) && v >= 0);
      if (ok) into[k] = (typeof v === "string" ? v.slice(0, 120) : v) as T[typeof k];
    }
  };
  take(out, saved);
  if (saved["rider"] && typeof saved["rider"] === "object")
    take(out.rider, saved["rider"] as Record<string, unknown>);
  return out;
}
const COLOURS = { skin: 1, hairColour: 1, jacket: 1, body: 1, accent: 1 };
const CHOICES: Record<string, string[]> = {
  opening: ["hook", "ticket", "title"],
  cut: ["full", "quick"],
  plane: PLANES.map((p) => p.id),
  mood: MOODS.map((m) => m.id),
  hair: ["low", "afro", "locs", "long", "bald"],
  beard: ["none", "moustache", "goatee", "full"],
  eyewear: ["none", "glasses", "shades", "goggles"],
  headwear: ["none", "headset", "cap", "helmet"],
};

/** Style plus when it was last changed, so the newest device wins. */
export type SavedStudio = { studio: Studio; savedAt: number };
const key = (tripId: string) => `flightpath:studio:${tripId}`;
export function loadStudio(tripId: string): SavedStudio {
  try {
    const raw = JSON.parse(localStorage.getItem(key(tripId)) ?? "{}") as Record<string, unknown>;
    return { studio: cleanStudio(raw), savedAt: Number(raw["savedAt"]) || 0 };
  } catch {
    return { studio: DEFAULT_STUDIO, savedAt: 0 };
  }
}
export function saveStudio(tripId: string, { studio, savedAt }: SavedStudio) {
  try {
    localStorage.setItem(key(tripId), JSON.stringify({ ...studio, savedAt }));
  } catch {
    // Private browsing: the choices last until the tab closes.
  }
}
