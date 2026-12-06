import { describe, expect, it } from "vitest";
import { bootEnd, sceneLoaded } from "../../src/app/boot";

describe("loading screen", () => {
  it("ends with a tap only when that tap is what starts the music", () => {
    const on = { muted: false, music: true };
    expect(bootEnd(on, false)).toBe("tap");
    // the welcome dialog's Start is the tap on a first visit
    expect(bootEnd(on, true)).toBe("auto");
    // no music to start
    expect(bootEnd({ muted: true, music: true }, false)).toBe("auto");
    expect(bootEnd({ muted: false, music: false }, false)).toBe("auto");
  });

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
