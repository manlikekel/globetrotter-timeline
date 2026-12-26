import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { loadSong, type Song } from "@/lib/globe/sound";
import {
  dropMedia,
  dropSong,
  getSong,
  loadMedia,
  MAX_PER_STOP,
  preparePhoto,
  saveMedia,
  saveSong,
  type LoadedMedia,
  type SavedMedia,
} from "@/lib/media";
import {
  openCloud,
  pullStyle,
  pushMedia,
  pushStyle,
  removeFromCloud,
  syncMedia,
  type Cloud,
} from "@/lib/cloud";
import { cleanStudio, loadStudio, saveStudio, type SavedStudio, type Studio } from "@/lib/studio";

const MAX_CLIP_MB = 150;

const NONE: string[] = [];

/**
 * Film style, photos and music for one trip. All of it is remembered on this device; for signed-in
 * travellers the style, photos and clips also follow them to their other devices.
 * `alsoFrom` adds other trips' photos, for a recap.
 */
export function useTripStudio(
  tripId: string,
  { synced = false, alsoFrom = NONE }: { synced?: boolean; alsoFrom?: string[] } = {},
) {
  const [saved, setSaved] = useState<SavedStudio>(() => loadStudio(tripId));
  const { studio } = saved;
  const cloud = useRef<Cloud | null>(null);
  /** Whether photos are safely in the cloud; null until known. */
  const [backedUp, setBackedUp] = useState<boolean | null>(null);
  const upload = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [media, setMedia] = useState<LoadedMedia[]>([]);
  const [song, setSong] = useState<(Song & { name: string }) | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const alive = useRef(true);

  const change = useCallback(
    (patch: Partial<Studio>) =>
      setSaved((old) => {
        const next = { studio: { ...old.studio, ...patch }, savedAt: Date.now() };
        saveStudio(tripId, next);
        // Wait for a pause, so dragging a colour doesn't send dozens of copies.
        clearTimeout(upload.current);
        upload.current = setTimeout(() => {
          if (cloud.current) void pushStyle(cloud.current, next).catch(() => {});
        }, 1200);
        return next;
      }),
    [tripId],
  );

  useEffect(() => {
    alive.current = true;
    void (async () => {
      const show = async (m: SavedMedia) => {
        const loaded = await loadMedia(m).catch(() => null);
        if (loaded && alive.current)
          setMedia((all) => (all.some((x) => x.id === m.id) ? all : [...all, loaded]));
      };
      if (synced) cloud.current = await openCloud(tripId).catch(() => null);
      if (cloud.current) {
        const raw = await pullStyle(cloud.current).catch(() => null);
        const at = Number((raw as { savedAt?: unknown } | null)?.savedAt) || 0;
        if (alive.current)
          setSaved((mine) => {
            if (at <= mine.savedAt) return mine;
            const theirs = { studio: cleanStudio(raw), savedAt: at };
            saveStudio(tripId, theirs);
            return theirs;
          });
      }
      const safe = await syncMedia(tripId, cloud.current, show).catch(() => false);
      if (alive.current && cloud.current) setBackedUp(safe);
      for (const id of alsoFrom) {
        const other = await openCloud(id).catch(() => null);
        await syncMedia(id, other, show).catch(() => {});
        if (!alive.current) return;
      }
      const s = await getSong(tripId).catch(() => undefined);
      if (!s) return;
      const loaded = await loadSong(s.blob).catch(() => null);
      if (loaded && alive.current) setSong((now) => now ?? { ...loaded, name: s.name });
    })();
    return () => {
      alive.current = false;
    };
  }, [tripId, synced, alsoFrom]);

  const addMedia = async (stopId: string, files: File[]) => {
    const room = MAX_PER_STOP - media.filter((m) => m.stopId === stopId).length;
    if (files.length > room) toast(`Each stop shows up to ${MAX_PER_STOP} photos or clips.`);
    setAdding(stopId);
    for (const file of files.slice(0, Math.max(0, room))) {
      const clip = file.type.startsWith("video/");
      if (clip && file.size > MAX_CLIP_MB * 1e6) {
        toast.error(`${file.name} is over ${MAX_CLIP_MB} MB. Trim it first.`);
        continue;
      }
      try {
        const item: SavedMedia = {
          id: crypto.randomUUID(),
          tripId,
          stopId,
          clip,
          blob: clip ? file : await preparePhoto(file),
        };
        const loaded = await loadMedia(item);
        if (!alive.current) return;
        setMedia((all) => [...all, loaded]);
        await saveMedia(item).catch(() =>
          toast("Added for now, but this browser won't keep it after you close the tab."),
        );
        if (cloud.current) setBackedUp(await pushMedia(cloud.current, item).catch(() => false));
      } catch {
        toast.error(
          clip
            ? `This browser can't open ${file.name}. Try an MP4.`
            : `This browser can't open ${file.name}. Try a JPG or PNG.`,
        );
      }
    }
    if (alive.current) setAdding(null);
  };
  const removeMedia = (id: string) => {
    const gone = media.find((m) => m.id === id);
    setMedia((all) => all.filter((m) => m.id !== id));
    void dropMedia(id).catch(() => {});
    if (gone && cloud.current) void removeFromCloud(cloud.current, gone.stopId, id).catch(() => {});
  };

  const addSong = async (file: File) => {
    setAdding("song");
    try {
      const loaded = await loadSong(file);
      if (!alive.current) return;
      setSong({ ...loaded, name: file.name });
      change({ musicStart: 0 });
      await saveSong({ tripId, name: file.name, blob: file }).catch(() => {});
    } catch {
      toast.error("This browser can't play that song. Try an MP3 or M4A.");
    } finally {
      if (alive.current) setAdding(null);
    }
  };
  const removeSong = () => {
    setSong(null);
    void dropSong(tripId).catch(() => {});
  };

  return useMemo(
    () => ({
      studio,
      change,
      media,
      song,
      adding,
      backedUp,
      addMedia,
      removeMedia,
      addSong,
      removeSong,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions only read what is listed
    [studio, change, media, song, adding, backedUp, tripId],
  );
}
