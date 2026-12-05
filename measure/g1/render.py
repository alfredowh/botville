"""Render measured clips in MuJoCo for the docs: one still per skill and a replay video.

Replays clips from public/g1/clips (robot joints, pelvis pose, the item's pose) in the scene
the measurement built for that skill and situation (measure.py), with Botville's colours and a
caption naming the skill, the situation and the outcome.

    cd measure/g1 && MUJOCO_GL=egl uv run python render.py
    MUJOCO_GL=egl uv run python render.py --skills fillWater waterPlant   # only these stills
"""

from __future__ import annotations

import argparse
import json

import imageio
import mujoco
import numpy as np
from PIL import Image, ImageDraw, ImageFont

import g1lib as L
import measure as M

CLIPS = L.REPO / "public/g1/clips"
SKILLS = L.REPO / "src/data/g1/skills.json"
IMG = L.REPO / "docs/images"
W, H = 960, 720

# skill -> (situation to show, camera lookat, distance, elevation, azimuth, caption)
SHOTS = {
    "pickDishes": ({"forwardM": 0.35, "lateralM": 0.15}, [0.32, -0.08, 0.85], 1.7, -24, 125,
                   "Pick a bowl from the table"),
    "putAwayDishes": ({"shelfH": 1.1}, [0.30, 0.0, 1.05], 2.1, -14, 125, "Put a bowl on a 1.1 m shelf"),
    "takeDrink": ({"shelfH": 1.05}, [0.30, -0.05, 1.0], 2.0, -12, 125, "Take a can from the fridge (1.05 m shelf)"),
    "serveDrink": ({"handH": 0.7}, [0.30, -0.1, 0.75], 1.8, -20, 125, "Hand a drink to the resident (palm at 0.7 m)"),
    "loadDishes": ({"rackH": 0.55}, [0.32, -0.05, 0.6], 1.9, -26, 125, "Load a bowl into the dishwasher rack"),
    "unloadDishes": ({"rackH": 0.55}, [0.32, -0.05, 0.6], 1.9, -26, 125, "Unload a bowl from the rack"),
    "takeTrash": ({"massKg": 3.0, "binH": 0.45}, [0.30, 0.0, 0.7], 2.2, -14, 125, "Lift a 3 kg bag out of a 0.45 m bin"),
    "fillWater": ({"sinkH": 0.9}, [0.30, 0.08, 1.0], 1.9, -18, 140, "Fill the watering can, two-handed (0.9 m sink)"),
    "waterPlant": ({"potH": 0.3}, [0.35, -0.1, 0.55], 1.8, -16, 125, "Water a plant in a 0.3 m pot"),
}
LIMITS = {  # the measured limits, shown after the successes
    "takeDrink": ({"shelfH": 1.2}, [0.30, -0.05, 1.1], 2.1, -10, 125, "Fridge shelf at 1.2 m: out of reach"),
    "takeTrash": ({"massKg": 3.0, "binH": 0.7}, [0.30, 0.0, 0.8], 2.4, -12, 125, "Full bag in a 0.7 m bin: can't lift it clear"),
    "putAwayDishes": ({"shelfH": 1.6}, [0.30, 0.0, 1.2], 2.4, -12, 125, "Cabinet shelf at 1.6 m: out of reach"),
}


def scene_for(clip: dict) -> mujoco.MjModel:
    spec = L.base_spec(render_size=(W, H))
    cfg = M.SKILLS[clip["skill"]]
    b = clip["bin"]
    sit = cfg["make"](spec, b)
    bag_h = M.bag_height(b["binH"]) if "binH" in b else 0.4
    L.add_item(spec, cfg["item"], sit.item_start.tolist(), mass=b.get("massKg"), bag_h=bag_h)
    G = mujoco.mjtGeom
    wb = spec.worldbody
    wb.add_geom(name="wall_back", type=G.mjGEOM_BOX, pos=[2.6, 0, 1.2], size=[0.05, 3.0, 1.2], rgba=L.COL["wall"],
                contype=0, conaffinity=0)
    wb.add_geom(name="wall_side", type=G.mjGEOM_BOX, pos=[0.4, 1.8, 1.2], size=[3.0, 0.05, 1.2], rgba=L.COL["wall"],
                contype=0, conaffinity=0)
    spec.add_texture(name="sky", type=mujoco.mjtTexture.mjTEXTURE_SKYBOX, builtin=mujoco.mjtBuiltin.mjBUILTIN_FLAT,
                     rgb1=L.COL["wall"][:3], rgb2=L.COL["wall"][:3], width=64, height=64)
    spec.visual.rgba.haze = L.COL["wall"]
    m = spec.compile()
    if clip["skill"] in ("takeDrink", "putAwayDishes"):  # see inside: the right wall is drawn see-through
        for n in sit.furniture:
            if n.endswith("side_r"):
                m.geom_rgba[m.geom(n).id][3] = 0.25
    return m


def frames_of(clip: dict, model: mujoco.MjModel):
    d = mujoco.MjData(model)
    adr = [L.joint_qadr(model, n) for n in clip["joints"]]
    iq = model.jnt_qposadr[model.joint("item_free").id]
    for k, q in enumerate(clip["frames"]):
        x, y, z, qx, qy, qz, qw = clip["root"][k]
        d.qpos[:7] = [x, y, z, qw, qx, qy, qz]
        d.qpos[adr] = q
        tx, ty, tz = clip["item"][k]  # three = (mj_y, mj_z, mj_x)
        ax, ay, az, w = clip["itemQ"][k]
        d.qpos[iq:iq + 3] = [tz, tx, ty]
        d.qpos[iq + 3:iq + 7] = [w, az, ax, ay]
        mujoco.mj_forward(model, d)
        yield d


def caption(img: np.ndarray, text: str, sub: str) -> np.ndarray:
    im = Image.fromarray(img)
    dr = ImageDraw.Draw(im)
    try:
        f1 = ImageFont.truetype("DejaVuSans-Bold.ttf", 26)
        f2 = ImageFont.truetype("DejaVuSans.ttf", 18)
    except OSError:
        f1 = f2 = ImageFont.load_default()
    dr.rectangle([0, 0, W, 76], fill=(255, 255, 255))
    dr.text((22, 12), text, font=f1, fill=(29, 39, 48))
    dr.text((22, 46), sub, font=f2, fill=(106, 118, 130))
    return np.asarray(im)


def render_clip(clip: dict, cam: tuple, title: str, sub: str) -> list[np.ndarray]:
    model = scene_for(clip)
    ren = mujoco.Renderer(model, H, W)
    c = mujoco.MjvCamera()
    c.lookat[:], c.distance, c.elevation, c.azimuth = np.array(cam[0]), cam[1], cam[2], cam[3]
    out = []
    for d in frames_of(clip, model):
        ren.update_scene(d, camera=c)
        out.append(caption(ren.render().copy(), title, sub))
    ren.close()
    return out


def find_bin(bins: list[dict], want: dict) -> dict | None:
    for b in bins:
        if all(abs(b.get(k, -99) - v) < 1e-6 for k, v in want.items()):
            return b
    return None


def main() -> None:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--skills", nargs="*", help="render only these skills' stills (no video, no sheet)")
    args = ap.parse_args()
    sk = json.loads(SKILLS.read_text(encoding="utf-8"))["skills"]
    IMG.mkdir(parents=True, exist_ok=True)
    video, stills = [], []
    plan = [(sid, *SHOTS[sid], ("ok",)) for sid in SHOTS] + \
           [(sid, *LIMITS[sid], ("unreachable", "collision", "miss")) for sid in LIMITS]
    if args.skills:
        plan = [p for p in plan if p[0] in args.skills]
    for sid, want, look, dist, elev, azim, title, outcomes in plan:
        b = find_bin(sk[sid]["bins"], want)
        cid = next((b["clips"][o] for o in outcomes if b and o in b["clips"]), None)
        if not cid:
            print("no clip for", sid, want)
            continue
        clip = json.loads((CLIPS / f"{cid}.json").read_text(encoding="utf-8"))
        sub = f"{sk[sid]['program']}.py · {b['ok']}/{b['n']} rollouts ok here · {clip['outcome']} shown · MuJoCo physics"
        frames = render_clip(clip, ((look), dist, elev, azim), title, sub)
        key = "limit" if "unreachable" in outcomes else "ok"
        imageio.imwrite(IMG / f"g1-{sid}-{key}.png", frames[int(len(frames) * 0.55)])
        stills.append(frames[int(len(frames) * 0.55)])
        step = max(1, round(clip["fps"] / 20))
        video += [f[::2, ::2] for f in frames[::step]] + [frames[-1][::2, ::2]] * 12
        print(sid, key, cid, len(frames), "frames")
    if args.skills:
        return
    imageio.mimwrite(IMG / "g1-skills.mp4", video, fps=20, codec="libx264", quality=6,
                     macro_block_size=8, ffmpeg_params=["-pix_fmt", "yuv420p", "-movflags", "+faststart"])
    print("video", (IMG / "g1-skills.mp4").stat().st_size / 1e6, "MB")
    # contact sheet of the successes (4 x 2)
    ok = [s[::2, ::2] for s in stills[:8]]
    while len(ok) < 8:
        ok.append(np.full_like(ok[0], 255))
    sheet = np.concatenate([np.concatenate(ok[:4], 1), np.concatenate(ok[4:8], 1)], 0)
    imageio.imwrite(IMG / "g1-skills-sheet.png", sheet)


if __name__ == "__main__":
    main()
