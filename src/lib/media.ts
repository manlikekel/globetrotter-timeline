/*
 * Photos, clips and songs are kept on this device (IndexedDB). Signed-in travellers' photos and
 * clips are also copied to their private cloud folder: see cloud.ts.
 */
export type SavedMedia = {
  id: string;
  tripId: string;
  stopId: string;
  clip: boolean;
  blob: Blob;
  /** Already copied to the cloud. */
  synced?: boolean;
};
export type SavedSong = { tripId: string; name: string; blob: Blob };
export type LoadedMedia = {
  id: string;
  stopId: string;
  clip: boolean;
  /** One picture for a photo, or a short run of frames for a clip. */
  frames: HTMLCanvasElement[];
};
export const CLIP_FPS = 12;
const CLIP_SECONDS = 2.5;
export const MAX_PER_STOP = 4;

let opening: Promise<IDBDatabase> | null = null;
function open() {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open("flightpath", 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("media", { keyPath: "id" }).createIndex("trip", "tripId");
      req.result.createObjectStore("songs", { keyPath: "tripId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  opening.catch(() => (opening = null));
  return opening;
}
async function run<T>(
  store: "media" | "songs",
  mode: IDBTransactionMode,
  work: (s: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(store, mode);
    const req = work(tx.objectStore(store));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}

export const saveMedia = (m: SavedMedia) => run("media", "readwrite", (s) => s.put(m));
export const dropMedia = (id: string) => run("media", "readwrite", (s) => s.delete(id));
export const listMedia = (tripId: string) =>
  run<SavedMedia[]>("media", "readonly", (s) => s.index("trip").getAll(tripId));
export const saveSong = (song: SavedSong) => run("songs", "readwrite", (s) => s.put(song));
export const dropSong = (tripId: string) => run("songs", "readwrite", (s) => s.delete(tripId));
export const getSong = (tripId: string) =>
  run<SavedSong | undefined>("songs", "readonly", (s) => s.get(tripId));
export async function dropTrip(tripId: string) {
  for (const m of await listMedia(tripId)) await dropMedia(m.id);
  await dropSong(tripId);
}

function shrink(source: CanvasImageSource, w: number, h: number, max: number) {
  const k = Math.min(1, max / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * k));
  c.height = Math.max(1, Math.round(h * k));
  c.getContext("2d")!.drawImage(source, 0, 0, c.width, c.height);
  return c;
}

/** Shrinks a photo before storing it, so a phone's 12-megapixel shots don't fill the disk. */
export async function preparePhoto(file: Blob): Promise<Blob> {
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const c = shrink(bmp, bmp.width, bmp.height, 1200);
  bmp.close();
  return new Promise((resolve, reject) =>
    c.toBlob((b) => (b ? resolve(b) : reject(new Error("photo"))), "image/jpeg", 0.9),
  );
}

export async function loadMedia(m: SavedMedia): Promise<LoadedMedia> {
  const base = { id: m.id, stopId: m.stopId, clip: m.clip };
  if (!m.clip) {
    const bmp = await createImageBitmap(m.blob);
    const c = shrink(bmp, bmp.width, bmp.height, 1200);
    bmp.close();
    return { ...base, frames: [c] };
  }
  return { ...base, frames: await clipFrames(m.blob) };
}

/** Pulls the opening seconds of a clip out as pictures, so export can draw any moment exactly. */
async function clipFrames(blob: Blob) {
  const url = URL.createObjectURL(blob);
  const v = document.createElement("video");
  const wait = (event: string) =>
    new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => end(new Error("clip")), 15_000);
      const end = (e?: Error) => {
        clearTimeout(timer);
        v.removeEventListener(event, ok);
        v.removeEventListener("error", bad);
        if (e) reject(e);
        else resolve();
      };
      const ok = () => end();
      const bad = () => end(new Error("clip"));
      v.addEventListener(event, ok);
      v.addEventListener("error", bad);
    });
  try {
    v.muted = true;
    v.playsInline = true;
    v.preload = "auto";
    const loaded = wait("loadeddata");
    v.src = url;
    v.load();
    await loaded;
    const seconds = Number.isFinite(v.duration) ? Math.min(CLIP_SECONDS, v.duration) : CLIP_SECONDS;
    const frames: HTMLCanvasElement[] = [];
    for (let i = 0; i < Math.max(1, Math.floor(seconds * CLIP_FPS)); i++) {
      const at = i / CLIP_FPS + 0.01;
      if (Math.abs(v.currentTime - at) > 0.001) {
        const seeked = wait("seeked");
        v.currentTime = at;
        await seeked;
      }
      frames.push(shrink(v, v.videoWidth, v.videoHeight, 560));
    }
    return frames;
  } finally {
    v.removeAttribute("src");
    v.load();
    URL.revokeObjectURL(url);
  }
}
