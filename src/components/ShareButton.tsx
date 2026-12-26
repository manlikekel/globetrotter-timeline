import { Check, Copy, Link2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { shareLink, type SharedTrip } from "@/lib/share";

/** Makes a link anyone can open to watch the trip. */
export function ShareButton({ trip }: { trip: SharedTrip }) {
  const [link, setLink] = useState("");
  const [copied, setCopied] = useState(false);
  const make = async () => {
    try {
      setCopied(false);
      setLink(await shareLink(trip));
    } catch (e) {
      console.error(e);
      toast.error("This browser can't make share links. Try updating it.");
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      toast("Select the link and copy it.");
    }
  };
  return (
    <>
      <button className="btn-ghost glass flex items-center gap-2" onClick={() => void make()}>
        <Link2 className="h-4 w-4" /> <span className="hidden sm:inline">Share</span>
        <span className="sr-only sm:hidden">Share</span>
      </button>
      <Dialog open={!!link} onOpenChange={(open) => !open && setLink("")}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="font-display text-3xl font-normal">Share this trip</DialogTitle>
            <DialogDescription>
              Anyone with this link can watch the trip and see its places and dates. Your photos and
              music aren't included. The link shows the trip as it is now, so make a new one after
              changes.
            </DialogDescription>
          </DialogHeader>
          <input
            className="field"
            readOnly
            value={link}
            aria-label="Share link"
            onFocus={(e) => e.target.select()}
          />
          <div className="flex gap-2">
            <button
              className="btn-primary flex flex-1 items-center justify-center gap-2"
              onClick={() => void copy()}
            >
              {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              {copied ? "Copied" : "Copy link"}
            </button>
            {"share" in navigator && (
              <button
                className="btn-ghost flex-1"
                onClick={() =>
                  void navigator.share({ title: trip.name, url: link }).catch(() => {})
                }
              >
                Send to…
              </button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
