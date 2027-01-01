import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";

import { distanceToWall, offsetPoint, WALL_LENGTH } from "../ballpark/layout";
import { FreeCamera } from "./FreeCamera";
import { keepCameraInPark } from "./parkBounds";

describe("keepCameraInPark", () => {
  it("holds a camera inside the walls from anywhere, at any height", () => {
    for (let a = 0; a < Math.PI * 2; a += 0.11)
      for (const r of [0, 12, 18.4, 30, 90, 150, 400])
        for (const height of [-20, 0, 2, 9, 200]) {
          const [x, y, z] = keepCameraInPark([Math.sin(a) * r, height, Math.cos(a) * r]);
          expect(y).toBeGreaterThan(0.25);
          expect(y).toBeLessThan(40);
          expect(distanceToWall(x, z)).toBeGreaterThan(0.75);
        }
  });

  it("slides along the edge without jumping", () => {
    let previous: number[] | null = null;
    for (let u = 0; u < WALL_LENGTH; u += 0.5) {
      const [x, z] = offsetPoint(u, 1.5);
      const at = keepCameraInPark([x, 6, z]);
      if (previous)
        expect(Math.hypot(at[0] - previous[0], at[2] - previous[2]), `at ${u}`).toBeLessThan(2);
      previous = at;
    }
  });

  it("steps around people but may fly over them", () => {
    const person = [3, -20] as const;
    const beside = keepCameraInPark([3.1, 1.6, -20], [person]);
    expect(Math.hypot(beside[0] - 3, beside[2] + 20)).toBeGreaterThan(0.7);
    expect(keepCameraInPark([3.1, 6, -20], [person])).toEqual([3.1, 6, -20]);
  });

  it("leaves a camera alone where it is allowed to be", () => {
    expect(keepCameraInPark([4, 5, -30])).toEqual([4, 5, -30]);
  });
});

describe("FreeCamera", () => {
  const setup = () => {
    const canvas = document.createElement("canvas");
    canvas.setPointerCapture = () => {};
    canvas.releasePointerCapture = () => {};
    const camera = new PerspectiveCamera(30, 0.5, 0.3, 900);
    const free = new FreeCamera(camera, canvas);
    const home = camera.position.clone();
    const stray = () => {
      camera.position.set(80, 90, 300);
      free.update([]);
    };
    return { canvas, camera, free, home, stray };
  };
  const tap = (canvas: HTMLCanvasElement) => {
    for (const type of ["pointerdown", "pointerup"])
      canvas.dispatchEvent(
        Object.assign(new MouseEvent(type, { clientX: 50, clientY: 50, bubbles: true }), {
          isPrimary: true,
          pointerId: 1,
          pointerType: "touch",
        }),
      );
  };

  it("comes back inside after being dragged out", () => {
    const { camera, stray, free } = setup();
    stray();
    expect(distanceToWall(camera.position.x, camera.position.z)).toBeGreaterThan(0.7);
    free.dispose();
  });

  it("returns behind the plate on the Home key, not on a tap or the replay key", () => {
    const { canvas, camera, home, stray, free } = setup();
    stray();
    tap(canvas);
    expect(camera.position.distanceTo(home)).toBeGreaterThan(5);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "r" }));
    expect(camera.position.distanceTo(home)).toBeGreaterThan(5);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "Home" }));
    expect(camera.position.distanceTo(home)).toBeLessThan(0.01);
    free.dispose();
  });

  it("goes closer to the spot on the field that was double tapped", () => {
    const { canvas, camera, home, free } = setup();
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    camera.updateMatrixWorld();
    tap(canvas);
    tap(canvas);
    free.update([]);
    expect(camera.position.y).toBeLessThan(home.y * 0.6);
    free.dispose();
  });

  it("zooms on past the point it turns about, down to the grass and no further", () => {
    const { canvas, camera, free, home } = setup();
    const plus = () => {
      canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
      free.update([]);
    };
    for (let i = 0; i < 60; i++) plus();
    expect(camera.position.distanceTo(home)).toBeGreaterThan(20);
    expect(camera.position.y).toBeGreaterThanOrEqual(0.3);
    expect(camera.position.y).toBeLessThan(0.6);
    canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "-" }));
    free.update([]);
    free.dispose();
  });

  it("zooms toward where the mouse is without swinging the view, down to the grass", () => {
    const { canvas, camera, free } = setup();
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    const heading = () => camera.getWorldDirection(new Vector3()).clone();
    camera.position.set(0, 3, -10);
    free.update([]);
    const before = heading();
    for (let i = 0; i < 5; i++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 95, clientY: 90 }));
      free.update([]);
    }
    expect(heading().angleTo(before)).toBeLessThan(0.05);
    for (let i = 0; i < 80; i++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: 50, clientY: 90 }));
      free.update([]);
    }
    expect(camera.position.y).toBeGreaterThanOrEqual(0.3);
    expect(camera.position.y).toBeLessThan(0.6);
    free.dispose();
  });

  it("pinches closer as two fingers part", () => {
    const { canvas, camera, home, free } = setup();
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    const finger = (type: string, pointerId: number, clientX: number) =>
      canvas.dispatchEvent(
        Object.assign(new MouseEvent(type, { clientX, clientY: 60 }), {
          pointerId,
          pointerType: "touch",
          isPrimary: pointerId === 1,
        }),
      );
    finger("pointerdown", 1, 40);
    finger("pointerdown", 2, 60);
    finger("pointermove", 2, 90);
    free.update([]);
    expect(camera.position.distanceTo(home)).toBeGreaterThan(3);
    expect(camera.position.y).toBeLessThan(home.y);
    free.dispose();
  });

  it("does not swing round when zooming out ends at the backstop", () => {
    const { canvas, camera, free } = setup();
    canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 100, height: 100 }) as DOMRect;
    const before = camera.getWorldDirection(new Vector3()).clone();
    for (let i = 0; i < 30; i++) {
      canvas.dispatchEvent(new WheelEvent("wheel", { deltaY: 100, clientX: 50, clientY: 50 }));
      free.update([]);
    }
    expect(camera.getWorldDirection(new Vector3()).angleTo(before)).toBeLessThan(0.15);
    free.dispose();
  });
});
