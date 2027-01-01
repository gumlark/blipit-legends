import { SECTIONS } from "@blipit/scene3d/renderer/ballpark/stands";
import { SeatCamera } from "@blipit/scene3d/renderer/seat/SeatCamera";
import { DEFAULT_SEAT, FAVORITE_SEATS, seatFor } from "@blipit/scene3d/renderer/seat/seats";
import { pitcherToFollow, SeatView } from "@blipit/scene3d/renderer/seat/SeatView";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeEach, describe, expect, it } from "vitest";

import { handChange, handState } from "../../testing/handPlays.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";

/** Where things are in the picture, which only a real camera can tell. The rest is a unit test. */
describe("what somebody in a seat has in the picture", () => {
  let camera: PerspectiveCamera;
  let canvas: HTMLCanvasElement;
  let view: SeatView;
  const settle = (frame: Parameters<SeatView["update"]>[0] = null) => {
    for (let i = 0; i < 60; i++) view.update(frame, 0.1);
    camera.updateMatrixWorld();
  };
  /** Radians between the middle of the picture and a spot. */
  const off = (spot: readonly [number, number, number]) =>
    camera
      .getWorldDirection(new Vector3())
      .angleTo(new Vector3(...spot).sub(camera.position).normalize());

  beforeEach(() => {
    camera = new PerspectiveCamera(30, 16 / 9, 0.3, 900);
    canvas = document.createElement("canvas");
    view = new SeatView(camera, canvas);
    view.sit(DEFAULT_SEAT);
    settle();
  });

  // Projection coordinates run from -1 to 1. Measure from the nearer lens centre in picture heights.
  const expectInLens = (point: Vector3, covered = 0) => {
    const { x, y } = point.project(camera);
    const radius = Math.min(0.3 * camera.aspect, 0.48 * (1 - covered));
    const offset = Math.min(0.19 * camera.aspect, 0.36 * (1 - covered));
    const distance = Math.hypot((Math.abs(x) * camera.aspect) / 2 - offset, (y - covered) / 2);
    expect(distance).toBeLessThan(radius * 0.91);
  };

  it.each([
    // Stage width, height, and the camera panel's top edge in stage pixels.
    [390, 640, 256],
    [390, 640, 160],
    [390, 844, 460],
    [390, 400, 329],
    [640, 360, 140],
  ])(
    "keeps the batter in the clear opening on %i × %i with the panel at %i",
    (width, height, top) => {
      Object.defineProperty(canvas, "clientWidth", { value: width });
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      const covered = 1 - top / height;
      for (const { seat } of FAVORITE_SEATS) {
        view.sit(seat);
        for (let i = 0; i < 5; i++)
          canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
        for (const cover of [covered, 0]) {
          view.setCovered(cover);
          settle();
          const batter = new Vector3(0, 1, 0);
          const y = ((1 - batter.clone().project(camera).y) * height) / 2;
          expect(y).toBeGreaterThan(0);
          expect(y).toBeLessThan(cover ? top : height);
          expectInLens(batter, cover);
        }
      }
    },
  );

  it.each([0.46, 0.84, 1, 16 / 9, 2.23])(
    "keeps a high fly clear of the rim at aspect %f",
    (aspect) => {
      view.dispose();
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
      const seat = new SeatCamera(camera, canvas, () => {}, false);
      seat.sit(seatFor(DEFAULT_SEAT));
      for (let i = 0; i < 5; i++) canvas.dispatchEvent(new KeyboardEvent("keydown", { key: "+" }));
      for (let i = 0; i < 60; i++) seat.update([0, 25, -70], 0.1);
      camera.updateMatrixWorld();
      expectInLens(new Vector3(0, 25, -70));
      seat.dispose();
    },
  );

  it.each([16 / 9, 0.45])("looks down at a new pitcher in the bullpen, aspect %f", (aspect) => {
    const event = handChange(handState(), "pitching_change");
    const script = buildPlayScript(event, { stage: null, pacing: "realistic", fromStands: true });
    const from = pitcherToFollow(script, 0)!;
    const behindPen = SECTIONS.filter(({ tier }) => tier.name === "bleacher").reduce((a, b) =>
      Math.hypot(a.centre[0] - from[0], a.centre[2] - from[2]) <
      Math.hypot(b.centre[0] - from[0], b.centre[2] - from[2])
        ? a
        : b,
    );
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    view.sit({ section: behindPen.id, row: 0, place: 0.5 });
    settle({ script, time: 0 });
    const seen = new Vector3(...from).project(camera);
    expect(Math.abs(seen.x)).toBeLessThan(0.95);
    expect(Math.abs(seen.y)).toBeLessThan(0.95);
    expect(seen.z).toBeLessThan(1);
    // Back to the game once the change is over.
    settle();
    expect(off(from)).toBeGreaterThan(0.3);
  });
});
