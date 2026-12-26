import { Monitor, Smartphone, Square } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { VIDEO_FORMATS, type VideoFormat } from "@/lib/globe/encode";

const ICONS: Record<string, typeof Monitor> = { wide: Monitor, tall: Smartphone, square: Square };

export function ExportDialog({
  open,
  onOpenChange,
  seconds,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  seconds: number;
  onPick: (format: VideoFormat) => void;
}) {
  const length =
    seconds < 60
      ? `${Math.round(seconds)} seconds`
      : `${Math.floor(seconds / 60)} min ${Math.round(seconds % 60)} s`;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-3xl font-normal">Export video</DialogTitle>
          <DialogDescription>
            Full HD, {length} long. Pick the shape for where you'll post it.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-2">
          {VIDEO_FORMATS.map((f) => {
            const Icon = ICONS[f.id] ?? Monitor;
            return (
              <button
                key={f.id}
                onClick={() => onPick(f)}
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
      </DialogContent>
    </Dialog>
  );
}
