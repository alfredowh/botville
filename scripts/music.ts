// Botville's background music: two original, royalty-free instrumental tracks synthesized here
// from code (no samples, no recordings), in the genre of cosy life-sim soundtracks: a playful
// light orchestral-pop piece and a light bossa-lounge piece. Melodies, chords and arrangement are
// written in this file; the same seed gives the same audio.
//
//   npm run music        # -> public/audio/tidy-morning.mp3, public/audio/sofa-bossa.mp3 (needs ffmpeg)
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Rng } from "../src/core/rng";

const SR = 44100;
const root = join(import.meta.dirname, "..");
const outDir = join(root, "public", "audio");

/** [beat within the bar, length in beats, MIDI note] */
type N = [number, number, number];
const hz = (m: number) => 440 * 2 ** ((m - 69) / 12);

class Track {
  readonly L: Float32Array;
  readonly R: Float32Array;
  readonly beat: number;
  constructor(
    readonly bpm: number,
    seconds: number,
    readonly rng: Rng,
  ) {
    this.L = new Float32Array(Math.ceil(seconds * SR));
    this.R = new Float32Array(Math.ceil(seconds * SR));
    this.beat = 60 / bpm;
  }
  /** add a mono voice at time t (s), gain and pan (-1 left .. 1 right) */
  add(t: number, v: Float32Array, gain: number, pan = 0): void {
    const i0 = Math.round(t * SR);
    const gl = gain * Math.cos(((pan + 1) * Math.PI) / 4);
    const gr = gain * Math.sin(((pan + 1) * Math.PI) / 4);
    for (let i = 0; i < v.length; i++) {
      const k = i0 + i;
      if (k < 0 || k >= this.L.length) continue;
      const s = v[i] ?? 0;
      this.L[k] = (this.L[k] ?? 0) + s * gl;
      this.R[k] = (this.R[k] ?? 0) + s * gr;
    }
  }
  /** a little timing and velocity life, so it does not sound like a sequencer */
  human(t: number, amount = 0.008): number {
    return t + (this.rng.next() - 0.5) * amount;
  }
  vel(base: number, spread = 0.15): number {
    return base * (1 - spread / 2 + this.rng.next() * spread);
  }
}

// ------------------------------------------------------------------ instruments

const buf = (s: number) => new Float32Array(Math.max(1, Math.round(s * SR)));

/** plucked string (Karplus-Strong): pizzicato and nylon guitar */
function pluck(rng: Rng, f: number, s: number, bright = 0.5, decay = 0.996): Float32Array {
  const out = buf(s);
  const n = Math.max(2, Math.round(SR / f));
  const ring = new Float32Array(n);
  let prev = 0;
  for (let i = 0; i < n; i++) {
    const x = rng.next() * 2 - 1;
    prev = prev + bright * (x - prev); // darker attack with low brightness
    ring[i] = prev;
  }
  let idx = 0;
  for (let i = 0; i < out.length; i++) {
    const a = ring[idx] ?? 0;
    const b = ring[(idx + 1) % n] ?? 0;
    const y = decay * 0.5 * (a + b);
    ring[idx] = y;
    out[i] = a;
    idx = (idx + 1) % n;
  }
  const rel = Math.min(out.length, Math.round(0.03 * SR));
  for (let i = 0; i < rel; i++)
    out[out.length - 1 - i] = (out[out.length - 1 - i] ?? 0) * (i / rel);
  return out;
}

/** struck bar with inharmonic partials: marimba, glockenspiel, vibraphone */
function mallet(
  f: number,
  s: number,
  partials: [number, number, number][],
  tremolo = 0,
): Float32Array {
  const out = buf(s);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const [ratio, amp, tau] of partials)
      v += amp * Math.exp(-t / tau) * Math.sin(2 * Math.PI * f * ratio * t);
    const trem = tremolo ? 1 - 0.35 * tremolo * (0.5 + 0.5 * Math.sin(2 * Math.PI * 5.2 * t)) : 1;
    out[i] = v * trem * Math.min(1, t / 0.002);
  }
  return out;
}
const MARIMBA: [number, number, number][] = [
  [1, 1, 0.45],
  [3.93, 0.32, 0.09],
  [9.2, 0.08, 0.025],
];
const GLOCK: [number, number, number][] = [
  [1, 1, 0.9],
  [2.76, 0.3, 0.35],
  [5.4, 0.12, 0.12],
];
const VIBES: [number, number, number][] = [
  [1, 1, 1.6],
  [3.99, 0.18, 0.4],
  [10.4, 0.04, 0.08],
];

/** electric piano: two-operator FM with a decaying index, plus a soft tine */
function epiano(f: number, s: number): Float32Array {
  const out = buf(s);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const idx = 1.6 * Math.exp(-t / 0.35) + 0.25;
    const env = Math.exp(-t / 1.6) * Math.min(1, t / 0.004);
    const tine = 0.18 * Math.exp(-t / 0.12) * Math.sin(2 * Math.PI * f * 7.1 * t);
    out[i] = env * (Math.sin(2 * Math.PI * f * t + idx * Math.sin(2 * Math.PI * f * t)) + tine);
  }
  const rel = Math.min(out.length, Math.round(0.08 * SR));
  for (let i = 0; i < rel; i++)
    out[out.length - 1 - i] = (out[out.length - 1 - i] ?? 0) * (i / rel);
  return out;
}

/** round upright-ish bass: sine plus a little second and third harmonic, plucked envelope */
function bass(f: number, s: number): Float32Array {
  const out = buf(s);
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const env = Math.exp(-t / 0.9) * Math.min(1, t / 0.006) * Math.min(1, (s - t) / 0.05);
    const p = 2 * Math.PI * f * t;
    out[i] =
      env * (Math.sin(p) + 0.3 * Math.sin(2 * p) * Math.exp(-t / 0.15) + 0.1 * Math.sin(3 * p));
  }
  return out;
}

/** warm string pad: detuned saws through a one-pole low-pass, slow attack and release */
function pad(rng: Rng, freqs: number[], s: number, cutoff = 1400): Float32Array {
  const out = buf(s);
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
  const phases = freqs.flatMap((f) => [0.997, 1, 1.003].map((d) => ({ f: f * d, p: rng.next() })));
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    let v = 0;
    for (const o of phases) {
      o.p = (o.p + o.f / SR) % 1;
      v += 2 * o.p - 1;
    }
    lp += a * (v / phases.length - lp);
    out[i] = lp * Math.min(1, t / 0.6) * Math.min(1, (s - t) / 0.8);
  }
  return out;
}

function noise(
  rng: Rng,
  s: number,
  shape: (t: number) => number,
  hp = 0.0,
  lpCut = 9000,
): Float32Array {
  const out = buf(s);
  const a = 1 - Math.exp((-2 * Math.PI * lpCut) / SR);
  let lp = 0;
  let prev = 0;
  for (let i = 0; i < out.length; i++) {
    const x = rng.next() * 2 - 1;
    lp += a * (x - lp);
    const y = lp - hp * prev;
    prev = lp;
    out[i] = y * shape(i / SR);
  }
  return out;
}
const kick = (s = 0.35) => {
  const out = buf(s);
  let ph = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    ph += (2 * Math.PI * (48 + 70 * Math.exp(-t / 0.03))) / SR;
    out[i] = Math.sin(ph) * Math.exp(-t / 0.12);
  }
  return out;
};
const shaker = (rng: Rng) =>
  noise(rng, 0.09, (t) => Math.min(1, t / 0.01) * Math.exp(-t / 0.025), 0.9, 11000);
const brush = (rng: Rng, s: number) =>
  noise(rng, s, (t) => Math.sin((Math.PI * t) / s) ** 2 * 0.6, 0.6, 5000);
const rim = (rng: Rng) => {
  const n = noise(rng, 0.05, (t) => Math.exp(-t / 0.006), 0.95, 7000);
  const out = buf(0.05);
  for (let i = 0; i < out.length; i++)
    out[i] = (n[i] ?? 0) + 0.6 * Math.sin((2 * Math.PI * 1750 * i) / SR) * Math.exp(-i / SR / 0.01);
  return out;
};

// ------------------------------------------------------------------ mixing

/** small stereo room (Schroeder: four combs, two all-passes per side) */
function reverb(L: Float32Array, R: Float32Array, wet: number): void {
  const proc = (x: Float32Array, off: number) => {
    const out = new Float32Array(x.length);
    for (const d0 of [1116, 1188, 1277, 1356]) {
      const d = d0 + off;
      const line = new Float32Array(d);
      let k = 0;
      let damp = 0;
      for (let i = 0; i < x.length; i++) {
        const y = line[k] ?? 0;
        damp = y * 0.7 + damp * 0.3;
        line[k] = (x[i] ?? 0) + damp * 0.8;
        out[i] = (out[i] ?? 0) + y / 4;
        k = (k + 1) % d;
      }
    }
    for (const d0 of [556, 441]) {
      const d = d0 + off;
      const line = new Float32Array(d);
      let k = 0;
      for (let i = 0; i < out.length; i++) {
        const b = line[k] ?? 0;
        const v = out[i] ?? 0;
        line[k] = v + b * 0.5;
        out[i] = b - v * 0.5;
        k = (k + 1) % d;
      }
    }
    return out;
  };
  const wl = proc(L, 0);
  const wr = proc(R, 23);
  for (let i = 0; i < L.length; i++) {
    L[i] = (L[i] ?? 0) + wet * (wl[i] ?? 0);
    R[i] = (R[i] ?? 0) + wet * (wr[i] ?? 0);
  }
}

/** fades, gentle saturation and a quiet background level (peak -3 dBFS) */
function master(tr: Track, fadeIn = 1.5, fadeOut = 4): void {
  const n = tr.L.length;
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / SR;
    const g = Math.min(1, t / fadeIn) * Math.min(1, (n / SR - t) / fadeOut);
    tr.L[i] = Math.tanh((tr.L[i] ?? 0) * 1.2) * g;
    tr.R[i] = Math.tanh((tr.R[i] ?? 0) * 1.2) * g;
    peak = Math.max(peak, Math.abs(tr.L[i] ?? 0), Math.abs(tr.R[i] ?? 0));
  }
  const k = 0.708 / Math.max(peak, 1e-6);
  for (let i = 0; i < n; i++) {
    tr.L[i] = (tr.L[i] ?? 0) * k;
    tr.R[i] = (tr.R[i] ?? 0) * k;
  }
}

function writeMp3(tr: Track, name: string, title: string): void {
  const n = tr.L.length;
  const wav = Buffer.alloc(44 + n * 4);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + n * 4, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(2, 22);
  wav.writeUInt32LE(SR, 24);
  wav.writeUInt32LE(SR * 4, 28);
  wav.writeUInt16LE(4, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) {
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, tr.L[i] ?? 0)) * 32767), 44 + i * 4);
    wav.writeInt16LE(Math.round(Math.max(-1, Math.min(1, tr.R[i] ?? 0)) * 32767), 46 + i * 4);
  }
  const tmp = join(tmpdir(), `botville-${name}.wav`);
  writeFileSync(tmp, wav);
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-i",
    tmp,
    "-codec:a",
    "libmp3lame",
    "-b:a",
    "112k",
    "-metadata",
    `title=${title}`,
    "-metadata",
    "artist=Botville (generated by scripts/music.ts)",
    join(outDir, `${name}.mp3`),
  ]);
  rmSync(tmp);
  console.log(`public/audio/${name}.mp3: ${(n / SR).toFixed(1)} s`);
}

// ------------------------------------------------------------------ track 1: Tidy Morning
// Playful light orchestral-pop in F major, 112 bpm: marimba melody, pizzicato arpeggios, string
// pad, round bass, soft kick and shaker; a glockenspiel joins in the middle section.

function tidyMorning(): Track {
  const F = 53;
  // chords as MIDI roots plus triad/seventh intervals
  const ch: Record<string, number[]> = {
    F: [53, 57, 60, 64],
    Am: [57, 60, 64, 67],
    Bb: [58, 62, 65, 69],
    C: [60, 64, 67, 70],
    Dm: [62, 65, 69, 72],
    Gm7: [55, 58, 62, 65],
    C7: [60, 64, 67, 70],
  };
  const A = ["F", "Am", "Bb", "C", "F", "Dm", "Gm7", "C7"];
  const A2 = ["F", "Am", "Bb", "C", "F", "Dm", "Gm7", "F"];
  const B = ["Bb", "C", "Am", "Dm", "Gm7", "C", "F", "F"];
  const melA: N[][] = [
    [
      [0, 0.5, 72],
      [1, 0.5, 69],
      [2, 0.5, 65],
      [3, 0.25, 69],
      [3.5, 0.5, 72],
    ],
    [
      [0, 1.5, 76],
      [1.5, 0.5, 74],
      [2, 1, 72],
      [3, 1, 69],
    ],
    [
      [0, 0.5, 74],
      [0.5, 0.5, 72],
      [1, 1, 70],
      [2, 0.5, 74],
      [2.5, 0.5, 77],
      [3, 1, 74],
    ],
    [
      [0, 2, 72],
      [2, 0.5, 67],
      [2.5, 0.5, 69],
      [3, 1, 70],
    ],
    [
      [0, 0.5, 69],
      [0.5, 0.5, 72],
      [1, 1, 77],
      [2, 0.5, 76],
      [2.5, 0.5, 74],
      [3, 1, 72],
    ],
    [
      [0, 1, 74],
      [1, 0.5, 69],
      [1.5, 0.5, 65],
      [2, 1, 69],
      [3, 0.5, 72],
      [3.5, 0.5, 74],
    ],
    [
      [0, 0.5, 70],
      [0.5, 0.5, 74],
      [1, 1, 77],
      [2, 1, 76],
      [3, 0.5, 74],
      [3.5, 0.5, 72],
    ],
    [
      [0, 1, 76],
      [1, 1, 72],
      [2, 1, 67],
      [3, 1, 70],
    ],
  ];
  const melA2 = [...melA.slice(0, 7), [[0, 3, 77]] as N[]];
  const melB: N[][] = [
    [
      [0, 1, 74],
      [1, 1, 77],
      [2, 2, 74],
    ],
    [
      [0, 1, 76],
      [1, 1, 79],
      [2, 2, 76],
    ],
    [
      [0, 1, 72],
      [1, 0.5, 76],
      [1.5, 0.5, 74],
      [2, 2, 72],
    ],
    [
      [0, 1, 74],
      [1, 1, 69],
      [2, 2, 77],
    ],
    [
      [0, 0.5, 79],
      [0.5, 0.5, 77],
      [1, 1, 74],
      [2, 1, 70],
      [3, 1, 74],
    ],
    [
      [0, 2, 76],
      [2, 1, 72],
      [3, 1, 79],
    ],
    [
      [0, 3, 77],
      [3, 1, 72],
    ],
    [[0, 2, 77]],
  ];
  type Sec = { chords: string[]; mel: N[][] | null; glock?: boolean; full?: boolean };
  const form: Sec[] = [
    { chords: ["F", "F"], mel: null },
    { chords: A, mel: melA },
    { chords: A2, mel: melA2, full: true },
    { chords: B, mel: melB, glock: true, full: true },
    { chords: A, mel: melA, full: true },
    { chords: A2, mel: melA2, full: true },
    {
      chords: ["F", "Bb", "C", "F"],
      mel: [
        [
          [0, 2, 72],
          [2, 2, 69],
        ],
        [
          [0, 2, 74],
          [2, 2, 70],
        ],
        [
          [0, 2, 76],
          [2, 2, 72],
        ],
        [[0, 4, 77]],
      ],
    },
  ];
  const bars = form.reduce((s, x) => s + x.chords.length, 0);
  const rng = new Rng(20261205);
  const tr = new Track(112, (bars * 4 * 60) / 112 + 4, rng);
  const b = tr.beat;
  let bar = 0;
  for (const sec of form) {
    sec.chords.forEach((name, i) => {
      const c = ch[name] ?? [F];
      const t0 = 0.3 + bar * 4 * b;
      // pad: the chord, held for the bar
      tr.add(
        t0,
        pad(
          rng,
          c.slice(0, 3).map((m) => hz(m)),
          4 * b + 0.3,
        ),
        0.07,
      );
      // bass: root on 1, fifth on 3 (an octave below the chord)
      const r = (c[0] ?? F) - 12;
      tr.add(tr.human(t0), bass(hz(r), 1.8 * b), tr.vel(0.32));
      tr.add(tr.human(t0 + 2 * b), bass(hz(r + 7), 1.8 * b), tr.vel(0.28));
      // pizzicato: eighth-note arpeggio root-fifth-octave-fifth-third-fifth-octave-fifth
      const arp = [0, 2, 3, 2, 1, 2, 3, 2].map(
        (k) => (c[Math.min(k, c.length - 1)] ?? F) + (k === 3 ? 0 : 0),
      );
      arp.forEach((m, k) => {
        const note = k === 2 || k === 6 ? (c[0] ?? F) + 12 : m;
        tr.add(
          tr.human(t0 + k * 0.5 * b),
          pluck(rng, hz(note), 0.45, 0.35, 0.993),
          tr.vel(sec.full ? 0.2 : 0.15),
          k % 2 ? 0.35 : -0.2,
        );
      });
      // percussion
      if (sec.full || sec.mel) {
        tr.add(t0, kick(), 0.35);
        tr.add(t0 + 2 * b, kick(), 0.28);
        for (let k = 0; k < 8; k++)
          tr.add(tr.human(t0 + k * 0.5 * b, 0.006), shaker(rng), tr.vel(k % 2 ? 0.05 : 0.08), 0.4);
      }
      // melody
      for (const [beat, len, m] of sec.mel?.[i] ?? []) {
        const t = tr.human(t0 + beat * b, 0.006);
        tr.add(t, mallet(hz(m), Math.max(0.5, len * b + 0.3), MARIMBA), tr.vel(0.32), -0.15);
        if (sec.glock) tr.add(t, mallet(hz(m + 12), 1.2, GLOCK), tr.vel(0.07), 0.3);
      }
      bar++;
    });
  }
  // a last held chord
  const tEnd = 0.3 + bar * 4 * b;
  tr.add(tEnd, pad(rng, [hz(53), hz(57), hz(60)], 3), 0.06);
  reverb(tr.L, tr.R, 0.22);
  master(tr);
  return tr;
}

// ------------------------------------------------------------------ track 2: Sofa Bossa
// Light bossa-lounge in G major, 132 bpm: nylon-guitar comping, electric piano, upright bass on
// the bossa pattern, rim clicks, brushes and shaker; a vibraphone melody.

function sofaBossa(): Track {
  // rootless-ish voicings (MIDI) and the bass root
  const ch: Record<string, { v: number[]; r: number }> = {
    Gmaj7: { v: [59, 62, 66, 69], r: 43 },
    Am7: { v: [60, 64, 67, 71], r: 45 },
    D7: { v: [60, 62, 66, 69], r: 38 },
    Bm7: { v: [57, 62, 66, 69], r: 47 },
    E7: { v: [56, 62, 64, 68], r: 40 },
    Cmaj7: { v: [59, 64, 67, 71], r: 36 },
    Cm6: { v: [57, 63, 67, 72], r: 36 },
    E7b9: { v: [56, 62, 65, 68], r: 40 },
  };
  const A = ["Gmaj7", "Gmaj7", "Am7", "D7", "Bm7", "E7", "Am7", "D7"];
  const B = ["Cmaj7", "Cm6", "Bm7", "E7b9", "Am7", "D7", "Gmaj7", "Gmaj7"];
  const melA: N[][] = [
    [
      [0, 1.5, 71],
      [1.5, 0.5, 74],
      [2, 2, 78],
    ],
    [
      [0, 1, 76],
      [1, 1, 74],
      [2, 2, 71],
    ],
    [
      [0, 1.5, 72],
      [1.5, 0.5, 76],
      [2, 2, 79],
    ],
    [
      [0, 1, 78],
      [1, 1, 76],
      [2, 1, 72],
      [3, 1, 69],
    ],
    [
      [0, 1.5, 74],
      [1.5, 0.5, 78],
      [2, 2, 81],
    ],
    [
      [0, 1, 80],
      [1, 1, 76],
      [2, 2, 74],
    ],
    [
      [0, 1, 72],
      [1, 0.5, 74],
      [1.5, 0.5, 76],
      [2, 2, 79],
    ],
    [[0, 3, 78]],
  ];
  const melB: N[][] = [
    [
      [0, 2, 76],
      [2, 1, 79],
      [3, 1, 83],
    ],
    [
      [0, 2, 81],
      [2, 2, 75],
    ],
    [
      [0, 1.5, 74],
      [1.5, 0.5, 78],
      [2, 2, 81],
    ],
    [
      [0, 1, 80],
      [1, 1, 77],
      [2, 2, 74],
    ],
    [
      [0, 1.5, 72],
      [1.5, 0.5, 76],
      [2, 2, 79],
    ],
    [
      [0, 1, 78],
      [1, 1, 81],
      [2, 2, 84],
    ],
    [[0, 4, 83]],
    [[0, 2, 79]],
  ];
  type Sec = { chords: string[]; mel: N[][] | null; ep?: boolean };
  const form: Sec[] = [
    { chords: A.slice(0, 4), mel: null },
    { chords: A, mel: melA },
    { chords: B, mel: melB },
    { chords: A, mel: melA, ep: true },
    { chords: B, mel: melB, ep: true },
    {
      chords: ["Gmaj7", "Cmaj7", "Am7", "D7", "Gmaj7", "Gmaj7"],
      mel: [
        [[0, 4, 79]],
        [[0, 4, 76]],
        [
          [0, 2, 72],
          [2, 2, 76],
        ],
        [[0, 4, 78]],
        [[0, 4, 79]],
        [],
      ],
    },
  ];
  const bars = form.reduce((s, x) => s + x.chords.length, 0);
  const rng = new Rng(51205);
  const tr = new Track(132, (bars * 4 * 60) / 132 + 4, rng);
  const b = tr.beat;
  let bar = 0;
  // the bossa rhythm: guitar stabs (in beats) alternate between two bars; rim clicks follow a
  // two-bar clave
  const comp = [
    [0, 1.5, 3],
    [0.5, 2, 3.5],
  ];
  const clave = [
    [0, 1.5, 3],
    [1, 2.5],
  ];
  for (const sec of form) {
    sec.chords.forEach((name, i) => {
      const c = ch[name] ?? { v: [59, 62, 66, 69], r: 43 };
      const t0 = 0.3 + bar * 4 * b;
      const odd = bar % 2;
      for (const s of comp[odd] ?? []) {
        c.v.forEach((m, k) => {
          // a strum: low to high, 12 ms apart
          tr.add(
            tr.human(t0 + s * b + k * 0.012, 0.004),
            pluck(rng, hz(m), 0.6, 0.25, 0.992),
            tr.vel(0.12),
            -0.35,
          );
        });
      }
      if (sec.ep)
        c.v.forEach((m) => {
          tr.add(tr.human(t0, 0.01), epiano(hz(m), 3.6 * b), tr.vel(0.06), 0.25);
        });
      // bass: root (dotted quarter), root on the and of 2, fifth on 3, fifth on the and of 4
      const r = c.r;
      for (const [beat, len, m] of [
        [0, 1.4, r],
        [1.5, 0.45, r],
        [2, 1.4, r + 7],
        [3.5, 0.45, r + 7],
      ] as N[]) {
        tr.add(tr.human(t0 + beat * b), bass(hz(m), len * b), tr.vel(beat % 2 ? 0.22 : 0.3));
        tr.add(t0 + beat * b, kick(0.25), beat % 2 ? 0.08 : 0.14);
      }
      if (sec.mel || bar >= 2) {
        for (const s of clave[odd] ?? [])
          tr.add(tr.human(t0 + s * b, 0.005), rim(rng), tr.vel(0.1), 0.3);
        for (let k = 0; k < 8; k++)
          tr.add(
            tr.human(t0 + k * 0.5 * b, 0.006),
            shaker(rng),
            tr.vel(k % 2 ? 0.035 : 0.06),
            -0.45,
          );
        tr.add(t0, brush(rng, 2 * b), 0.025, 0.1);
        tr.add(t0 + 2 * b, brush(rng, 2 * b), 0.025, 0.1);
      }
      for (const [beat, len, m] of sec.mel?.[i] ?? []) {
        const t = tr.human(t0 + beat * b, 0.008);
        tr.add(t, mallet(hz(m), Math.max(0.8, len * b + 0.6), VIBES, 1), tr.vel(0.2), 0.05);
      }
      bar++;
    });
  }
  reverb(tr.L, tr.R, 0.26);
  master(tr);
  return tr;
}

mkdirSync(outDir, { recursive: true });
writeMp3(tidyMorning(), "tidy-morning", "Tidy Morning");
writeMp3(sofaBossa(), "sofa-bossa", "Sofa Bossa");
