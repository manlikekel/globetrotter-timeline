import {
  BufferTarget,
  CanvasSource,
  getFirstEncodableVideoCodec,
  Mp4OutputFormat,
  Output,
  WebMOutputFormat,
} from "mediabunny";

export type VideoFormat = { id: string; name: string; hint: string; width: number; height: number };
export const VIDEO_FORMATS: VideoFormat[] = [
  { id: "wide", name: "Landscape", hint: "YouTube, TV · 1920 × 1080", width: 1920, height: 1080 },
  {
    id: "tall",
    name: "Vertical",
    hint: "Reels, TikTok, Shorts, Status · 1080 × 1920",
    width: 1080,
    height: 1920,
  },
  { id: "square", name: "Square", hint: "Feed posts · 1080 × 1080", width: 1080, height: 1080 },
];

const FPS = 30;
const BITRATE = 12_000_000;

type Job = {
  canvas: HTMLCanvasElement;
  duration: number;
  /** Paints the film at `time` seconds onto the canvas. */
  draw: (time: number) => void;
  onProgress: (done: number) => void;
  signal: AbortSignal;
};

/**
 * Renders every frame in turn and encodes it, so the film is smooth however slow the device is.
 * Browsers without WebCodecs fall back to recording the canvas in real time.
 */
export async function encodeVideo(job: Job): Promise<Blob> {
  const { width, height } = job.canvas;
  const size = { width, height, bitrate: BITRATE };
  const webCodecs = typeof VideoEncoder !== "undefined";
  // H.264 in MP4 plays everywhere, WhatsApp and phones included. WebM is for browsers without it.
  const avc = webCodecs ? await getFirstEncodableVideoCodec(["avc"], size) : null;
  const codec = avc ?? (webCodecs ? await getFirstEncodableVideoCodec(["vp9", "vp8"], size) : null);
  if (!codec) return recordLive(job);

  const target = new BufferTarget();
  const output = new Output({
    format: avc ? new Mp4OutputFormat({ fastStart: "in-memory" }) : new WebMOutputFormat(),
    target,
  });
  const source = new CanvasSource(job.canvas, { codec, bitrate: BITRATE, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  try {
    await output.start();
    const frames = Math.ceil(job.duration * FPS);
    let breath = performance.now();
    for (let i = 0; i < frames; i++) {
      job.signal.throwIfAborted();
      job.draw(i / FPS);
      await source.add(i / FPS, 1 / FPS);
      job.onProgress((i + 1) / frames);
      if (performance.now() - breath > 40) {
        // Let the page repaint and the Cancel button respond.
        await new Promise((r) => setTimeout(r));
        breath = performance.now();
      }
    }
    await output.finalize();
  } catch (e) {
    if (output.state !== "finalized" && output.state !== "canceled")
      await output.cancel().catch(() => {});
    throw e;
  }
  return new Blob([target.buffer!], { type: avc ? "video/mp4" : "video/webm" });
}

async function recordLive({ canvas, duration, draw, onProgress, signal }: Job): Promise<Blob> {
  if (typeof MediaRecorder === "undefined" || !canvas.captureStream)
    throw new Error("This browser can't create videos. Try the latest Chrome, Edge or Safari.");
  const type = ["video/mp4", "video/webm;codecs=vp9", "video/webm"].find((t) =>
    MediaRecorder.isTypeSupported(t),
  );
  draw(0);
  const stream = canvas.captureStream(FPS);
  const rec = new MediaRecorder(stream, {
    videoBitsPerSecond: BITRATE,
    ...(type ? { mimeType: type } : {}),
  });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
  const stopped = new Promise<void>((resolve, reject) => {
    rec.onstop = () => resolve();
    rec.onerror = () => reject(new Error("Recording failed. Please try again."));
  });
  rec.start(1000);
  try {
    await new Promise<void>((resolve, reject) => {
      const start = performance.now();
      const step = (now: number) => {
        if (signal.aborted) return reject(signal.reason);
        const t = Math.max(0, now - start) / 1000;
        draw(Math.min(t, duration));
        onProgress(Math.min(1, t / duration));
        if (t < duration) requestAnimationFrame(step);
        else resolve();
      };
      requestAnimationFrame(step);
    });
  } finally {
    if (rec.state !== "inactive") rec.stop();
    await stopped.finally(() => stream.getTracks().forEach((t) => t.stop()));
  }
  return new Blob(chunks, { type: rec.mimeType || "video/webm" });
}
