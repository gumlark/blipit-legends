import { handInRapier, headAt, isMask } from "@blipit/scene3d/timeline/headgear";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import RAPIER from "@dimforge/rapier3d-compat";
import type { GameEngine } from "@feat/gameplay/context/engine";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { currentMovement, loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { beforeAll, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";
import { hitTheFoulPole } from "@test/helpers/foulPole";
import { takeTurn } from "@test/helpers/takeTurn";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";

/*
 * What a play looks like is tested on saved plays. A saved play can't tell when the engine stops
 * recording what the picture needs, so here is one of each kind from a game played now.
 */

/** Games to look through at most. The first ones usually have it. */
const GAMES = 6;

let engine: GameEngine;
beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
  engine = await loadGameEngine();
});

/** The first play that has it, in the games from `seed` on. Only plays that may have it are filmed. */
const findLive = async <T>(
  seed: number,
  mayHave: (event: PlayEvent) => boolean,
  look: (script: PlayScript) => T | undefined,
): Promise<{ script: PlayScript; found: T }> => {
  for (let game = seed; game < seed + GAMES; game++) {
    const { pitch, view, events } = startEngineGame(game, {}, engine);
    for (let last = 0; !view().gameOver; last = events().at(-1)?.seq ?? last) {
      pitch();
      for (const event of events().filter((one) => one.seq > last && mayHave(one))) {
        const script = buildPlayScript(event, {
          stage: null,
          pacing: "realistic",
          movement: currentMovement(),
        });
        const found = look(script);
        if (found !== undefined) return { script, found };
      }
    }
    await takeTurn();
  }
  throw new Error(`None in ${GAMES} games from seed ${seed}`);
};

const isInPlay = (event: PlayEvent): boolean =>
  event.kind === "pitch" && event.outcome === "in_play";
const throwsOff = ({ headgear }: ActorTrack): boolean => headgear?.thrown !== undefined;

it("a catcher who goes after a ball throws off his mask", async () => {
  const { script, found: catcher } = await findLive(13, isInPlay, ({ actors }) =>
    actors.find((track) => track.role === "C" && throwsOff(track)),
  );
  const { taken, thrown } = catcher.headgear!;
  expect(isMask(headAt(catcher, taken! - 0.01))).toBe(true);
  expect(isMask(headAt(catcher, taken!))).toBe(false);
  expect(thrown!.t).toBeGreaterThan(script.thrownAt!);
  expect(thrown!.t).toBeLessThan(script.duration);
}, 120_000);

it("a fielder loses his cap on the run", async () => {
  const { script, found: fielder } = await findLive(4, isInPlay, ({ actors }) =>
    actors.find((track) => track.equipment.head === "cap" && throwsOff(track)),
  );
  const { t } = fielder.headgear!.thrown!;
  expect(t).toBeGreaterThan(script.thrownAt!);
  expect(headAt(fielder, t - 0.3)).toBe("cap");
  expect(headAt(fielder, t)).toBe("none");
}, 120_000);

it("a ball off the foul pole is a home run", async () => {
  const undo = hitTheFoulPole(await loadGamePhysics(), 42.76);
  try {
    const { script, found: pole } = await findLive(
      37,
      (event) => event.kind === "pitch" && event.result === "homerun",
      ({ onPole }) => onPole ?? undefined,
    );
    expect(pole.part).toBe("steel");
    expect(pole.t).toBeGreaterThan(script.thrownAt!);
    expect(script.revealAt).toBeGreaterThan(pole.t);
  } finally {
    undo();
  }
}, 120_000);
