// Labels above the robots' heads, as plain DOM elements over the canvas (src/app/ui/RobotTags.tsx)
// placed every frame by projecting a point above each robot (TagProjector in Scene.tsx). drei's
// Html renders through a second React root, which did not commit in this app.
import { useFrame, useThree } from "@react-three/fiber";
import { Vector3 } from "three";
import { robotPose } from "../../core/sim";
import { store } from "../store";

/** robot id -> its tag element (registered by RobotTags) */
export const robotTags = new Map<string, HTMLElement>();

/** Height of a tag above the floor (scene units, one per 0.6 m cell): over the G1's status orb. */
const TAG_Y = 3.3;

const v = new Vector3();

export function TagProjector() {
  const { camera, size } = useThree();
  useFrame(() => {
    const { sim, ui } = store;
    for (const [id, el] of robotTags) {
      const r = sim.robot(id);
      // through a robot's own eyes its tag would sit on the camera
      const own = ui.camera === "ego" && id === (ui.selectedRobot ?? sim.robots[0]?.id);
      if (!r || own || ui.mode !== "live") {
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
  });
  return null;
}
