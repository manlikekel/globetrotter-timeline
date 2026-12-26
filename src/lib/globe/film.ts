import type { LoadedMedia } from "@/lib/media";
import type { Studio } from "@/lib/studio";
import type { Stop } from "@/lib/trip";
import { beatFrom, type Song } from "./sound";
import { buildTimeline } from "./timeline";

/** The film's timeline for these choices. */
export function filmOf(stops: Stop[], studio: Studio, media: LoadedMedia[], song: Song | null) {
  return buildTimeline(stops, {
    opening: studio.opening,
    cut: studio.cut,
    stamps: studio.stamps,
    media: stops.map((s) => media.filter((m) => m.stopId === s.id).length),
    closeUps: studio.rider.on && studio.rider.reactions,
    beat: studio.beat ? beatFrom(song, studio.musicStart) : null,
  });
}
