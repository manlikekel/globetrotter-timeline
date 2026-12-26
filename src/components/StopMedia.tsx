import { Camera, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { MAX_PER_STOP, type LoadedMedia } from "@/lib/media";

function Thumb({
  item,
  onRemove,
  name,
}: {
  item: LoadedMedia;
  onRemove: () => void;
  name: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const pic = item.frames[0];
    if (!pic || !canvas.current) return;
    const side = Math.min(pic.width, pic.height);
    canvas.current
      .getContext("2d")!
      .drawImage(pic, (pic.width - side) / 2, (pic.height - side) / 2, side, side, 0, 0, 96, 96);
  }, [item]);
  return (
    <span className="relative">
      <canvas ref={canvas} width={96} height={96} className="h-11 w-11 rounded-md" />
      <button
        type="button"
        onClick={onRemove}
        aria-label={`Remove ${item.clip ? "clip" : "photo"} from ${name}`}
        className="absolute -right-1.5 -top-1.5 grid h-5 w-5 place-items-center rounded-full bg-background text-foreground"
      >
        <X className="h-3 w-3" />
      </button>
    </span>
  );
}

/** Photos and clips that pop up when the plane lands at this stop. */
export function StopMedia({
  name,
  items,
  busy,
  onAdd,
  onRemove,
}: {
  name: string;
  items: LoadedMedia[];
  busy: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (id: string) => void;
}) {
  return (
    <div className="ml-9 mt-1.5 flex flex-wrap items-center gap-2.5">
      {items.map((m) => (
        <Thumb key={m.id} item={m} name={name} onRemove={() => onRemove(m.id)} />
      ))}
      {items.length < MAX_PER_STOP && (
        <label className="flex cursor-pointer items-center gap-1.5 rounded-md py-1 text-xs text-muted-foreground focus-within:text-foreground hover:text-foreground">
          <Camera className="h-3.5 w-3.5" />
          {busy ? "Adding…" : items.length ? "Add more" : "Add photos or clips"}
          <input
            type="file"
            accept="image/*,video/*"
            multiple
            disabled={busy}
            className="sr-only"
            aria-label={`Add photos or clips to ${name}`}
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              e.target.value = "";
              if (files.length) onAdd(files);
            }}
          />
        </label>
      )}
    </div>
  );
}
