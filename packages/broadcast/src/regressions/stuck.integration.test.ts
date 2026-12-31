import type { Character, CharacterLibrary, TeamLook } from "@blipit/scene3d/renderer/types";
import { Group, PerspectiveCamera } from "three";
import { expect, it } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { takeTurn } from "@test/helpers/takeTurn";

import { ActorPool } from "../renderer/scene/ActorPool";
import { buildPlayScript } from "../timeline/buildScript";
import { type Stage, stageAfter } from "../timeline/stage";
import { label } from "./games.testHelper";

const look: TeamLook = {
  primary: "#123456",
  secondary: "#ffffff",
  home: true,
  abbreviation: "HOM",
};

const library: CharacterLibrary = {
  create: (): Character => ({
    object: new Group(),
    scale: 1,
    setDistance: () => {},
    applyPose: () => {},
    setBat: () => {},
    dispose: () => {},
  }),
  welcome: async () => {},
  dispose: () => {},
};

/** Reported: the game stops for good between innings. The clock waits for a cast to be built. */
it.each([11, 42, 777])(
  "builds the cast of every play of a complete game, seed %s",
  async (seed) => {
    const pool = new ActorPool(new Group(), library, [look, look]);
    const camera = new PerspectiveCamera(30, 1.78, 0.3, 900);
    const stuck: string[] = [];
    let stage = 0;
    // Keep the cast and the previous stage, without retaining three whole films.
    let prior: Stage | null = null;
    for (const event of playGame(seed).events) {
      const script = buildPlayScript(event, { stage: prior, pacing: "realistic" });
      prior = stageAfter(script);
      await takeTurn();
      let frames = 0;
      while (pool.prepare(script) && frames <= script.actors.length) {
        pool.update(script, 0, camera);
        frames++;
      }
      if (frames > script.actors.length) stuck.push(label(script, "cast", 0));
      // Two moments of each play, another two every time; each poses everybody from scratch.
      const at = (stage++ % 5) / 10;
      for (const k of [at, at + 0.5]) pool.update(script, k * script.duration, camera);
    }
    expect(stuck).toEqual([]);
  },
  300_000,
);
