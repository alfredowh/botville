"""Render measured clips in MuJoCo for the docs: PNG stills and a short MP4.

Replays clips from public/g1/clips (robot joints, pelvis pose and the bowl track) in the same
scenes the measurement used, with Botville's colours.

    cd measure/g1 && MUJOCO_GL=egl uv run python render.py
"""

from __future__ import annotations

import json

import imageio
import mujoco
import numpy as np

import g1lib as L

CLIPS = L.REPO / "public/g1/clips"
SKILLS = L.REPO / "src/data/g1/skills.json"
IMG = L.REPO / "docs/images"
W, H = 960, 720


def scene_for(clip: dict) -> mujoco.MjModel:
    spec = L.base_spec(render_size=(W, H))
    if clip["skill"] == "pickDishes":
        L.add_table(spec, clip["standoffM"], clip["surfaceH"])
    else:
        L.add_cabinet(spec, clip["standoffM"], clip["shelfH"])
    L.add_bowl(spec, [0.3, -0.2, 0.05])
    G = mujoco.mjtGeom
    wb = spec.worldbody
    wb.add_geom(name="wall_back", type=G.mjGEOM_BOX, pos=[2.6, 0, 1.2], size=[0.05, 3.0, 1.2], rgba=L.COL["wall"],
                contype=0, conaffinity=0)
    wb.add_geom(name="wall_side", type=G.mjGEOM_BOX, pos=[0.4, 1.8, 1.2], size=[3.0, 0.05, 1.2], rgba=L.COL["wall"],
                contype=0, conaffinity=0)
    return spec.compile()


def frames_of(clip: dict, model: mujoco.MjModel):
    d = mujoco.MjData(model)
    adr = [L.joint_qadr(model, n) for n in clip["joints"]]
    bq = model.jnt_qposadr[model.joint("bowl_free").id]
    for k, q in enumerate(clip["frames"]):
        x, y, z, qx, qy, qz, qw = clip["root"][k]
        d.qpos[:7] = [x, y, z, qw, qx, qy, qz]
        d.qpos[adr] = q
        item = clip["item"][k]
        if item is not None:
            tx, ty, tz = item  # three = (mj_y, mj_z, mj_x)
            d.qpos[bq:bq + 3] = [tz, tx, ty - L.BOWL_H / 2]
            d.qpos[bq + 3:bq + 7] = [1, 0, 0, 0]
        mujoco.mj_forward(model, d)
        yield d


def render_clip(clip: dict, cam: tuple, every: int = 1) -> list[np.ndarray]:
    model = scene_for(clip)
    ren = mujoco.Renderer(model, H, W)
    c = mujoco.MjvCamera()
    c.lookat[:], c.distance, c.elevation, c.azimuth = cam
    out = []
    for k, d in enumerate(frames_of(clip, model)):
        if k % every:
            continue
        ren.update_scene(d, camera=c)
        out.append(ren.render().copy())
    ren.close()
    return out


def pick(bins: list[dict], outcome: str, prefer) -> str | None:
    cands = [b for b in bins if outcome in b.get("clips", {})]
    cands.sort(key=prefer)
    return cands[0]["clips"][outcome] if cands else None


def main() -> None:
    sk = json.loads(SKILLS.read_text(encoding="utf-8"))["skills"]
    pb, ub = sk["pickDishes"]["bins"], sk["putAwayDishes"]["bins"]
    near = lambda b: (abs(b["forwardM"] - 0.35) + b["lateralM"])  # noqa: E731
    shots = {
        "g1-pick-ok": (pick(pb, "ok", near), (np.array([0.32, -0.05, 0.85]), 1.6, -24, 125)),
        "g1-pick-miss": (pick(pb, "miss", near) or pick(pb, "collision", near), (np.array([0.32, -0.05, 0.85]), 1.6, -24, 125)),
        "g1-shelf-1.6": (next((b["clips"].get("unreachable") or b["clips"].get("collision") or b["clips"].get("miss")
                               for b in ub if abs(b["shelfH"] - 1.6) < 1e-6), None),
                         (np.array([0.30, 0.0, 1.1]), 2.2, -15, 55)),
        "g1-shelf-ok": (pick(ub, "ok", lambda b: b["shelfH"]), (np.array([0.30, 0.0, 1.0]), 2.1, -18, 55)),
    }
    IMG.mkdir(parents=True, exist_ok=True)
    video = []
    for name, (cid, cam) in shots.items():
        if not cid:
            print("no clip for", name)
            continue
        clip = json.loads((CLIPS / f"{cid}.json").read_text(encoding="utf-8"))
        frames = render_clip(clip, cam)
        # the still: the moment of the grasp or placement attempt (frame nearest 55% of the clip)
        if name != "g1-shelf-ok":
            imageio.imwrite(IMG / f"{name}.png", frames[int(len(frames) * 0.55)])
        step = max(1, round(clip["fps"] / 20))
        video += [f[::2, ::2] for f in frames[::step]] + [frames[-1][::2, ::2]] * 10
        print(name, cid, len(frames), "frames")
    imageio.mimwrite(IMG / "g1-measured.mp4", video, fps=20, codec="libx264", quality=6,
                     macro_block_size=8, ffmpeg_params=["-pix_fmt", "yuv420p", "-movflags", "+faststart"])
    print("video", (IMG / "g1-measured.mp4").stat().st_size / 1e6, "MB")


if __name__ == "__main__":
    main()
