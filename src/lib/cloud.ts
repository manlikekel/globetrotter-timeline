import { supabase } from "@/integrations/supabase/client";
import { dropMedia, listMedia, saveMedia, type SavedMedia } from "./media";
import type { SavedStudio } from "./studio";

/*
 * Copies photos, clips and film style to a private storage folder, so they follow the traveller
 * between devices. Needs a private bucket called "trip-media" whose policies let people reach only
 * the folder named after their own user id. Until it exists everything simply stays on the device.
 *
 *   <user id>/<trip id>/<stop id>~<media id>.jpg | .mp4 …
 *   <user id>/<trip id>/style.json
 */
const BUCKET = "trip-media";
const MAX_MB = 50;
const files = () => supabase.storage.from(BUCKET);

export type Cloud = { folder: string };
/** Null when signed out. */
export async function openCloud(tripId: string): Promise<Cloud | null> {
  const { data } = await supabase.auth.getSession();
  return data.session ? { folder: `${data.session.user.id}/${tripId}` } : null;
}

const ending = (m: SavedMedia) =>
  m.clip
    ? /quicktime/.test(m.blob.type)
      ? "mov"
      : /webm/.test(m.blob.type)
        ? "webm"
        : "mp4"
    : "jpg";
const nameOf = (m: SavedMedia) => `${m.stopId}~${m.id}.${ending(m)}`;

/** Copies one item up. False when it can't be stored in the cloud. */
export async function pushMedia({ folder }: Cloud, m: SavedMedia) {
  if (m.blob.size > MAX_MB * 1e6) return false;
  const { error } = await files().upload(`${folder}/${nameOf(m)}`, m.blob, {
    upsert: true,
    contentType: m.blob.type || (m.clip ? "video/mp4" : "image/jpeg"),
  });
  if (error) return false;
  await saveMedia({ ...m, synced: true }).catch(() => {});
  return true;
}

/**
 * Evens out this device and the cloud. Calls `onItem` for each item that belongs to the trip, those
 * already here first. Resolves to whether everything is safely in the cloud.
 */
export async function syncMedia(
  tripId: string,
  cloud: Cloud | null,
  onItem: (m: SavedMedia) => Promise<void>,
) {
  const local = await listMedia(tripId).catch(() => [] as SavedMedia[]);
  const listed = cloud ? await files().list(cloud.folder, { limit: 1000 }) : null;
  const names = new Set((listed?.data ?? []).map((f) => f.name).filter((n) => n.includes("~")));
  let safe = !!cloud && !listed?.error;
  for (const m of local) {
    // Copied up before but gone now: it was removed on another device. An empty folder is more
    // likely a storage problem than someone deleting everything, so then nothing is dropped.
    if (m.synced && names.size && !names.has(nameOf(m))) {
      await dropMedia(m.id).catch(() => {});
      continue;
    }
    await onItem(m);
    if (cloud && safe && !names.has(nameOf(m))) safe = await pushMedia(cloud, m);
  }
  if (!cloud) return false;
  const have = new Set(local.map(nameOf));
  for (const name of names) {
    if (have.has(name)) continue;
    const [stopId = "", rest = ""] = name.split("~");
    const { data } = await files().download(`${cloud.folder}/${name}`);
    if (!data) {
      safe = false;
      continue;
    }
    const m = {
      id: rest.replace(/\.\w+$/, ""),
      tripId,
      stopId,
      clip: !name.endsWith(".jpg"),
      blob: data,
      synced: true,
    };
    await saveMedia(m).catch(() => {});
    await onItem(m);
  }
  return safe;
}

export async function removeFromCloud({ folder }: Cloud, stopId: string, id: string) {
  await files().remove(["jpg", "mp4", "mov", "webm"].map((e) => `${folder}/${stopId}~${id}.${e}`));
}
export async function clearCloud(tripId: string) {
  const cloud = await openCloud(tripId);
  if (!cloud) return;
  const { data } = await files().list(cloud.folder, { limit: 1000 });
  if (data?.length) await files().remove(data.map((f) => `${cloud.folder}/${f.name}`));
}

export async function pullStyle({ folder }: Cloud): Promise<unknown> {
  const { data } = await files().download(`${folder}/style.json`);
  return data ? (JSON.parse(await data.text()) as unknown) : null;
}
export async function pushStyle({ folder }: Cloud, { studio, savedAt }: SavedStudio) {
  const body = new Blob([JSON.stringify({ ...studio, savedAt })], { type: "application/json" });
  await files().upload(`${folder}/style.json`, body, {
    upsert: true,
    contentType: "application/json",
  });
}
