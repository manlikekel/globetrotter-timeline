import { cuesOf, type Timeline } from "./timeline";

const RATE = 48000;

export type Song = { buffer: AudioBuffer; beat: { period: number; offset: number } | null };

/** Decodes a song and finds its beat. */
export async function loadSong(blob: Blob): Promise<Song> {
  const ctx = new OfflineAudioContext(2, 1, RATE);
  const buffer = await ctx.decodeAudioData(await blob.arrayBuffer());
  const n = Math.min(buffer.length, RATE * 90);
  const mono = new Float32Array(n);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < n; i++) mono[i]! += data[i]! / buffer.numberOfChannels;
  }
  return { buffer, beat: findBeat(mono, buffer.sampleRate) };
}

/** Steady pulse of a song: seconds between beats and where the first one falls. Null if unclear. */
export function findBeat(mono: Float32Array, rate: number) {
  const hop = Math.round(rate / 100);
  const count = Math.floor(mono.length / hop);
  if (count < 400) return null;
  const rise = new Float32Array(count);
  let before = 0;
  for (let i = 0; i < count; i++) {
    let sum = 0;
    // A gentle low-pass favours the kick drum over the vocals.
    let low = 0;
    for (let j = i * hop; j < (i + 1) * hop; j++) {
      low += 0.05 * (mono[j]! - low);
      sum += low * low;
    }
    const level = Math.log1p(1000 * Math.sqrt(sum / hop));
    rise[i] = Math.max(0, level - before);
    before = level;
  }
  const mean = rise.reduce((a, b) => a + b, 0) / count;
  for (let i = 0; i < count; i++) rise[i]! -= mean;
  const power = rise.reduce((a, b) => a + b * b, 0);
  if (power < 1e-6) return null;

  // Tempos from 70 to 170 beats a minute, in hundredths of a hop.
  const at = (x: number) => {
    const i = Math.floor(x);
    const f = x - i;
    return (rise[i] ?? 0) * (1 - f) + (rise[i + 1] ?? 0) * f;
  };
  let best = { score: -Infinity, lag: 0 };
  for (let bpm = 70; bpm <= 170; bpm += 0.25) {
    const lag = 6000 / bpm;
    let score = 0;
    for (const m of [1, 2, 4]) {
      let sum = 0;
      for (let i = 0; i + lag * m < count - 1; i++) sum += rise[i]! * at(i + lag * m);
      score += sum / power / m;
    }
    // Lean towards the tempo people would tap.
    score *= Math.exp(-0.5 * (Math.log2(bpm / 115) / 0.9) ** 2);
    if (score > best.score) best = { score, lag };
  }
  if (best.score < 0.12) return null;
  // Then line a comb up with the whole passage, nudging the tempo until it stays in step.
  let phase = { score: -Infinity, at: 0, lag: best.lag };
  for (let nudge = -30; nudge <= 30; nudge++) {
    const lag = best.lag * (1 + nudge / 2000);
    const teeth = Math.floor((count - 1) / lag);
    for (let p = 0; p < lag; p += 0.5) {
      let score = 0;
      for (let k = 0; k < teeth; k++) score += at(p + k * lag);
      if (score / teeth > phase.score) phase = { score: score / teeth, at: p, lag };
    }
  }
  return { period: phase.lag / 100, offset: phase.at / 100 };
}

/** The song's beats measured from the start of the film. */
export function beatFrom(song: Song | null, musicStart: number) {
  if (!song?.beat) return null;
  const { period, offset } = song.beat;
  return { period, offset: (((offset - musicStart) % period) + period) % period };
}

type Mix = { effects: boolean; song: Song | null; musicStart: number };

/** Renders the whole soundtrack, or null for a silent film. */
export async function renderSound(tl: Timeline, mix: Mix): Promise<AudioBuffer | null> {
  if ((!mix.effects && !mix.song) || !tl.duration) return null;
  const ctx = new OfflineAudioContext(2, Math.ceil(tl.duration * RATE), RATE);
  const master = ctx.createDynamicsCompressor();
  master.threshold.value = -10;
  master.ratio.value = 6;
  // A little headroom, so loud songs don't crackle.
  const level = ctx.createGain();
  level.gain.value = 0.85;
  master.connect(level).connect(ctx.destination);
  const fade = ctx.createGain();
  fade.gain.setValueAtTime(1, Math.max(0, tl.duration - 1.4));
  fade.gain.linearRampToValueAtTime(0, tl.duration);
  fade.connect(master);

  if (mix.song) {
    const src = ctx.createBufferSource();
    src.buffer = mix.song.buffer;
    src.loop = true;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, 0);
    g.gain.linearRampToValueAtTime(0.75, 0.08);
    src.connect(g).connect(fade);
    src.start(0, Math.min(mix.musicStart, Math.max(0, mix.song.buffer.duration - 1)));
  }
  if (mix.effects) {
    const fx = ctx.createGain();
    fx.gain.value = mix.song ? 0.55 : 1;
    fx.connect(fade);
    const noise = noiseBuffer(ctx);
    for (const cue of cuesOf(tl)) play(ctx, fx, noise, cue.kind, cue.at, cue.dur ?? 0);
  }
  return ctx.startRendering();
}

function noiseBuffer(ctx: BaseAudioContext) {
  const b = ctx.createBuffer(1, RATE * 4, RATE);
  const d = b.getChannelData(0);
  let seed = 1234567;
  for (let i = 0; i < d.length; i++) {
    seed = (seed * 16807) % 2147483647;
    d[i] = (seed / 2147483647) * 2 - 1;
  }
  return b;
}

function play(
  ctx: BaseAudioContext,
  out: AudioNode,
  noise: AudioBuffer,
  kind: ReturnType<typeof cuesOf>[number]["kind"],
  t: number,
  dur: number,
) {
  /** Filtered noise with a loudness curve given as [seconds after t, gain] points. */
  const hiss = (
    type: BiquadFilterType,
    freqs: [number, number][],
    gains: [number, number][],
    q = 0.7,
  ) => {
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(freqs[0]![1], t);
    for (const [at, hz] of freqs.slice(1)) f.frequency.exponentialRampToValueAtTime(hz, t + at);
    const g = ctx.createGain();
    g.gain.setValueAtTime(gains[0]![1], t);
    for (const [at, v] of gains.slice(1)) g.gain.linearRampToValueAtTime(v, t + at);
    src.connect(f).connect(g).connect(out);
    src.start(t, (t * 0.37) % 3);
    src.stop(t + gains.at(-1)![0] + 0.02);
  };
  const tone = (hz: number, at: number, length: number, gain: number, end = hz) => {
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(hz, t + at);
    o.frequency.exponentialRampToValueAtTime(end, t + at + length);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t + at);
    g.gain.exponentialRampToValueAtTime(gain, t + at + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + at + length);
    o.connect(g).connect(out);
    o.start(t + at);
    o.stop(t + at + length + 0.02);
  };
  switch (kind) {
    case "flight": {
      // Take-off roar, settling into a cabin hum, easing off for the landing.
      const up = Math.min(1.1, dur * 0.35);
      const down = dur - Math.min(0.6, dur * 0.25);
      hiss(
        "lowpass",
        [
          [0, 180],
          [up, 1100],
          [Math.max(up + 0.05, up * 1.8), 420],
          [dur, 260],
        ],
        [
          [0, 0],
          [up * 0.7, 0.5],
          [Math.max(up, up * 1.5), 0.2],
          [Math.max(up * 1.5 + 0.01, down), 0.16],
          [dur, 0.03],
        ],
      );
      hiss(
        "bandpass",
        [
          [0, 700],
          [up, 2600],
          [dur, 1500],
        ],
        [
          [0, 0],
          [up * 0.8, 0.06],
          [Math.max(up, up * 1.6), 0.015],
          [dur, 0],
        ],
        5,
      );
      break;
    }
    case "drive": {
      const o = ctx.createOscillator();
      o.type = "sawtooth";
      // Up through the gears
      for (let i = 0; i < 3; i++) {
        const from = t + (dur * i) / 3;
        o.frequency.setValueAtTime(62 + i * 10, from);
        o.frequency.linearRampToValueAtTime(104 + i * 8, from + dur / 3 - 0.03);
      }
      const f = ctx.createBiquadFilter();
      f.frequency.value = 420;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(0.22, t + 0.15);
      g.gain.setValueAtTime(0.22, t + Math.max(0.16, dur - 0.3));
      g.gain.linearRampToValueAtTime(0, t + dur);
      o.connect(f).connect(g).connect(out);
      o.start(t);
      o.stop(t + dur + 0.02);
      break;
    }
    case "rail":
      for (let at = 0; at < dur - 0.2; at += 0.42)
        for (const second of [0, 0.11]) {
          tone(170, at + second, 0.06, 0.22, 90);
        }
      hiss(
        "bandpass",
        [
          [0, 500],
          [dur, 500],
        ],
        [
          [0, 0],
          [0.3, 0.09],
          [Math.max(0.31, dur - 0.3), 0.09],
          [dur, 0],
        ],
      );
      break;
    case "sail":
      hiss(
        "lowpass",
        [
          [0, 380],
          [dur / 2, 950],
          [dur, 380],
        ],
        [
          [0, 0],
          [dur * 0.25, 0.26],
          [dur * 0.5, 0.1],
          [dur * 0.75, 0.26],
          [dur, 0],
        ],
      );
      tone(74, 0, dur, 0.12);
      break;
    case "beep":
      for (const at of [0, 0.16]) {
        tone(415, at, 0.11, 0.18);
        tone(523, at, 0.11, 0.18);
      }
      break;
    case "bell":
      for (const at of [0, 0.22, 0.44]) tone(1180, at, 0.4, 0.14);
      break;
    case "horn":
      tone(146, 0, 0.8, 0.32);
      tone(110, 0, 0.8, 0.32);
      break;
    case "land":
      hiss(
        "bandpass",
        [
          [0, 2600],
          [0.13, 1500],
        ],
        [
          [0, 0.5],
          [0.13, 0],
        ],
        5,
      );
      hiss(
        "bandpass",
        [
          [0, 2300],
          [0.32, 1300],
        ],
        [
          [0, 0],
          [0.17, 0],
          [0.18, 0.3],
          [0.32, 0],
        ],
        5,
      );
      tone(90, 0, 0.25, 0.5, 45);
      break;
    case "ding":
      tone(659, 0, 0.9, 0.16);
      tone(523, 0.28, 1.2, 0.16);
      break;
    case "stamp":
      tone(150, 0, 0.18, 0.8, 50);
      hiss(
        "lowpass",
        [
          [0, 2200],
          [0.09, 300],
        ],
        [
          [0, 0.6],
          [0.09, 0],
        ],
      );
      break;
    case "photo":
      hiss(
        "highpass",
        [
          [0, 3000],
          [0.03, 3000],
        ],
        [
          [0, 0.3],
          [0.03, 0],
        ],
      );
      hiss(
        "highpass",
        [
          [0, 2200],
          [0.11, 2200],
        ],
        [
          [0, 0],
          [0.075, 0],
          [0.08, 0.25],
          [0.11, 0],
        ],
      );
      break;
    case "tear":
      hiss(
        "bandpass",
        [
          [0, 1800],
          [0.4, 5200],
        ],
        [
          [0, 0.05],
          [0.05, 0.35],
          [0.3, 0.25],
          [0.42, 0],
        ],
        1.2,
      );
      break;
    case "whoosh":
      hiss(
        "bandpass",
        [
          [0, 250],
          [dur * 0.7, 1400],
          [dur, 500],
        ],
        [
          [0, 0],
          [dur * 0.7, 0.3],
          [dur, 0],
        ],
        1,
      );
      break;
    case "finale":
      hiss(
        "bandpass",
        [
          [0, 900],
          [1.2, 250],
        ],
        [
          [0, 0.2],
          [1.2, 0],
        ],
        1,
      );
      [523, 659, 784, 1047].forEach((hz, i) => tone(hz, 0.9 + i * 0.09, 1.8, 0.09));
      break;
  }
}
