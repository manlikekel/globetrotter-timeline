import { Download, ImageIcon, Monitor, Share2, Smartphone, Square } from "lucide-react";
import { useEffect, useMemo } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VIDEO_FORMATS, type VideoFormat } from "@/lib/globe/encode";

const ICONS: Record<string, typeof Monitor> = { wide: Monitor, tall: Smartphone, square: Square };
const length = (s: number) =>
  s < 60 ? `${Math.round(s)} seconds` : `${Math.floor(s / 60)} min ${Math.round(s % 60)} s`;

export function ExportDialog({
  open,
  onOpenChange,
  seconds,
  onVideo,
  onCover,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seconds: number;
  onVideo: (format: VideoFormat) => void;
  onCover: (format: VideoFormat) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal">Export</DialogTitle>
          <DialogDescription>
            Your video will be Full HD and {length(seconds)} long. Pick the shape for where you'll
            post it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {VIDEO_FORMATS.map((f) => {
            const Icon = ICONS[f.id] ?? Monitor;
            return (
              <button
                key={f.id}
                onClick={() => onVideo(f)}
                className="card-lift flex items-center gap-4 rounded-xl border bg-card px-4 py-3 text-left"
              >
                <Icon className="h-6 w-6 shrink-0 text-primary" />
                <span>
                  <span className="block font-semibold">{f.name}</span>
                  <span className="block text-sm text-muted-foreground">{f.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
        <div>
          <p className="mb-2 text-sm text-muted-foreground">Or a cover picture</p>
          <div className="grid grid-cols-2 gap-2">
            {VIDEO_FORMATS.filter((f) => f.id !== "square").map((f) => (
              <button
                key={f.id}
                onClick={() => onCover(f)}
                className="btn-ghost flex items-center justify-center gap-2 text-sm"
              >
                <ImageIcon className="h-4 w-4" /> {f.id === "wide" ? "Thumbnail" : "Story"}
              </button>
            ))}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Finished video or picture, ready to share or save. */
export function ResultDialog({ file, onClose }: { file: File | null; onClose: () => void }) {
  const url = useMemo(() => (file ? URL.createObjectURL(file) : ""), [file]);
  useEffect(
    () => () => {
      // Kept a little longer so a download that has just started can finish.
      if (url) setTimeout(() => URL.revokeObjectURL(url), 60_000);
    },
    [url],
  );
  if (!file) return null;
  const video = file.type.startsWith("video/");
  const canShare = !!navigator.canShare?.({ files: [file] });
  const share = async () => {
    try {
      await navigator.share({ files: [file] });
    } catch (e) {
      if (!(e instanceof DOMException && e.name === "AbortError"))
        toast.error("Sharing didn't work here. Download it and post it from your gallery.");
    }
  };
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal">
            {video ? "Your video is ready" : "Your cover is ready"}
          </DialogTitle>
          <DialogDescription>{(file.size / 1e6).toFixed(1)} MB</DialogDescription>
        </DialogHeader>
        {video ? (
          <video src={url} controls playsInline className="mx-auto max-h-[52dvh] rounded-xl" />
        ) : (
          <img src={url} alt="Cover preview" className="mx-auto max-h-[52dvh] rounded-xl" />
        )}
        <div className="flex gap-2">
          {canShare && (
            <button
              onClick={share}
              className="btn-primary flex flex-1 items-center justify-center gap-2"
            >
              <Share2 className="h-4 w-4" /> Share
            </button>
          )}
          <a
            href={url}
            download={file.name}
            className={`${canShare ? "btn-ghost" : "btn-primary"} flex flex-1 items-center justify-center gap-2`}
          >
            <Download className="h-4 w-4" /> Download
          </a>
        </div>
      </DialogContent>
    </Dialog>
  );
}
