import { Download, Play, Square, X } from "lucide-react";
import {
  forwardRef,
  lazy,
  Suspense,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { toast } from "sonner";
import { ExportDialog, ResultDialog } from "@/components/ExportDialog";
import type { TripGlobeHandle } from "@/components/TripGlobe";
import { Progress } from "@/components/ui/progress";
import type { VideoFormat } from "@/lib/globe/encode";
import { filmOf } from "@/lib/globe/film";
import type { Song } from "@/lib/globe/sound";
import type { LoadedMedia } from "@/lib/media";
import type { Studio } from "@/lib/studio";
import type { LatLng, Stop } from "@/lib/trip";

const TripGlobe = lazy(() => import("@/components/TripGlobe"));
type Busy = null | { kind: "playing" } | { kind: "cover" } | { kind: "exporting"; done: number };
export type FilmStageHandle = { focus: (at: LatLng) => void };

/** The globe with its replay and export controls, wherever a trip is shown. */
export const FilmStage = forwardRef<
  FilmStageHandle,
  {
    title: string;
    stops: Stop[];
    draft?: (LatLng & { country: string }) | null;
    studio: Studio;
    media: LoadedMedia[];
    song: Song | null;
    trips?: number;
    onBusy?: (busy: boolean) => void;
    /** Extra buttons beside Replay and Export. */
    actions?: ReactNode;
  }
>(({ title, stops, draft = null, studio, media, song, trips = 0, onBusy, actions }, ref) => {
  const globe = useRef<TripGlobeHandle>(null);
  const cancel = useRef<AbortController | null>(null);
  const [busy, show] = useState<Busy>(null);
  const [choosing, setChoosing] = useState(false);
  const [result, setResult] = useState<File | null>(null);
  const seconds = useMemo(
    () => filmOf(stops, studio, media, song).duration,
    [stops, studio, media, song],
  );
  useImperativeHandle(ref, () => ({ focus: (at) => globe.current?.focus(at) }), []);

  const setBusy = (next: Busy) => {
    show(next);
    onBusy?.(!!next);
  };
  const replay = async () => {
    setBusy({ kind: "playing" });
    await globe.current?.play();
    setBusy(null);
  };
  const file = (blob: Blob, format: VideoFormat, ending: string) => {
    const safe = title.replace(/[\\/:*?"<>|]+/g, " ").trim() || "My trip";
    return new File([blob], `${safe} - ${format.name.toLowerCase()}.${ending}`, {
      type: blob.type,
    });
  };
  const exportCover = async (format: VideoFormat) => {
    setChoosing(false);
    if (!globe.current) return;
    setBusy({ kind: "cover" });
    try {
      setResult(file(await globe.current.exportCover(format), format, "jpg"));
    } catch (e) {
      console.error(e);
      toast.error("The picture couldn't be created. Please try again.");
    } finally {
      setBusy(null);
    }
  };
  const exportVideo = async (format: VideoFormat) => {
    setChoosing(false);
    if (!globe.current) return;
    const job = new AbortController();
    cancel.current = job;
    setBusy({ kind: "exporting", done: 0 });
    try {
      let shown = -1;
      const blob = await globe.current.exportVideo(
        format,
        (done) => {
          const pct = Math.floor(done * 100);
          if (pct === shown) return;
          shown = pct;
          show({ kind: "exporting", done: pct });
        },
        job.signal,
      );
      setResult(file(blob, format, blob.type.includes("mp4") ? "mp4" : "webm"));
    } catch (e) {
      if (!job.signal.aborted) {
        console.error(e);
        toast.error(
          e instanceof Error ? e.message : "The video couldn't be created. Please try again.",
        );
      }
    } finally {
      cancel.current = null;
      setBusy(null);
    }
  };

  return (
    <>
      <Suspense fallback={null}>
        <TripGlobe
          ref={globe}
          title={title}
          stops={stops}
          draft={draft}
          studio={studio}
          media={media}
          song={song}
          trips={trips}
        />
      </Suspense>
      {busy?.kind === "exporting" && (
        <div className="glass absolute left-1/2 top-4 w-72 max-w-[90%] -translate-x-1/2 rounded-2xl px-4 py-3 text-sm">
          <div className="flex items-center justify-between">
            <span role="status">Creating your video… {busy.done}%</span>
            <button
              className="icon-btn -mr-2"
              aria-label="Cancel export"
              onClick={() => cancel.current?.abort()}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <Progress value={busy.done} className="mt-1" aria-label="Export progress" />
          <p className="mt-2 text-xs text-muted-foreground">
            Keep this tab open until it finishes.
          </p>
        </div>
      )}
      {stops.length > 1 && busy?.kind !== "exporting" && busy?.kind !== "cover" && (
        <div className="absolute bottom-4 left-1/2 flex -translate-x-1/2 gap-2 whitespace-nowrap">
          {busy ? (
            <button
              className="btn-ghost glass flex items-center gap-2"
              onClick={() => globe.current?.stop()}
            >
              <Square className="h-4 w-4" /> Stop
            </button>
          ) : (
            <>
              <button className="btn-ghost glass flex items-center gap-2" onClick={replay}>
                <Play className="h-4 w-4" /> Replay
              </button>
              <button
                className="btn-primary flex items-center gap-2"
                onClick={() => setChoosing(true)}
              >
                <Download className="h-4 w-4" /> Export
              </button>
              {actions}
            </>
          )}
        </div>
      )}
      <ExportDialog
        open={choosing}
        onOpenChange={setChoosing}
        seconds={seconds}
        onVideo={(f) => void exportVideo(f)}
        onCover={(f) => void exportCover(f)}
      />
      <ResultDialog file={result} onClose={() => setResult(null)} />
    </>
  );
});
FilmStage.displayName = "FilmStage";
