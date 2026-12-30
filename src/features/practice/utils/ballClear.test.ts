import "fake-indexeddb/auto";

import { sampleBall } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { PerspectiveCamera, Vector3 } from "three";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { resultHeight } from "../components/BattingStage/styles";
import { BattingRound } from "./battingRound";
import { battingView, liftOver, lookAfter, standsOf } from "./battingView";
import { forgivingAt, SLOWER } from "./ladder";
import { chooseCall } from "./pitches";
import { LOFT } from "./words";

const FRAME = 1 / 60;
/** Nearer than this the camera has not left the plate yet. */
const LEAVES = 9;
let game: PracticeGame;
beforeAll(async () => {
  game = practiceGame(startEngineGame().view(), 7, await loadGamePhysics());
});

/** The sizes of the picture that a phone's or a computer's window leaves, in pixels. */
it.each([
  ["a phone", 411, 596, false],
  ["a phone in full screen", 411, 850, false],
  ["a phone with the Swing button", 411, 716, true],
  ["a short phone", 360, 454, false],
  ["a computer", 1280, 680, false],
] as const)(
  "never lets the words hide a ball that the camera follows, on %s",
  (_, w, h, hasButton) => {
    const words = resultHeight(hasButton);
    const round = new BattingRound({
      game: () => game,
      choose: (number, { kinds, pitcher }) => chooseCall({ seed: 3, number, kinds, pitcher, family: "mix", level: 0, easy: true }), // prettier-ignore
      slower: () => SLOWER[0],
      forgiving: () => forgivingAt(0),
      onSettled: () => {},
    });
    const camera = new PerspectiveCamera();
    let followed = 0;
    for (let i = 0; i < 20; i++, round.next()) {
      let view = battingView(w / h, standsOf(round.picture.script));
      while (!round.isOver) {
        const early = 0.06 - (i % 5) * 0.02;
        if (round.canSwing && round.time >= round.picture.plate - early)
          round.swing({ since: 0, loft: [0, LOFT.lift, LOFT.low][i % 3]! });
        round.advance(FRAME);
        const { hitAt, time, picture } = round;
        const ball = hitAt !== null && time > hitAt && !picture.stop && sampleBall(picture.script, time); // prettier-ignore
        if (!ball) continue;
        view = lookAfter(view, {
          ball,
          seconds: FRAME,
          since: time - hitAt!,
          lift: liftOver(words / h),
        });
        if (Math.hypot(ball[0], ball[2]) < LEAVES) continue;
        camera.fov = view.fov;
        camera.aspect = w / h;
        camera.position.set(...view.at);
        camera.lookAt(...view.to);
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        const { x, y, z } = new Vector3(...ball).project(camera);
        const isInFront = z < 1 && Math.abs(x) < 1;
        const down = ((1 - y) / 2 - (view.shift ?? 0)) * h;
        if (!isInFront || down > h) continue;
        followed++;
        const isBeside = Math.abs(x) * w > 330;
        if (!isBeside)
          expect(down, `pitch ${i}, ${(time - hitAt!).toFixed(1)} s`).toBeLessThan(h - words);
      }
    }
    expect(followed).toBeGreaterThan(1000);
  },
);
