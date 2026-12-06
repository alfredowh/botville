import { describe, expect, it } from "vitest";
import { sceneLoaded } from "../../src/app/boot";

describe("loading screen", () => {
  it("waits until everything that started loading has loaded", () => {
    expect(sceneLoaded({ active: true, loaded: 1, total: 3 }, 5000)).toBe(false);
    expect(sceneLoaded({ active: false, loaded: 2, total: 3 }, 5000)).toBe(false);
    expect(sceneLoaded({ active: false, loaded: 3, total: 3 }, 100)).toBe(true);
  });

  it("with nothing to load, counts as loaded after a moment", () => {
    const none = { active: false, loaded: 0, total: 0 };
    expect(sceneLoaded(none, 200)).toBe(false);
    expect(sceneLoaded(none, 2000)).toBe(true);
  });
});
