// What an operator input asks of the G1's hands. Shared by every input (keyboard, gamepad, webcam
// hand, touch) and read by the live physics. Robot frame: x forward, y left, z up, metres.

export type Vec3 = [number, number, number];

/** One arm's command: a velocity (keys, sticks, touch drags) or an absolute target (hand
 * tracking), plus the wanted hand closure. */
export interface ArmCommand {
  /** pad velocity (m/s) */
  vel?: Vec3;
  /** absolute pad target */
  target?: Vec3;
  /** wanted hand closure: 0 open .. 1 fully closed */
  pinch: number;
}

export interface Command {
  right: ArmCommand;
  /** only in two-handed tasks; absent = the left hand holds still */
  left?: ArmCommand;
  /** wrist roll rate for pouring (rad/s, positive tips the held item forward); absent = hold */
  tilt?: number;
}

/** Hand closures the touch and gamepad buttons ask for. GRIP closes until the thumb and finger
 * pads meet (the measured programs' pad closure, 0.9 of the hand's range: enough for the grasp
 * rule); CLOSE is the hand's full range (a fist, e.g. to push a lever). */
export const PINCH = { open: 0, grip: 0.9, close: 1 } as const;

/** The camera's axes in the robot frame, so a screen drag can move the hand the way it looks
 * on screen. Unit vectors. */
export interface CameraBasis {
  /** screen right */
  right: Vec3;
  /** screen up */
  up: Vec3;
  /** into the screen */
  forward: Vec3;
}

export type InputKind = "keyboard" | "gamepad" | "hand" | "touch";

export interface Input {
  kind: InputKind;
  /** a short status for the HUD ("no gamepad found", "hand lost") */
  status(): string;
  read(): Command;
  dispose(): void;
}

export const IDLE: Command = { right: { pinch: 0 } };
