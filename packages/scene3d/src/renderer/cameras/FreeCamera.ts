import { type PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import type { GroundPoint } from "../../field/geometry";
import { distanceToWall } from "../ballpark/layout";
import { HIGHEST_TARGET, keepCameraInPark, keepTargetInPark } from "./parkBounds";

/** Behind home plate, looking out over the infield. */
const HOME_VIEW = { position: [-6, 6.5, 14.5], target: [0, 1, -16], fov: 45 } as const;
const DOUBLE_TAP = { ms: 320, px: 28 };
/** Metres ahead that the middle of the turning stays, so that zooming never runs out. */
const AHEAD = 2;
/** How much closer a double tap or one press of + brings the camera. */
const STEP = { tap: 0.45, key: 0.8 };
/** How much of the way one unit of the wheel takes, and the farthest point that a zoom goes by. */
const WHEEL = 0.0015;
const REACH = 40;

/** The camera a viewer flies by hand, by mouse, touch or keyboard, kept inside the ballpark. */
export class FreeCamera {
  private readonly controls: OrbitControls;
  private readonly tabIndex: number;
  private press: { t: number; x: number; y: number } | null = null;
  private lastTap: { t: number; x: number; y: number } | null = null;
  private readonly fingers = new Map<number, { x: number; y: number }>();
  private people: readonly GroundPoint[] = [];

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.controls = new OrbitControls(camera, canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 0.6;
    // Zooming is done here: OrbitControls swings the view round when it is nearly level.
    this.controls.enableZoom = false;
    // Two fingers walk over the field, not up into the sky.
    this.controls.screenSpacePanning = false;
    this.controls.maxDistance = 90;
    this.controls.keyPanSpeed = 24;
    this.tabIndex = canvas.tabIndex;
    canvas.tabIndex = 0;
    this.controls.listenToKeyEvents(canvas);
    canvas.addEventListener("pointerdown", this.handleDown);
    canvas.addEventListener("pointermove", this.handleMove);
    canvas.addEventListener("pointerup", this.handleUp);
    canvas.addEventListener("pointercancel", this.handleCancel);
    canvas.addEventListener("wheel", this.handleWheel, { passive: false });
    canvas.addEventListener("keydown", this.handleKey);
    this.reset();
  }

  reset(): void {
    this.camera.position.set(...HOME_VIEW.position);
    this.controls.target.set(...HOME_VIEW.target);
    this.camera.fov = HOME_VIEW.fov;
    this.camera.updateProjectionMatrix();
    this.controls.update();
  }

  update(people: readonly GroundPoint[]): void {
    this.people = people;
    const { target } = this.controls;
    this.controls.update();
    this.pushAhead();
    target.set(...keepTargetInPark([target.x, target.y, target.z]));
    const { x, y, z } = this.camera.position;
    this.camera.position.set(...keepCameraInPark([x, y, z], people));
    this.camera.lookAt(target);
  }

  /** Close up to it, the point that the camera turns about moves on, or zooming would stop there. */
  private pushAhead(): void {
    const { target } = this.controls;
    const way = target.clone().sub(this.camera.position);
    const metres = way.length();
    if (metres >= AHEAD || metres === 0) return;
    way.divideScalar(metres);
    // Never into the ground.
    const room = way.y < 0 ? this.camera.position.y / -way.y : AHEAD;
    target.copy(this.camera.position).addScaledVector(way, Math.max(metres, Math.min(AHEAD, room)));
  }

  /** From the camera toward what is at that place of the picture. */
  private ray(clientX: number, clientY: number): Vector3 {
    const box = this.canvas.getBoundingClientRect();
    this.camera.updateMatrixWorld();
    return new Vector3(
      ((clientX - box.left) / box.width) * 2 - 1 || 0,
      1 - ((clientY - box.top) / box.height) * 2 || 0,
      0.5,
    )
      .unproject(this.camera)
      .sub(this.camera.position)
      .normalize();
  }

  /**
   * Moves toward what is under the fingers or the mouse (`scale` below 1), or away from it, without
   * turning: the way there is a share of how far off it is, so the ground is never gone through.
   */
  private zoom(way: Vector3, scale: number): void {
    const { target } = this.controls;
    const far = way.y < -0.01 ? this.camera.position.y / -way.y : Infinity;
    const metres = Math.min(far, Math.max(AHEAD, this.camera.position.distanceTo(target)), REACH);
    const move = way.multiplyScalar(metres * (1 - scale));
    // Both go by what the camera really moves: held at a wall, the view does not turn after it.
    const from = this.camera.position.clone();
    const { x, y, z } = from.clone().add(move);
    this.camera.position.set(...keepCameraInPark([x, y, z], this.people));
    const moved = this.camera.position.clone().sub(from);
    // Nor past where the point that it turns about may be.
    if (moved.y > 0 && target.y + moved.y > HIGHEST_TARGET) {
      moved.multiplyScalar(Math.max(0, (HIGHEST_TARGET - target.y) / moved.y));
      this.camera.position.copy(from).add(moved);
    }
    target.add(moved);
    // Turned about a point under the ground, the view would tip as that point is brought up.
    if (target.y < 0 && this.camera.position.y > 0)
      target.lerpVectors(
        this.camera.position,
        target,
        this.camera.position.y / (this.camera.position.y - target.y),
      );
  }

  /** Goes closer to a spot on the field. Nothing happens for a spot in the sky or the seats. */
  private goTo(clientX: number, clientY: number): void {
    const way = this.ray(clientX, clientY);
    if (way.y >= -0.01) return;
    const metres = this.camera.position.y / -way.y;
    if (!(metres < this.controls.maxDistance)) return;
    const ground = this.camera.position.clone().addScaledVector(way, metres);
    if (distanceToWall(ground.x, ground.z) <= 0) return;
    this.camera.position.lerp(ground, 1 - STEP.tap);
    this.controls.target.copy(ground);
  }

  private handleDown = (event: PointerEvent): void => {
    const { isPrimary, timeStamp, clientX, clientY, pointerId, pointerType } = event;
    if (pointerType === "touch") this.fingers.set(pointerId, { x: clientX, y: clientY });
    // A second finger makes it a pinch, not a tap.
    this.press = isPrimary ? { t: timeStamp, x: clientX, y: clientY } : null;
  };

  private handleMove = ({ pointerId, clientX, clientY }: PointerEvent): void => {
    const finger = this.fingers.get(pointerId);
    if (!finger) return;
    const other = [...this.fingers].find(([id]) => id !== pointerId)?.[1];
    if (other && this.fingers.size === 2) {
      const before = Math.hypot(finger.x - other.x, finger.y - other.y);
      const now = Math.hypot(clientX - other.x, clientY - other.y);
      if (before && now)
        this.zoom(this.ray((clientX + other.x) / 2, (clientY + other.y) / 2), before / now);
    }
    Object.assign(finger, { x: clientX, y: clientY });
  };

  private handleCancel = ({ pointerId }: PointerEvent): void => {
    this.fingers.delete(pointerId);
    this.press = null;
  };

  private handleWheel = (event: WheelEvent): void => {
    event.preventDefault();
    // Lines are what some mice count in.
    // A trackpad's pinch comes as a wheel with Ctrl held, in much smaller numbers.
    const turned = event.deltaY * (event.deltaMode === 1 ? 33 : 1) * (event.ctrlKey ? 10 : 1);
    const scale = Math.min(1.4, Math.max(0.7, Math.exp(turned * WHEEL)));
    this.zoom(this.ray(event.clientX, event.clientY), scale);
  };

  private handleUp = ({ timeStamp, clientX, clientY, pointerId }: PointerEvent): void => {
    this.fingers.delete(pointerId);
    const { press, lastTap } = this;
    const near = (p: { x: number; y: number }) =>
      Math.hypot(clientX - p.x, clientY - p.y) < DOUBLE_TAP.px;
    this.press = null;
    this.lastTap = null;
    if (!press || timeStamp - press.t > DOUBLE_TAP.ms || !near(press)) return;
    if (lastTap && timeStamp - lastTap.t < DOUBLE_TAP.ms * 1.5 && near(lastTap))
      this.goTo(clientX, clientY);
    else this.lastTap = { t: timeStamp, x: clientX, y: clientY };
  };

  private handleKey = (event: KeyboardEvent): void => {
    // Not letters: those belong to the whole broadcast, R to replays.
    if (event.ctrlKey || event.metaKey || event.altKey) return;
    const closer = { "+": STEP.key, "=": STEP.key, "-": 1 / STEP.key }[event.key];
    if (event.key !== "Home" && !closer) return;
    event.preventDefault();
    if (!closer) return this.reset();
    this.zoom(this.camera.getWorldDirection(new Vector3()), closer);
  };

  dispose(): void {
    this.controls.dispose();
    this.canvas.tabIndex = this.tabIndex;
    this.canvas.removeEventListener("pointerdown", this.handleDown);
    this.canvas.removeEventListener("pointermove", this.handleMove);
    this.canvas.removeEventListener("pointerup", this.handleUp);
    this.canvas.removeEventListener("pointercancel", this.handleCancel);
    this.canvas.removeEventListener("wheel", this.handleWheel);
    this.canvas.removeEventListener("keydown", this.handleKey);
  }
}
