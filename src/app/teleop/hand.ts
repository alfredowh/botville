// Hand teleop from the laptop webcam: MediaPipe HandLandmarker (the model ../ANTS/hurobo uses),
// self-hosted, CPU delegate. Frames stay in the browser.
//
// Mapping (2D webcam, no metric depth; hurobo uses solvePnP with a calibrated camera instead):
// - the thumb-index midpoint moves the pad sideways (image x, mirrored like a selfie) and up and
//   down (image y);
// - the hand's apparent size (wrist to middle knuckle) gives depth: a hand closer to the camera
//   (bigger) reaches forward;
// - the pinch is the thumb-index gap relative to the hand size.
// Positions are relative to a calibration pose ("hold your hand in the middle, open"), smoothed,
// and the target holds still while the hand is lost (the grip does not drop).
import { FilesetResolver, HandLandmarker } from "@mediapipe/tasks-vision";
import type { Input } from "./input";
import type { Command, Vec3 } from "./sim";

const BASE = new URL(`${import.meta.env.BASE_URL}teleop/mediapipe/`, document.baseURI).href;
/** pad position the calibration pose maps to until a task sets its own (robot frame, m) */
const DEFAULT_HOME: Vec3 = [0.3, -0.22, 0.92];
const GAIN = { lateral: 0.7, vertical: 0.6, forward: 0.5 };
/** thumb-index gap / hand size: open at or above OPEN, closed at or below CLOSED */
const OPEN = 0.55;
const CLOSED = 0.18;

interface Calib {
  x: number;
  y: number;
  size: number;
}

export interface HandInput extends Input {
  calibrate(): void;
  /** where the calibration pose puts the hand: the task's ready point; re-centres */
  setHome(home: Vec3): void;
  /** landmarks of the last frame in image coordinates 0..1, for the preview overlay */
  landmarks: { x: number; y: number }[] | null;
  video: HTMLVideoElement;
}

export async function hand(initialHome: Vec3 = DEFAULT_HOME): Promise<HandInput> {
  const video = document.createElement("video");
  video.muted = true;
  video.playsInline = true;
  const stream = await navigator.mediaDevices.getUserMedia({
    video: { width: 640, height: 480, frameRate: 30 },
    audio: false,
  });
  video.srcObject = stream;
  await video.play();
  const fileset = await FilesetResolver.forVisionTasks(BASE);
  const lm = await HandLandmarker.createFromOptions(fileset, {
    baseOptions: { modelAssetPath: `${BASE}hand_landmarker.task`, delegate: "CPU" },
    runningMode: "VIDEO",
    numHands: 1,
  });

  let calib: Calib | null = null;
  let wantCalib = true; // the first steady detection becomes the calibration
  let home: Vec3 = [...initialHome];
  let target: Vec3 = [...home];
  let pinch = 0;
  let lostSince: number | null = null;
  let lastT = -1;
  let raf = 0;
  const self: HandInput = {
    kind: "hand",
    landmarks: null,
    video,
    status() {
      if (!self.landmarks)
        return lostSince !== null && performance.now() - lostSince > 500
          ? "Hand lost: the G1 holds still. Show your hand to the camera."
          : "Looking for your hand…";
      if (!calib) return "Hold your hand in the middle of the picture, open, to calibrate";
      return `Hand tracked · pinch ${Math.round(pinch * 100)}% · press K to re-centre`;
    },
    read(): Command {
      return { target: [...target], pinch };
    },
    calibrate() {
      wantCalib = true;
    },
    setHome(h: Vec3) {
      home = [...h];
      target = [...h];
      wantCalib = true;
    },
    dispose() {
      cancelAnimationFrame(raf);
      for (const t of stream.getTracks()) t.stop();
      lm.close();
    },
  };

  const loop = () => {
    raf = requestAnimationFrame(loop);
    if (video.readyState < 2 || video.currentTime === lastT) return;
    lastT = video.currentTime;
    const res = lm.detectForVideo(video, performance.now());
    const p = res.landmarks?.[0];
    if (!p) {
      self.landmarks = null;
      lostSince ??= performance.now();
      return;
    }
    lostSince = null;
    self.landmarks = p.map((q) => ({ x: q.x, y: q.y }));
    const thumb = p[4];
    const index = p[8];
    const wrist = p[0];
    const knuckle = p[9];
    if (!thumb || !index || !wrist || !knuckle) return;
    const size = Math.hypot(knuckle.x - wrist.x, knuckle.y - wrist.y);
    const mx = (thumb.x + index.x) / 2;
    const my = (thumb.y + index.y) / 2;
    if (wantCalib) {
      calib = { x: mx, y: my, size };
      wantCalib = false;
    }
    if (!calib) return;
    const goal: Vec3 = [
      home[0] + GAIN.forward * (size / calib.size - 1),
      home[1] + GAIN.lateral * (mx - calib.x), // selfie mirror: hand to your right moves it right
      home[2] - GAIN.vertical * (my - calib.y),
    ];
    target = [
      target[0] + 0.35 * (goal[0] - target[0]),
      target[1] + 0.35 * (goal[1] - target[1]),
      target[2] + 0.35 * (goal[2] - target[2]),
    ];
    const gap = Math.hypot(thumb.x - index.x, thumb.y - index.y) / Math.max(size, 1e-3);
    const want = Math.max(0, Math.min(1, (OPEN - gap) / (OPEN - CLOSED)));
    pinch += 0.5 * (want - pinch);
  };
  loop();
  return self;
}
