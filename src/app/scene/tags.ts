// Progress lines above the robots' heads, as plain DOM elements over the canvas (src/app/ui/RobotTags.tsx)
// placed every frame by projecting a point above each robot (TagProjector in Scene.tsx). drei's
// Html renders through a second React root, which did not commit in this app.
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { robotPose } from "../../core/sim";
import { store } from "../store";

/** robot id -> its tag element (registered by RobotTags) */
export const robotTags = new Map<string, HTMLElement>();
/** resident id -> the world position of their head's centre (set by ResidentMesh every frame) */
export const residentHeads = new Map<string, Vector3>();
/** resident id -> their speech or thought bubble element (registered by ResidentBubbles) */
export const residentBubbles = new Map<string, HTMLElement>();
/** how far above the head's centre a speech bubble sits (m): clear of the mood orb */
const SPEECH_ABOVE_HEAD = 0.6;

/** Height of a robot's progress line above the floor (scene units, one per 0.6 m cell): over the
 * G1's status orb. */
const TAG_Y = 2.85;

const v = new Vector3();

export function TagProjector() {
  const { camera, size } = useThree();
  useFrame(() => {
    const { sim, ui } = store;
    for (const [id, el] of robotTags) {
      const r = sim.robot(id);
      // through a robot's own eyes its tag would sit on the camera
      const own = ui.camera === "ego" && id === (ui.selectedRobot ?? sim.robots[0]?.id);
      if (!r || own || ui.mode !== "live" || !el.dataset.on) {
        el.style.display = "none";
        continue;
      }
      const p = robotPose(r, store.renderTick());
      v.set(p.x + 0.5, TAG_Y, p.y + 0.5).project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "flex";
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    }
    // thought bubbles beside the residents' heads, up and to the right; a speech bubble (asking
    // for a drink) centred above the head, over the mood orb
    for (const [id, el] of residentBubbles) {
      const head = residentHeads.get(id);
      const p = sim.residents.find((x) => x.id === id);
      if (!head || !p || p.away || ui.mode !== "live" || !el.dataset.on) {
        el.style.display = "none";
        continue;
      }
      const speech = el.classList.contains("speech");
      v.copy(head);
      if (speech) v.y += SPEECH_ABOVE_HEAD;
      v.project(camera);
      if (v.z > 1 || Math.abs(v.x) > 1.2 || Math.abs(v.y) > 1.2) {
        el.style.display = "none";
        continue;
      }
      el.style.display = "block";
      const x = ((v.x + 1) / 2) * size.width;
      const y = ((1 - v.y) / 2) * size.height;
      el.style.transform = speech
        ? `translate(${x.toFixed(1)}px, ${(y - 8).toFixed(1)}px) translate(-50%, -100%)`
        : `translate(${(x + 14).toFixed(1)}px, ${(y - 16).toFixed(1)}px) translate(0, -100%)`;
    }
  });
  return null;
}
