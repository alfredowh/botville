// Parity: play script.json in MuJoCo WebAssembly (the browser build) and log like run_py.py.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import loadMujoco from "@mujoco/mujoco";
const here = import.meta.dirname, scene = join(here, "..", "..", "..", "public", "live");
const S = JSON.parse(readFileSync(join(here, "script.json"), "utf-8"));
const meta = JSON.parse(readFileSync(join(scene, "pickDishes_f045_l015_s075.json"), "utf-8"));
const mj = await loadMujoco();
const vfs = new mj.MjVFS();
for (const f of readdirSync(join(scene, "meshes"))) vfs.addBuffer(`meshes/${f}`, new Uint8Array(readFileSync(join(scene, "meshes", f))));
const m = mj.MjModel.from_xml_string(readFileSync(join(scene, "pickDishes_f045_l015_s075.xml"), "utf-8"), vfs);
const d = new mj.MjData(m);
const id = (a) => { const i = a.id; a.delete(); return i; };
mj.mj_resetDataKeyframe(m, d, id(m.key("home")));
const w = id(m.body("right_wrist_yaw_link")), it = id(m.body("item")), eq = id(m.eq("grasp"));
const [qw0, qx, qy, qz] = meta.pinch_quat;
const R = [[1 - 2 * (qy * qy + qz * qz), 2 * (qx * qy - qz * qw0), 2 * (qx * qz + qy * qw0)], [2 * (qx * qy + qz * qw0), 1 - 2 * (qx * qx + qz * qz), 2 * (qy * qz - qx * qw0)], [2 * (qx * qz - qy * qw0), 2 * (qy * qz + qx * qw0), 1 - 2 * (qx * qx + qy * qy)]];
const pad = meta.pad_in_wrist;
const hand = [];
for (let a = 0; a < m.nu; a++) {
  const j = m.actuator_trnid[2 * a]; const ja = m.jnt(j); const k = ja.name.replace("right_hand_", "").replace("_joint", ""); ja.delete();
  hand.push([a, m.jnt_qposadr[j], m.jnt_dofadr[j], meta.hand_open[k], meta.hand_closed[k]]);
}
const wp = S.waypoints; const log = []; let closure = 0; const dt = m.opt.timestep;
const target = (i) => {
  for (let k = 0; k < wp.length - 1; k++) { const [i0, p0, c0] = wp[k], [i1, p1, c1] = wp[k + 1];
    if (i0 <= i && i <= i1) { const u = (i - i0) / Math.max(1, i1 - i0); return [p0.map((v, n) => v + (p1[n] - v) * u), c0 + (c1 - c0) * u]; } }
  return [wp.at(-1)[1], wp.at(-1)[2]];
};
const quatMul = (a, b) => [a[0]*b[0]-a[1]*b[1]-a[2]*b[2]-a[3]*b[3], a[0]*b[1]+a[1]*b[0]+a[2]*b[3]-a[3]*b[2], a[0]*b[2]-a[1]*b[3]+a[2]*b[0]+a[3]*b[1], a[0]*b[3]+a[1]*b[2]-a[2]*b[1]+a[3]*b[0]];
for (let i = 0; i < S.steps; i++) {
  const [p, c] = target(i); closure += Math.max(-2 * dt, Math.min(2 * dt, c - closure));
  const mp = d.mocap_pos, mq = d.mocap_quat;
  for (let r = 0; r < 3; r++) mp[r] = p[r] - (R[r][0] * pad[0] + R[r][1] * pad[1] + R[r][2] * pad[2]);
  mq.set(meta.pinch_quat);
  const qpos = d.qpos, qvel = d.qvel, bias = d.qfrc_bias, ctrl = d.ctrl;
  for (const [a, qa, da, o, cl] of hand) ctrl[a] = meta.hand_kp * (o + closure * (cl - o) - qpos[qa]) - meta.hand_kd * qvel[da] + bias[da];
  if (i === S.weld_at) {
    const X = d.xpos, M = d.xmat, Q = d.xquat;
    const dp = [0, 1, 2].map((k) => X[3 * it + k] - X[3 * w + k]);
    const relp = [0, 1, 2].map((c2) => M[9 * w + c2] * dp[0] + M[9 * w + 3 + c2] * dp[1] + M[9 * w + 6 + c2] * dp[2]);
    const qwc = [Q[4 * w], -Q[4 * w + 1], -Q[4 * w + 2], -Q[4 * w + 3]], qb = Array.from(Q.slice(4 * it, 4 * it + 4));
    const rq = quatMul(qwc, qb); const e = m.eq_data; const o = 11 * eq;
    e[o] = e[o + 1] = e[o + 2] = 0; for (let k = 0; k < 3; k++) e[o + 3 + k] = relp[k]; for (let k = 0; k < 4; k++) e[o + 6 + k] = rq[k]; e[o + 10] = 1;
    d.eq_active[eq] = 1;
  }
  mj.mj_step(m, d);
  if (i % 100 === 99) log.push({ i: i + 1, wrist: Array.from(d.xpos.slice(3 * w, 3 * w + 3)), item: Array.from(d.xpos.slice(3 * it, 3 * it + 3)), ncon: d.ncon });
}
writeFileSync(join(here, "wasm.json"), JSON.stringify({ mujoco: "4.1.0 wasm", log }));
console.log("wasm 4.1.0 item end", Array.from(d.xpos.slice(3 * it, 3 * it + 3)).map((v) => +v.toFixed(4)));
