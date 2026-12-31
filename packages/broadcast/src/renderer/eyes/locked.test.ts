import { EyesView } from "@blipit/scene3d/renderer/eyes/EyesView";
import type { EyesChoice } from "@blipit/scene3d/renderer/eyes/roles";
import { DEFAULT_SEAT } from "@blipit/scene3d/renderer/seat/seats";
import { SeatView } from "@blipit/scene3d/renderer/seat/SeatView";
import { contactOf } from "@blipit/scene3d/timeline/contact";
import { beforeEach, describe, expect, it } from "vitest";

import { handPitch, handState, withRunners } from "../../testing/handPlays.testHelper";
import { plainCamera } from "../../testing/plainCamera.testHelper";
import { buildPlayScript } from "../../timeline/buildScript";
import { TRIES, tryEverything } from "./tries.testHelper";

/**
 * Players have two eyes, and they are on the play: whoever watches through them can move nothing.
 * A seat in the park is where a viewer looks around. Both take the same canvas in turn, the way
 * `BroadcastScene` hands it over, so that nothing of one is left in the other.
 */
const STEP = 1 / 10;

const before = withRunners(handState(), [true, false, false]);
const hit = buildPlayScript(handPitch({ before, result: "single" }), {
  stage: null,
  pacing: "realistic",
});
const cf = hit.actors.find(({ role }) => role === "CF")!;
const eyes: Record<string, EyesChoice> = {
  batter: { kind: "role", role: "batter" },
  runner: { kind: "role", role: "runner" },
  pitcher: { kind: "role", role: "P" },
  catcher: { kind: "role", role: "C" },
  shortstop: { kind: "role", role: "SS" },
  "plate umpire": { kind: "role", role: "ump_plate" },
  "player by name": { kind: "player", team: cf.team!, id: cf.playerId! },
  "player in the dugout": { kind: "player", team: 1, id: "not-on-the-field" },
};

const setUp = () => {
  const { camera, picture } = plainCamera(0.8);
  const canvas = document.createElement("canvas");
  canvas.setPointerCapture = () => {};
  canvas.releasePointerCapture = () => {};
  const seat: SeatView = new SeatView(camera, canvas, (taken) => taken && view.choose(null));
  const view: EyesView = new EyesView(camera, canvas, () => seat.sit(null));
  /** Around the hit, with `meanwhile` before every picture. */
  const film = (choice: EyesChoice, meanwhile: () => void = () => {}) => {
    const from = contactOf(hit) - 1.5;
    view.choose(choice);
    return Array.from({ length: 80 }, (_, i) => {
      view.setActive(true);
      meanwhile();
      view.update({ script: hit, time: from + i * STEP }, STEP);
      return picture();
    });
  };
  return { canvas, seat, view, picture, film };
};
const distance = (a: number[], b: number[]) => Math.hypot(...a.map((v, i) => v - b[i]!));
/** The most that any picture of one film is away from the same one of another. */
const apart = (a: number[][], b: number[][]) =>
  Math.max(...a.map((one, i) => distance(one, b[i]!)));

describe("somebody's eyes", () => {
  it.each(Object.keys(eyes))("show the same pictures whatever the viewer tries (%s)", (who) => {
    const { film, canvas } = setUp();
    const tried = film(eyes[who]!, () => tryEverything(canvas));
    expect(apart(tried, setUp().film(eyes[who]!))).toBeLessThan(1e-6);
  });

  it("stay locked while the game is paused", () => {
    const { film, canvas, view, picture } = setUp();
    film(eyes.catcher!);
    const time = contactOf(hit) + 3;
    // The head may still finish its turn.
    for (let i = 0; i < 100; i++) view.update({ script: hit, time }, STEP);
    const before = picture();
    for (let i = 0; i < 20; i++) {
      tryEverything(canvas);
      view.update({ script: hit, time }, STEP);
    }
    expect(distance(picture(), before)).toBeLessThan(1e-3);
  });

  it("keep nothing of a seat that looked away through binoculars", () => {
    const fresh = setUp().film(eyes.shortstop!);

    const fromSeat = setUp();
    fromSeat.seat.sit(DEFAULT_SEAT);
    tryEverything(fromSeat.canvas);
    fromSeat.seat.update(null, STEP);
    expect(apart(fromSeat.film(eyes.shortstop!), fresh)).toBeLessThan(1e-6);
    expect(fromSeat.seat.taken).toBe(false);
  });

  it("take no keyboard focus, because there is nothing to steer", () => {
    const { canvas, seat, film } = setUp();
    seat.sit(DEFAULT_SEAT);
    expect(canvas.tabIndex).toBe(0);
    film(eyes.batter!);
    expect(canvas.tabIndex).toBe(-1);
  });
});

describe("a seat in the park", () => {
  let scene: ReturnType<typeof setUp>;
  beforeEach(() => {
    scene = setUp();
  });
  const settled = () => {
    for (let i = 0; i < 60; i++) scene.seat.update(null, STEP);
    return scene.picture();
  };

  it.each(["a drag", "a pinch", "the wheel", "the keyboard"])(
    "still moves with %s, also after watching through a player's eyes",
    (how) => {
      scene.film(eyes.catcher!);
      scene.seat.sit(DEFAULT_SEAT);
      expect(scene.view.taken).toBe(false);
      const before = settled();
      TRIES[how]!(scene.canvas);
      expect(distance(settled(), before)).toBeGreaterThan(0.02);
    },
  );

  it("goes back to the play from wherever the viewer looked", () => {
    scene.seat.sit(DEFAULT_SEAT);
    const before = settled();
    TRIES["a drag"]!(scene.canvas);
    expect(scene.seat.attention()).toBe("own");
    settled();
    scene.seat.look("play");
    expect(distance(settled(), before)).toBeLessThan(1e-3);
  });
});
