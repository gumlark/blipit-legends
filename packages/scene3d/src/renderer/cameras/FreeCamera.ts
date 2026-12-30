import { type PerspectiveCamera, Vector3 } from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

import type { GroundPoint } from "../../field/geometry";
import { keepCameraInPark, keepTargetInPark } from "./parkBounds";

/** Behind home plate, looking out over the infield. */
const HOME_VIEW = { position: [-6, 6.5, 14.5], target: [0, 1, -16], fov: 45 } as const;
const DOUBLE_TAP = { ms: 320, px: 28 };
/** Metres ahead that the middle of the turning stays, so that zooming never runs out. */
const AHEAD = 2;
/** How much closer a double tap or one press of + brings the camera. */
const STEP = { tap: 0.45, key: 0.8 };

/** The camera a viewer flies by hand, by mouse, touch or keyboard, kept inside the ballpark. */
export class FreeCamera {
  private readonly controls: OrbitControls;
  private readonly tabIndex: number;
  private press: { t: number; x: number; y: number } | null = null;
  private lastTap: { t: number; x: number; y: number } | null = null;

  constructor(
    private readonly camera: PerspectiveCamera,
    private readonly canvas: HTMLCanvasElement,
  ) {
    this.controls = new OrbitControls(camera, canvas);
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 0.6;
    // Toward the fingers or the mouse, not toward the middle of the picture.
    this.controls.zoomToCursor = true;
    // Two fingers walk over the field, not up into the sky.
    this.controls.screenSpacePanning = false;
    this.controls.maxDistance = 90;
    this.controls.keyPanSpeed = 24;
    this.tabIndex = canvas.tabIndex;
    canvas.tabIndex = 0;
    this.controls.listenToKeyEvents(canvas);
    canvas.addEventListener("pointerdown", this.handleDown);
    canvas.addEventListener("pointerup", this.handleUp);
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

  /** Goes closer to a spot on the field. Nothing happens for a spot in the sky or the seats. */
  private goTo(clientX: number, clientY: number): void {
    const box = this.canvas.getBoundingClientRect();
    const spot = new Vector3(
      ((clientX - box.left) / box.width) * 2 - 1,
      1 - ((clientY - box.top) / box.height) * 2,
      0.5,
    ).unproject(this.camera);
    const way = spot.sub(this.camera.position).normalize();
    if (way.y >= -0.01) return;
    const metres = this.camera.position.y / -way.y;
    if (!(metres < this.controls.maxDistance)) return;
    const ground = this.camera.position.clone().addScaledVector(way, metres);
    this.camera.position.lerp(ground, 1 - STEP.tap);
    this.controls.target.copy(ground);
  }

  private handleDown = ({ isPrimary, timeStamp, clientX, clientY }: PointerEvent): void => {
    // A second finger makes it a pinch, not a tap.
    this.press = isPrimary ? { t: timeStamp, x: clientX, y: clientY } : null;
  };

  private handleUp = ({ timeStamp, clientX, clientY }: PointerEvent): void => {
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
    const { target } = this.controls;
    this.camera.position.sub(target).multiplyScalar(closer).add(target);
  };

  dispose(): void {
    this.controls.dispose();
    this.canvas.tabIndex = this.tabIndex;
    this.canvas.removeEventListener("pointerdown", this.handleDown);
    this.canvas.removeEventListener("pointerup", this.handleUp);
    this.canvas.removeEventListener("keydown", this.handleKey);
  }
}
