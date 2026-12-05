# Parity: play script.json in Python MuJoCo (the export version) and log wrist and bowl every 100 steps.
import json, sys, numpy as np, mujoco
from pathlib import Path
here = Path(__file__).parent; scene = here.parents[2] / "public" / "live"
S = json.loads((here / "script.json").read_text()); meta = json.loads((scene / "pickDishes_f045_l015_s075.json").read_text())
m = mujoco.MjModel.from_xml_path(str(scene / "pickDishes_f045_l015_s075.xml")); d = mujoco.MjData(m)
mujoco.mj_resetDataKeyframe(m, d, m.key("home").id)
w, it, eq = m.body("right_wrist_yaw_link").id, m.body("item").id, m.equality("grasp").id
q = np.array(meta["pinch_quat"]); R = np.zeros(9); mujoco.mju_quat2Mat(R, q); R = R.reshape(3, 3); pad = np.array(meta["pad_in_wrist"])
hand = []
for a in range(m.nu):
    j = m.actuator_trnid[a, 0]; k = m.joint(j).name.replace("right_hand_", "").replace("_joint", "")
    hand.append((a, m.jnt_qposadr[j], m.jnt_dofadr[j], meta["hand_open"][k], meta["hand_closed"][k]))
wp = S["waypoints"]; log = []; closure = 0.0
def target(i):
    for (i0, p0, c0), (i1, p1, c1) in zip(wp, wp[1:]):
        if i0 <= i <= i1:
            u = (i - i0) / max(1, i1 - i0); return np.array(p0) + (np.array(p1) - np.array(p0)) * u, c0 + (c1 - c0) * u
    return np.array(wp[-1][1]), wp[-1][2]
for i in range(S["steps"]):
    p, c = target(i); closure += np.clip(c - closure, -2 * m.opt.timestep, 2 * m.opt.timestep)
    d.mocap_pos[0] = p - R @ pad; d.mocap_quat[0] = q
    for a, qa, da, o, cl in hand:
        d.ctrl[a] = meta["hand_kp"] * (o + closure * (cl - o) - d.qpos[qa]) - meta["hand_kd"] * d.qvel[da] + d.qfrc_bias[da]
    if i == S["weld_at"]:
        Rw = d.xmat[w].reshape(3, 3); relp = Rw.T @ (d.xpos[it] - d.xpos[w])
        qw, qb, rq = np.zeros(4), np.zeros(4), np.zeros(4)
        mujoco.mju_mat2Quat(qw, d.xmat[w]); mujoco.mju_mat2Quat(qb, d.xmat[it]); mujoco.mju_negQuat(qw, qw); mujoco.mju_mulQuat(rq, qw, qb)
        m.eq_data[eq, 0:3] = 0; m.eq_data[eq, 3:6] = relp; m.eq_data[eq, 6:10] = rq; m.eq_data[eq, 10] = 1; d.eq_active[eq] = 1
    mujoco.mj_step(m, d)
    if i % 100 == 99: log.append({"i": i + 1, "wrist": d.xpos[w].tolist(), "item": d.xpos[it].tolist(), "ncon": int(d.ncon)})
(here / "py.json").write_text(json.dumps({"mujoco": mujoco.__version__, "log": log}))
print("python", mujoco.__version__, "item end", np.round(d.xpos[it], 4))
