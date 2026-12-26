import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { loadSong, type Song } from "@/lib/globe/sound";
import {
  dropMedia,
  dropSong,
  getSong,
  listMedia,
  loadMedia,
  MAX_PER_STOP,
  preparePhoto,
  saveMedia,
  saveSong,
  type LoadedMedia,
} from "@/lib/media";
import { loadStudio, saveStudio, type Studio } from "@/lib/studio";

const MAX_CLIP_MB = 150;

/** Film style, photos and music for one trip, remembered on this device. */
export function useTripStudio(tripId: string) {
  const [studio, setStudio] = useState<Studio>(() => loadStudio(tripId));
  const [media, setMedia] = useState<LoadedMedia[]>([]);
  const [song, setSong] = useState<(Song & { name: string }) | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const alive = useRef(true);

  const change = useCallback(
    (patch: Partial<Studio>) =>
      setStudio((s) => {
        const next = { ...s, ...patch };
        saveStudio(tripId, next);
        return next;
      }),
    [tripId],
  );

  useEffect(() => {
    alive.current = true;
    void (async () => {
      // Storage can be blocked (private browsing); the film still works without it.
      const saved = await listMedia(tripId).catch(() => []);
      for (const m of saved) {
        const loaded = await loadMedia(m).catch(() => null);
        if (!alive.current) return;
        if (loaded) setMedia((all) => (all.some((x) => x.id === m.id) ? all : [...all, loaded]));
      }
      const s = await getSong(tripId).catch(() => undefined);
      if (!s) return;
      const loaded = await loadSong(s.blob).catch(() => null);
      if (loaded && alive.current) setSong((now) => now ?? { ...loaded, name: s.name });
    })();
    return () => {
      alive.current = false;
    };
  }, [tripId]);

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
        const saved = {
          id: crypto.randomUUID(),
          tripId,
          stopId,
          clip,
          blob: clip ? file : await preparePhoto(file),
        };
        const loaded = await loadMedia(saved);
        if (!alive.current) return;
        setMedia((all) => [...all, loaded]);
        await saveMedia(saved).catch(() =>
          toast("Added for now, but this browser won't keep it after you close the tab."),
        );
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
    setMedia((all) => all.filter((m) => m.id !== id));
    void dropMedia(id).catch(() => {});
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
    () => ({ studio, change, media, song, adding, addMedia, removeMedia, addSong, removeSong }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the actions only read what is listed
    [studio, change, media, song, adding, tripId],
  );
}
