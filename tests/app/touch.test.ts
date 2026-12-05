import { describe, expect, it } from "vitest";
import type { CameraBasis, Vec3 } from "../../src/app/teleop/command";
import {
  assignArm,
  DEPTH_SPEED,
  DRAG_SPAN,
  depthVelocity,
  dragToRobot,
  FOLLOW_TAU,
  followStep,
  MAX_LAG,
  MAX_SPEED,
  metresPerPixel,
  sliderDeflection,
  touchCore,
} from "../../src/app/teleop/touch";

// camera behind the robot, looking forward: screen right = robot right (-y), up = z, in = x
const BEHIND: CameraBasis = { right: [0, -1, 0], up: [0, 0, 1], forward: [1, 0, 0] };
// camera facing the robot from the front
const FRONT: CameraBasis = { right: [0, 1, 0], up: [0, 0, 1], forward: [-1, 0, 0] };
const RECT = { left: 100, width: 800, height: 400 };
const len = (v: Vec3) => Math.hypot(...v);

function close(a: Vec3 | undefined, b: Vec3, digits = 9) {
  expect(a).toBeDefined();
  for (let i = 0; i < 3; i++) expect(a?.[i]).toBeCloseTo(b[i] ?? Number.NaN, digits);
}

describe("touch mapping helpers", () => {
  it("scales the gain to the element's shorter side", () => {
    expect(metresPerPixel(800, 400)).toBeCloseTo(DRAG_SPAN / 400);
    expect(metresPerPixel(390, 844)).toBeCloseTo(DRAG_SPAN / 390);
    expect(Number.isFinite(metresPerPixel(0, 0))).toBe(true);
  });

  it("maps screen right to basis.right and screen up (negative pixel y) to basis.up", () => {
    close(dragToRobot(100, 0, BEHIND, 0.001), [0, -0.1, 0]);
    close(dragToRobot(0, -100, BEHIND, 0.001), [0, 0, 0.1]);
    close(dragToRobot(0, 50, BEHIND, 0.001), [0, 0, -0.05]);
    // the same swipe from the front camera moves the hand to the robot's left: as seen on screen
    close(dragToRobot(100, 0, FRONT, 0.001), [0, 0.1, 0]);
  });

  it("follows the pending drag without overshoot and stops when it is used up", () => {
    let pending: Vec3 = [0.02, 0, 0];
    let travelled = 0;
    for (let i = 0; i < 200; i++) {
      const { vel, rest } = followStep(pending, 0.02);
      expect(len(vel)).toBeLessThanOrEqual(MAX_SPEED + 1e-12);
      travelled += vel[0] * 0.02;
      pending = rest;
    }
    expect(travelled).toBeCloseTo(0.02, 6);
    expect(len(pending)).toBeLessThan(1e-6);
    // first step closes dt / TAU of the gap
    close(followStep([0.02, 0, 0], 0.02).vel, [(0.02 * (0.02 / FOLLOW_TAU)) / 0.02, 0, 0]);
  });

  it("caps the follow speed, never steps past the target, and is idle for dt <= 0", () => {
    expect(len(followStep([1, 0, 0], 0.02).vel)).toBeCloseTo(MAX_SPEED);
    const big = followStep([0.01, 0, 0], 1); // a long stall: close the gap, not more
    expect(big.vel[0] * 1).toBeLessThanOrEqual(0.01 + 1e-12);
    expect(big.rest[0]).toBeGreaterThanOrEqual(-1e-12);
    const idle = followStep([0.05, 0, 0], 0);
    close(idle.vel, [0, 0, 0]);
    close(idle.rest, [0.05, 0, 0]);
  });

  it("turns slider deflection into velocity along basis.forward with a dead zone", () => {
    close(depthVelocity(1, BEHIND), [DEPTH_SPEED, 0, 0]);
    close(depthVelocity(-0.5, BEHIND), [-DEPTH_SPEED / 2, 0, 0]);
    close(depthVelocity(3, BEHIND), [DEPTH_SPEED, 0, 0]);
    close(depthVelocity(0.05, BEHIND), [0, 0, 0]);
  });

  it("reads a vertical slider: top +1, middle 0, bottom -1, clamped outside", () => {
    expect(sliderDeflection(100, 100, 200)).toBeCloseTo(1);
    expect(sliderDeflection(200, 100, 200)).toBeCloseTo(0);
    expect(sliderDeflection(300, 100, 200)).toBeCloseTo(-1);
    expect(sliderDeflection(0, 100, 200)).toBe(1);
    expect(sliderDeflection(999, 100, 200)).toBe(-1);
  });
});

describe("arm assignment", () => {
  const free = { left: false, right: false };
  it("one-arm mode always takes the right hand, once", () => {
    expect(assignArm(10, 800, 1, free)).toBe("right");
    expect(assignArm(10, 800, 1, { left: false, right: true })).toBeNull();
  });
  it("two-arm mode goes by the half, then the other arm, then nothing", () => {
    expect(assignArm(100, 800, 2, free)).toBe("left");
    expect(assignArm(700, 800, 2, free)).toBe("right");
    expect(assignArm(100, 800, 2, { left: true, right: false })).toBe("right");
    expect(assignArm(700, 800, 2, { left: false, right: true })).toBe("left");
    expect(assignArm(700, 800, 2, { left: true, right: true })).toBeNull();
  });
});

describe("touchCore", () => {
  it("a drag moves the hand by the dragged distance, then the hand stops", () => {
    const c = touchCore(1);
    c.read(0, BEHIND);
    expect(c.down(1, 500, 300, RECT)).toBe("right");
    c.move(1, 540, 300, BEHIND); // 40 px right
    c.up(1);
    let y = 0;
    let t = 0;
    let cmd = c.read(t, BEHIND);
    for (let i = 0; i < 100; i++) {
      t += 0.02;
      cmd = c.read(t, BEHIND);
      y += (cmd.right.vel?.[1] ?? 0) * 0.02;
    }
    expect(y).toBeCloseTo(-40 * metresPerPixel(RECT.width, RECT.height), 5);
    expect(len(cmd.right.vel ?? [1, 0, 0])).toBeLessThan(1e-6);
    expect(cmd.left).toBeUndefined();
    expect(cmd.tilt).toBeUndefined();
  });

  it("drops a backlog longer than MAX_LAG", () => {
    const c = touchCore(1);
    c.read(0, BEHIND);
    c.down(1, 500, 300, RECT);
    c.move(1, 500, -5000, BEHIND); // a huge swipe up
    let z = 0;
    for (let t = 0.02; t < 5; t += 0.02) z += (c.read(t, BEHIND).right.vel?.[2] ?? 0) * 0.02;
    expect(z).toBeCloseTo(MAX_LAG, 4);
  });

  it("two-arm mode drives each hand from its own finger", () => {
    const c = touchCore(2);
    c.read(0, BEHIND);
    expect(c.down(1, 200, 300, RECT)).toBe("left"); // x 100 in the element: left half
    expect(c.down(2, 800, 300, RECT)).toBe("right");
    expect(c.down(3, 600, 300, RECT)).toBeNull();
    c.move(1, 200, 280, BEHIND); // left finger up
    c.move(2, 820, 300, BEHIND); // right finger right
    const cmd = c.read(0.02, BEHIND);
    expect(cmd.left?.vel?.[2]).toBeGreaterThan(0);
    expect(cmd.left?.vel?.[1]).toBeCloseTo(0);
    expect(cmd.right.vel?.[1]).toBeLessThan(0);
    expect(cmd.right.vel?.[2]).toBeCloseTo(0);
    // a lifted finger frees its arm for the next one, on either half
    c.up(1);
    expect(c.down(4, 800, 300, RECT)).toBe("left");
  });

  it("buttons set closure, depth and tilt; closure holds until changed", () => {
    const c = touchCore(2);
    c.read(0, BEHIND);
    c.setPinch("right", 0.9);
    c.setPinch("left", 7);
    c.setDepth("right", 1);
    c.setTilt(0.8);
    let cmd = c.read(0.02, BEHIND);
    expect(cmd.right.pinch).toBe(0.9);
    expect(cmd.left?.pinch).toBe(1);
    close(cmd.right.vel, [DEPTH_SPEED, 0, 0]);
    close(cmd.left?.vel, [0, 0, 0]);
    expect(cmd.tilt).toBe(0.8);
    c.setDepth("right", 0);
    c.setTilt(0);
    cmd = c.read(0.04, BEHIND);
    expect(cmd.right.pinch).toBe(0.9);
    expect(c.pinch("right")).toBe(0.9);
    close(cmd.right.vel, [0, 0, 0]);
    expect(cmd.tilt).toBeUndefined();
  });

  it("ignores moves of pointers it did not bind", () => {
    const c = touchCore(1);
    c.read(0, BEHIND);
    c.move(9, 999, 999, BEHIND);
    close(c.read(0.02, BEHIND).right.vel, [0, 0, 0]);
  });
});
