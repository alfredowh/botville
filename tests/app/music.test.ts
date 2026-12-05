import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { nextIndex, startIndex, TRACKS } from "../../src/app/music";
import { ALL_TRACKS, DEFAULTS } from "../../src/app/settings";

describe("background music", () => {
  it("starts with Night Charge, sound on", () => {
    expect(DEFAULTS.track).toBe("night-charge");
    expect(TRACKS[startIndex(DEFAULTS.track)]?.title).toBe("Night Charge");
    expect(DEFAULTS.muted).toBe(false);
    expect(DEFAULTS.music).toBe(true);
  });

  it("loops a chosen track, or plays all in turn from the first", () => {
    const waltz = startIndex("watering-waltz");
    expect(TRACKS[waltz]?.id).toBe("watering-waltz");
    expect(nextIndex("watering-waltz", waltz)).toBe(waltz);
    expect(startIndex(ALL_TRACKS)).toBe(0);
    const order = [0];
    for (let k = 0; k < TRACKS.length; k++)
      order.push(nextIndex(ALL_TRACKS, order[order.length - 1] ?? 0));
    expect(order).toEqual([...TRACKS.keys(), 0]);
    expect(startIndex("no-such-track")).toBe(0);
  });

  it("has every track's file in public/audio", () => {
    for (const t of TRACKS)
      expect(existsSync(join(import.meta.dirname, "../../public/audio", t.file))).toBe(true);
  });
});
