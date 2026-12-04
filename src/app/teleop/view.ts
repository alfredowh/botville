// The teleop 3D view: the G1 posed from the physics state, the task's furniture and item, a side camera the
// user can orbit and the robot's head camera. Plain three.js on its own canvas (the house scene is
// paused and hidden behind the teleop overlay).
import {
  AmbientLight,
  BoxGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Group,
  LatheGeometry,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Meta, TeleopState, Vec3 } from "./sim";

/** MuJoCo (x forward, y left, z up) to three.js (y up; the G1 model faces +z, its left is +x) */
const MJ_TO_THREE = new Matrix4().set(0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 1);
const toThree = (p: Vec3) => new Vector3(p[1], p[2], p[0]);
const modelUrl = () => new URL(`${import.meta.env.BASE_URL}g1/g1.gltf.json`, document.baseURI).href;

interface Joint {
  node: Object3D;
  rest: Quaternion;
  axis: Vector3;
}

export class TeleopView {
  private renderer: WebGLRenderer;
  private scene = new Scene();
  private world = new Group();
  /** the item (bowl or can), posed from the physics state */
  private bowl = new Group();
  private furniture = new Group();
  private sceneTask = "";
  private bowlMat = new MeshStandardMaterial({
    color: "#f4f1ea",
    side: DoubleSide,
    roughness: 0.5,
  });
  private targetDot: Mesh;
  private side: PerspectiveCamera;
  private eyes: PerspectiveCamera;
  private controls: OrbitControls;
  private joints = new Map<string, Joint>();
  private pelvis: Object3D | null = null;
  private tq = new Quaternion();
  camera: "side" | "eyes" = "side";

  constructor(private canvas: HTMLCanvasElement) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio));
    const s = this.scene;
    s.background = new Color("#e9ece6");
    s.add(new AmbientLight("#ffffff", 1.4));
    const sun = new DirectionalLight("#ffffff", 2.2);
    sun.position.set(-1, 3, 2);
    s.add(sun);
    this.world.matrixAutoUpdate = false;
    this.world.matrix.copy(MJ_TO_THREE);
    s.add(this.world);

    this.world.add(
      new Mesh(
        new PlaneGeometry(6, 6),
        new MeshStandardMaterial({ color: "#d8d2c4", roughness: 0.8 }),
      ),
    );
    this.world.add(this.furniture);
    this.world.add(this.bowl);
    this.targetDot = new Mesh(
      new SphereGeometry(0.012, 16, 12),
      new MeshStandardMaterial({ color: "#1baf7a", transparent: true, opacity: 0.55 }),
    );
    this.world.add(this.targetDot);

    this.side = new PerspectiveCamera(50, 1, 0.02, 30);
    this.side.position.copy(toThree([1.45, -1.25, 1.55]));
    this.controls = new OrbitControls(this.side, canvas);
    this.controls.target.copy(toThree([0.4, -0.15, 0.82]));
    this.controls.update();
    this.eyes = new PerspectiveCamera(80, 1, 0.02, 30);
    this.eyes.position.copy(toThree([0.08, 0, 1.22]));
    this.eyes.lookAt(toThree([0.5, -0.15, 0.76]));

    this.loadModel(3);
    this.resize();
  }

  /** called with a message when the G1 model cannot be loaded (after retries) */
  onError: (msg: string) => void = () => {};

  /** The G1 glTF; retried, since the house view may be fetching the same large file. */
  private loadModel(tries: number): void {
    new GLTFLoader().load(
      modelUrl(),
      (gltf) => {
        gltf.scene.traverse((o) => {
          const j = o.userData?.joint;
          const a = o.userData?.axis;
          if (typeof j === "string" && Array.isArray(a))
            this.joints.set(j, {
              node: o,
              rest: o.quaternion.clone(),
              axis: new Vector3(a[0], a[1], a[2]),
            });
          if (o.name === "pelvis") this.pelvis = o;
        });
        this.scene.add(gltf.scene);
      },
      undefined,
      (err) => {
        if (tries > 1) setTimeout(() => this.loadModel(tries - 1), 1000);
        else this.onError(`The G1 model failed to load: ${String(err)}`);
      },
    );
  }

  resize(): void {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    this.renderer.setSize(w, h, false);
    for (const c of [this.side, this.eyes]) {
      c.aspect = w / Math.max(1, h);
      c.updateProjectionMatrix();
    }
  }

  /** Build the task's furniture (boxes from the exported scene) and item, once per task. */
  private setScene(meta: Meta): void {
    if (this.sceneTask === meta.task) return;
    this.sceneTask = meta.task;
    this.furniture.clear();
    for (const b of meta.boxes) {
      const box = new Mesh(
        new BoxGeometry(b.size[0] * 2, b.size[1] * 2, b.size[2] * 2),
        new MeshStandardMaterial({
          color: new Color(b.rgba[0], b.rgba[1], b.rgba[2]),
          roughness: 0.8,
        }),
      );
      box.position.set(...b.pos);
      box.quaternion.set(b.quat[1], b.quat[2], b.quat[3], b.quat[0]);
      this.furniture.add(box);
    }
    this.bowl.clear();
    if (meta.item === "can") {
      // a 330 ml can, 3.3 cm radius, 12.2 cm tall (measure/g1), origin at its base
      const can = new Mesh(new CylinderGeometry(0.033, 0.033, 0.122, 24), this.bowlMat);
      can.rotation.x = Math.PI / 2; // cylinder axis (local y) to MuJoCo z
      can.position.z = 0.061;
      this.bowl.add(can);
    } else {
      // the bowl: base 4.5 cm, rim 8 cm radius, 5.5 cm high (measure/g1 constants), open on top
      const profile = [
        [0, 0],
        [0.045, 0],
        [0.06, 0.02],
        [0.075, 0.045],
        [0.08, 0.055],
      ].map(([x, y]) => new Vector2(x, y));
      const bowl = new Mesh(new LatheGeometry(profile, 32), this.bowlMat);
      bowl.rotation.x = Math.PI / 2;
      this.bowl.add(bowl);
    }
    this.bowlColor = meta.item === "can" ? "#d9483b" : "#f4f1ea";
    // look at the item from the side and from the head
    const [x, y, z] = meta.item_pos;
    this.controls.target.copy(toThree([x - 0.05, y - 0.05, z + 0.05]));
    // the table from the front right; the fridge over the right shoulder (the working hand), into the open front
    this.side.position.copy(
      toThree(meta.item === "can" ? [x - 1.05, y - 0.6, z + 0.2] : [x + 1.0, y - 1.15, z + 0.75]),
    );
    this.controls.update();
    this.eyes.lookAt(toThree([x + 0.05, y, z]));
  }

  private bowlColor = "#f4f1ea";

  /** Pose everything from the physics state and draw one frame. */
  render(st: TeleopState | null, meta: Meta | null): void {
    if (meta) this.setScene(meta);
    if (st && meta) {
      this.pelvis?.position.set(0, 0, meta.stand_z);
      for (const [name, j] of this.joints) {
        const angle = st.joints[name] ?? meta.pose[name] ?? 0;
        j.node.quaternion.copy(j.rest).multiply(this.tq.setFromAxisAngle(j.axis, angle));
      }
      this.bowl.position.set(...st.itemPos);
      const [w, x, y, z] = st.itemQuat;
      this.bowl.quaternion.set(x, y, z, w);
      this.targetDot.position.set(...st.target);
      const near = st.featureDist < meta.grasp_capture_m;
      this.bowlMat.color.set(st.grasped ? "#8fd3b6" : near ? "#cdeedd" : this.bowlColor);
    }
    this.renderer.render(this.scene, this.camera === "eyes" ? this.eyes : this.side);
  }

  dispose(): void {
    this.controls.dispose();
    this.renderer.dispose();
  }
}
