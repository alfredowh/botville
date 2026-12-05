import { describe, expect, it } from "vitest";
import { Water, type WaterMeta } from "../../src/app/live/water";

type Vec3 = [number, number, number];
type Mat = [Vec3, Vec3, Vec3];

// the exported rules (measure/g1 g1lib.Water), a fill scene and a watering scene
const RULES = {
  pot_r: 0.11,
  soil_dz: 0.03,
  lever_open: 0,
  lever_full: -0.15,
  flow_lps: 0.15,
  can_mass: 0.3,
  cap_l: 1.5,
  opening: [0.03, 0, 0.16] as Vec3,
  opening_r: 0.025,
  spout: [0.14, 0, 0.15] as Vec3,
  pour_full_deg: 70,
  pour_k: 0.015,
  pour_max: 0.3,
};
const FILL: WaterMeta = {
  ...RULES,
  start_l: 0,
  outlet: [0.4, 0, 1.16],
  pivot: [0.35, 0.25, 0.96],
  pot: null,
  lever_joint: "tap_lever_joint",
};
const POUR: WaterMeta = {
  ...RULES,
  start_l: 1,
  outlet: null,
  pivot: null,
  pot: [0.45, -0.1, 0.5],
  lever_joint: null,
};
const UP: Mat = [
  [1, 0, 0],
  [0, 1, 0],
  [0, 0, 1],
];
/** tipped `deg` toward the spout (the can's x axis points down) */
function tipped(deg: number): Mat {
  const t = (deg * Math.PI) / 180;
  return [
    [Math.cos(t), 0, Math.sin(t)],
    [0, 1, 0],
    [-Math.sin(t), 0, Math.cos(t)],
  ];
}
/** the can's base so its opening is right under the outlet, 5 cm below it */
const UNDER: Vec3 = [0.37, 0, 0.95];

function run(w: Water, s: number, pos: Vec3, R: Mat, lever: number | null) {
  for (let t = 0; t < s; t += 0.02) w.update(pos, R, lever, 0.02);
}

describe("water as quantities (the measured rules)", () => {
  it("runs from the tap only while the lever is pushed down past its open angle", () => {
    const w = new Water(FILL);
    expect(w.tapFlow(0.25)).toBe(0);
    expect(w.tapFlow(-0.075)).toBeCloseTo(0.075);
    expect(w.tapFlow(-0.25)).toBeCloseTo(0.15);
  });

  it("fills the can when its opening is under the outlet, and the sink when not", () => {
    const w = new Water(FILL);
    run(w, 4, UNDER, UP, -0.2);
    expect(w.state.can).toBeCloseTo(0.6, 1);
    expect(w.state.into).toBe(true);
    expect(w.mass()).toBeCloseTo(0.3 + w.state.can);
    const off = new Water(FILL);
    run(off, 4, [UNDER[0] - 0.04, 0, UNDER[2]], UP, -0.2); // the opening 4 cm off the stream
    expect(off.state.can).toBe(0);
    expect(off.state.flow).toBeGreaterThan(0);
  });

  it("stops at the can's capacity", () => {
    const w = new Water(FILL);
    run(w, 15, UNDER, UP, -0.2);
    expect(w.state.can).toBeCloseTo(1.5);
  });

  it("pours only past the start tilt, which grows as the can empties", () => {
    const w = new Water(POUR);
    const pos: Vec3 = [0.3, -0.1, 0.62];
    run(w, 1, pos, tipped(20), null); // full start tilt: 70 x (1 - 1 / 1.5) = 23 degrees
    expect(w.state.poured + w.state.spilled).toBe(0);
    run(w, 6, pos, tipped(40), null);
    // it stops once the start tilt reaches 40 degrees: 1.5 x (1 - 40 / 70) = 0.64 l left
    expect(w.state.can).toBeGreaterThan(0.6);
    expect(w.state.can).toBeLessThan(0.7);
  });

  it("counts water from a spout over the soil as poured, elsewhere as spilled", () => {
    // the spout tip over the pot's centre: base = pot - R x spout, with the tip 10 cm above the rim
    const R = tipped(45);
    const tipIn = (p: Vec3): Vec3 => {
      const s = POUR.spout;
      return [
        p[0] - (R[0][0] * s[0] + R[0][2] * s[2]),
        p[1],
        p[2] + 0.1 - (R[2][0] * s[0] + R[2][2] * s[2]),
      ];
    };
    const pot = POUR.pot as Vec3;
    const w = new Water(POUR);
    run(w, 2, tipIn(pot), R, null);
    expect(w.state.poured).toBeGreaterThan(0.2);
    expect(w.state.spilled).toBe(0);
    const s = new Water(POUR);
    run(s, 2, tipIn([pot[0] + 0.2, pot[1], pot[2]]), R, null); // 20 cm past the pot
    expect(s.state.spilled).toBeGreaterThan(0.2);
    expect(s.state.poured).toBe(0);
  });
});
