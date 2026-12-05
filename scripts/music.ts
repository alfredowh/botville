// Botville's background music: four original, royalty-free instrumental tracks synthesized here
// from code (no samples, no recordings), in the genre of cosy life-sim soundtracks: a playful
// light orchestral-pop piece, a light bossa-lounge piece, a gentle garden waltz and a slow lo-fi
// night piece. Melodies, chords and arrangement are written in this file; the same seed gives the
// same audio.
//
//   npm run music                  # -> public/audio/*.mp3, all four tracks (needs ffmpeg)
//   npm run music -- night-charge  # only the named tracks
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

// ------------------------------------------------------------------ more instruments

/** soft flute: near-sine with a little second and third harmonic, breath, delayed vibrato */
function flute(rng: Rng, f: number, s: number): Float32Array {
  const out = buf(s);
  const a = 1 - Math.exp((-2 * Math.PI * 2500) / SR);
  let ph = 0;
  let lp = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / SR;
    const vib = Math.min(1, Math.max(0, (t - 0.18) / 0.35));
    ph += (2 * Math.PI * f * (1 + 0.0045 * vib * Math.sin(2 * Math.PI * 5.1 * t))) / SR;
    const env =
      Math.min(1, t / 0.06) * Math.min(1, (s - t) / 0.12) * (0.85 + 0.15 * Math.exp(-t / 0.4));
    lp += a * (rng.next() * 2 - 1 - lp);
    const breath = lp * (0.05 + 0.25 * Math.exp(-t / 0.05));
    out[i] = env * (Math.sin(ph) + 0.22 * Math.sin(2 * ph) + 0.07 * Math.sin(3 * ph) + breath);
  }
  return out;
}
const KALIMBA: [number, number, number][] = [
  [1, 1, 0.9],
  [2, 0.08, 0.3],
  [6.1, 0.18, 0.06],
];
const snare = (rng: Rng) => {
  const n = noise(rng, 0.25, (t) => Math.exp(-t / 0.07), 0.5, 4200);
  const out = buf(0.25);
  for (let i = 0; i < out.length; i++)
    out[i] =
      0.7 * (n[i] ?? 0) + 0.5 * Math.sin((2 * Math.PI * 185 * i) / SR) * Math.exp(-i / SR / 0.04);
  return out;
};

/** worn tape: slow wow and faint flutter (a modulated delay), then a soft top end */
function tape(tr: Track, cutoff = 6000): void {
  const a = 1 - Math.exp((-2 * Math.PI * cutoff) / SR);
  for (const ch of [tr.L, tr.R]) {
    const src = ch.slice();
    let lp = 0;
    for (let i = 0; i < ch.length; i++) {
      const t = i / SR;
      const d =
        (0.004 +
          0.0014 * Math.sin(2 * Math.PI * 0.33 * t) +
          0.00015 * Math.sin(2 * Math.PI * 6 * t)) *
        SR;
      const x = i - d;
      const k = Math.floor(x);
      const u = x - k;
      const v = k < 0 ? 0 : (src[k] ?? 0) * (1 - u) + (src[k + 1] ?? 0) * u;
      lp += a * (v - lp);
      ch[i] = lp;
    }
  }
}

/** sparse vinyl crackle, quiet */
function crackle(tr: Track, rng: Rng, gain: number): void {
  const len = Math.round(0.0015 * SR);
  for (let i = 0; i < tr.L.length; i++) {
    if (rng.next() > 6 / SR) continue;
    const amp = gain * (0.3 + rng.next());
    const pan = rng.next() * 1.4 - 0.7;
    const click = buf(len / SR);
    for (let k = 0; k < click.length; k++)
      click[k] = (rng.next() * 2 - 1) * Math.exp(-k / (0.0003 * SR));
    tr.add(i / SR, click, amp, pan);
  }
}

// ------------------------------------------------------------------ track 3: Watering Waltz
// A gentle garden waltz in D major, 3/4 at 138 bpm: harp oom-pah-pah (rolling arpeggios later),
// a soft flute melody, a music box doubling it, a string pad and a light shaker on 2 and 3.

function wateringWaltz(): Track {
  const ch: Record<string, { v: number[]; r: number }> = {
    D: { v: [62, 66, 69], r: 50 },
    G: { v: [62, 67, 71], r: 43 },
    Gm: { v: [62, 67, 70], r: 43 },
    Bm: { v: [62, 66, 71], r: 47 },
    Em: { v: [64, 67, 71], r: 40 },
    A: { v: [61, 64, 69], r: 45 },
    A7: { v: [61, 64, 67], r: 45 },
    "F#m": { v: [61, 66, 69], r: 42 },
  };
  const A = ["D", "D", "G", "D", "Bm", "Em", "A7", "A7", "D", "D", "G", "Gm", "D", "A7", "D", "D"];
  const B = [
    "G",
    "A",
    "F#m",
    "Bm",
    "Em",
    "A",
    "D",
    "D",
    "G",
    "A",
    "F#m",
    "Bm",
    "Em",
    "A7",
    "D",
    "D",
  ];
  const melA: N[][] = [
    [
      [0, 2, 78],
      [2, 1, 76],
    ],
    [
      [0, 1, 74],
      [1, 1, 78],
      [2, 1, 81],
    ],
    [
      [0, 2, 83],
      [2, 1, 81],
    ],
    [[0, 3, 78]],
    [
      [0, 1.5, 78],
      [1.5, 0.5, 79],
      [2, 1, 78],
    ],
    [
      [0, 2, 79],
      [2, 1, 76],
    ],
    [
      [0, 1, 73],
      [1, 1, 76],
      [2, 1, 79],
    ],
    [
      [0, 2, 76],
      [2, 1, 73],
    ],
    [
      [0, 2, 74],
      [2, 1, 78],
    ],
    [
      [0, 2, 86],
      [2, 1, 85],
    ],
    [
      [0, 2, 83],
      [2, 1, 79],
    ],
    [
      [0, 2, 82],
      [2, 1, 79],
    ],
    [
      [0, 2, 78],
      [2, 1, 81],
    ],
    [
      [0, 1, 79],
      [1, 1, 76],
      [2, 1, 73],
    ],
    [[0, 3, 74]],
    [[2, 1, 81]],
  ];
  // the second time round: a pickup into the middle section; the last time: nothing
  const melA2 = [
    ...melA.slice(0, 15),
    [
      [1, 1, 78],
      [2, 1, 81],
    ] as N[],
  ];
  const melA3 = [...melA.slice(0, 15), [] as N[]];
  const melB: N[][] = [
    [
      [0, 1, 83],
      [1, 1, 86],
      [2, 1, 83],
    ],
    [
      [0, 2, 85],
      [2, 1, 81],
    ],
    [
      [0, 1, 81],
      [1, 1, 78],
      [2, 1, 73],
    ],
    [
      [0, 2, 78],
      [2, 1, 74],
    ],
    [
      [0, 1, 79],
      [1, 1, 83],
      [2, 1, 79],
    ],
    [
      [0, 2, 81],
      [2, 1, 76],
    ],
    [
      [0, 2, 78],
      [2, 1, 76],
    ],
    [[0, 3, 74]],
    [
      [0, 1, 83],
      [1, 1, 86],
      [2, 1, 88],
    ],
    [
      [0, 2, 88],
      [2, 1, 85],
    ],
    [
      [0, 1, 85],
      [1, 1, 81],
      [2, 1, 78],
    ],
    [
      [0, 2, 83],
      [2, 1, 78],
    ],
    [
      [0, 1, 79],
      [1, 1, 76],
      [2, 1, 79],
    ],
    [
      [0, 2, 79],
      [2, 1, 73],
    ],
    [[0, 3, 74]],
    [[2, 1, 81]],
  ];
  type Sec = {
    chords: string[];
    mel: N[][] | null;
    box?: boolean;
    pad?: boolean;
    roll?: boolean;
    full?: boolean;
  };
  const form: Sec[] = [
    { chords: ["D", "G", "A7", "D"], mel: null },
    { chords: A, mel: melA },
    { chords: A, mel: melA2, box: true, pad: true },
    { chords: B, mel: melB, pad: true, roll: true, full: true },
    { chords: A, mel: melA3, box: true, pad: true, roll: true, full: true },
    {
      chords: ["G", "A7", "D", "D"],
      mel: [[[0, 3, 83]], [[0, 3, 85]], [[0, 3, 86]], []],
      pad: true,
    },
  ];
  const bars = form.reduce((s, x) => s + x.chords.length, 0);
  const rng = new Rng(3412);
  const tr = new Track(138, (bars * 3 * 60) / 138 + 5, rng);
  const b = tr.beat;
  let bar = 0;
  for (const sec of form) {
    sec.chords.forEach((name, i) => {
      const c = ch[name] ?? { v: [62, 66, 69], r: 50 };
      const t0 = 0.3 + bar * 3 * b;
      // oom: the root, low on the harp, with a soft bass under it when the band is full
      tr.add(tr.human(t0), pluck(rng, hz(c.r), 1.6, 0.45, 0.997), tr.vel(0.24), -0.1);
      if (sec.full) tr.add(t0, bass(hz(c.r), 2.6 * b), 0.16);
      if (sec.roll) {
        // rolling eighths: root, third, fifth, octave, fifth, third
        const [r0 = 62, r1 = 66, r2 = 69] = c.v;
        [r0, r1, r2, r0 + 12, r2, r1].forEach((m, k) => {
          if (k === 0) return; // the low root already sounds on 1
          tr.add(
            tr.human(t0 + k * 0.5 * b, 0.006),
            pluck(rng, hz(m), 0.9, 0.55, 0.997),
            tr.vel(0.12),
            0.3,
          );
        });
      } else {
        // pah-pah: the chord on 2 and 3, a quick harp roll
        for (const beat of [1, 2])
          c.v.forEach((m, k) => {
            tr.add(
              tr.human(t0 + beat * b + k * 0.008, 0.004),
              pluck(rng, hz(m), 0.7, 0.5, 0.996),
              tr.vel(beat === 1 ? 0.09 : 0.075),
              0.25,
            );
          });
      }
      if (sec.pad)
        tr.add(
          t0,
          pad(
            rng,
            c.v.map((m) => hz(m)),
            3 * b + 0.3,
            1100,
          ),
          0.06,
          -0.05,
        );
      if (sec.full)
        for (const beat of [1, 2])
          tr.add(tr.human(t0 + beat * b, 0.006), shaker(rng), tr.vel(0.035), 0.4);
      for (const [beat, len, m] of sec.mel?.[i] ?? []) {
        const t = tr.human(t0 + beat * b, 0.006);
        tr.add(t, flute(rng, hz(m), len * b * 0.96 + 0.08), tr.vel(0.17, 0.1), -0.1);
        if (sec.box) tr.add(t, mallet(hz(m + 12), 1.1, GLOCK), tr.vel(0.045), 0.35);
      }
      bar++;
    });
  }
  // a last harp roll up the D chord
  const tEnd = 0.3 + bar * 3 * b;
  [50, 57, 62, 66, 69, 74].forEach((m, k) => {
    tr.add(tEnd + k * 0.06, pluck(rng, hz(m), 2.5, 0.5, 0.998), 0.12, -0.2 + k * 0.1);
  });
  reverb(tr.L, tr.R, 0.32);
  master(tr, 1.5, 3);
  return tr;
}

// ------------------------------------------------------------------ track 4: Night Charge
// Slow lo-fi jazz-hop for the house at night, Eb major, 76 bpm with a lazy swing: electric piano
// chords with anticipations, a round bass, brushed kick/snare/hats, a kalimba melody that a soft
// flute takes over in the middle; worn tape and a little vinyl crackle on top.

function nightCharge(): Track {
  const ch: Record<string, { v: number[]; r: number }> = {
    Fm9: { v: [56, 60, 63, 67], r: 41 },
    Bb13: { v: [56, 60, 62, 67], r: 46 },
    Ebmaj9: { v: [55, 58, 62, 65], r: 39 },
    Cm9: { v: [51, 55, 58, 62], r: 36 },
    Abmaj7: { v: [56, 60, 63, 67], r: 44 },
    G7b9: { v: [53, 56, 59, 62], r: 43 },
    Bb7sus: { v: [56, 60, 63, 65], r: 46 },
  };
  const A = ["Fm9", "Bb13", "Ebmaj9", "Cm9", "Fm9", "Bb13", "Ebmaj9", "Cm9"];
  const B = ["Abmaj7", "G7b9", "Cm9", "Cm9", "Abmaj7", "G7b9", "Cm9", "Bb7sus"];
  const melA: N[][] = [
    [
      [0.5, 0.5, 72],
      [1, 1, 75],
      [2, 1.5, 79],
      [3.5, 0.5, 77],
    ],
    [
      [0, 2, 74],
      [3, 0.5, 72],
      [3.5, 0.5, 74],
    ],
    [
      [0, 1, 75],
      [1, 2, 70],
      [3.5, 0.5, 67],
    ],
    [
      [0, 1, 70],
      [1, 0.5, 72],
      [1.5, 2.5, 74],
    ],
    [
      [0.5, 0.5, 72],
      [1, 1, 75],
      [2, 1, 79],
      [3, 0.5, 80],
      [3.5, 0.5, 79],
    ],
    [
      [0, 1.5, 77],
      [1.5, 0.5, 74],
      [2, 2, 79],
    ],
    [
      [0, 1, 74],
      [1, 1, 72],
      [2, 2, 70],
    ],
    [[0, 3, 74]],
  ];
  const melB: N[][] = [
    [
      [0, 1.5, 72],
      [1.5, 0.5, 75],
      [2, 2, 79],
    ],
    [
      [0, 1, 80],
      [1, 1, 77],
      [2, 1.5, 74],
      [3.5, 0.5, 71],
    ],
    [[0, 3, 75]],
    [
      [2, 0.5, 74],
      [2.5, 0.5, 75],
      [3, 1, 77],
    ],
    [
      [0, 1.5, 79],
      [1.5, 0.5, 80],
      [2, 2, 84],
    ],
    [
      [0, 1, 83],
      [1, 1, 80],
      [2, 2, 77],
    ],
    [
      [0, 2, 75],
      [2, 2, 74],
    ],
    [
      [0, 2, 72],
      [2, 1, 70],
      [3, 1, 68],
    ],
  ];
  type Sec = { chords: string[]; mel: N[][] | null; lead?: "kalimba" | "flute"; drums?: boolean };
  const form: Sec[] = [
    { chords: A.slice(0, 4), mel: null },
    { chords: A, mel: melA, lead: "kalimba" },
    { chords: A, mel: melA, lead: "kalimba", drums: true },
    { chords: B, mel: melB, lead: "flute", drums: true },
    { chords: A, mel: melA, lead: "flute", drums: true },
    { chords: B, mel: melB, lead: "kalimba", drums: true },
    { chords: A, mel: melA, lead: "kalimba", drums: true },
    {
      chords: ["Fm9", "Bb13", "Ebmaj9", "Ebmaj9"],
      mel: [[[1, 2, 79]], [[0, 3, 77]], [[0, 4, 74]], []],
      lead: "kalimba",
    },
  ];
  const bars = form.reduce((s, x) => s + x.chords.length, 0);
  const rng = new Rng(7600);
  const tr = new Track(76, (bars * 4 * 60) / 76 + 5, rng);
  const b = tr.beat;
  // a lazy swing: the off-beat eighth comes late
  const sw = (beat: number) => {
    const k = Math.floor(beat);
    return Math.abs(beat - k - 0.5) < 1e-6 ? k + 0.6 : beat;
  };
  // keys: on 1 and pushed on the and of 2, or a three-hit bar that anticipates the next chord
  const comp: [number, number][][] = [
    [
      [0, 2.2],
      [2.5, 1.4],
    ],
    [
      [0, 1.3],
      [1.5, 1.8],
      [3.5, 0.5],
    ],
  ];
  let bar = 0;
  for (const sec of form) {
    sec.chords.forEach((name, i) => {
      const c = ch[name] ?? { v: [56, 60, 63, 67], r: 41 };
      const t0 = 0.3 + bar * 4 * b;
      const odd = bar % 2;
      for (const [beat, len] of comp[odd] ?? [])
        c.v.forEach((m, k) => {
          tr.add(
            tr.human(t0 + sw(beat) * b + k * 0.011, 0.006),
            epiano(hz(m), len * b + 0.4),
            tr.vel(beat === 0 ? 0.075 : 0.06),
            -0.2 + k * 0.08,
          );
        });
      // bass: root, a ghosted root, then the fifth
      const r = c.r;
      for (const [beat, len, m, g] of [
        [0, 1.6, r, 0.34],
        [2.5, 0.4, r, 0.18],
        [3, 0.9, r + 7, 0.26],
      ] as [number, number, number, number][])
        tr.add(tr.human(t0 + sw(beat) * b, 0.01), bass(hz(m), len * b), tr.vel(g));
      if (sec.drums) {
        tr.add(tr.human(t0, 0.004), kick(), 0.32);
        tr.add(tr.human(t0 + sw(2.5) * b, 0.004), kick(), 0.2);
        for (const beat of [1, 3])
          tr.add(tr.human(t0 + beat * b, 0.01), snare(rng), tr.vel(0.13), 0.1);
        for (let k = 0; k < 8; k++)
          tr.add(
            tr.human(t0 + sw(k * 0.5) * b, 0.008),
            shaker(rng),
            tr.vel(k % 2 ? 0.028 : 0.045, 0.3),
            0.35,
          );
      }
      for (const [beat, len, m] of sec.mel?.[i] ?? []) {
        const t = tr.human(t0 + sw(beat) * b, 0.012);
        if (sec.lead === "flute")
          tr.add(t, flute(rng, hz(m), len * b * 0.95 + 0.1), tr.vel(0.13, 0.1), 0.15);
        else tr.add(t, mallet(hz(m), Math.max(1, len * b + 0.5), KALIMBA), tr.vel(0.2), 0.15);
      }
      bar++;
    });
  }
  // the last chord rings out
  const tEnd = 0.3 + bar * 4 * b;
  for (const m of [55, 58, 62, 65]) tr.add(tEnd, epiano(hz(m), 3), 0.06, 0);
  tr.add(tEnd, bass(hz(39), 2.5), 0.3);
  crackle(tr, rng, 0.05);
  tape(tr);
  reverb(tr.L, tr.R, 0.24);
  master(tr, 3, 4);
  return tr;
}

// all tracks, or only those named: npm run music -- night-charge
const ALL: [string, string, () => Track][] = [
  ["tidy-morning", "Tidy Morning", tidyMorning],
  ["sofa-bossa", "Sofa Bossa", sofaBossa],
  ["watering-waltz", "Watering Waltz", wateringWaltz],
  ["night-charge", "Night Charge", nightCharge],
];
const only = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
for (const [name, title, make] of ALL)
  if (only.length === 0 || only.includes(name)) writeMp3(make(), name, title);
