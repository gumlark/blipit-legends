import { sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedPlay } from "@test/helpers/recordedGame";

import { distance, isShown, label } from "../regressions/games.testHelper";
import { buildPlayScript } from "./buildScript";
import { samplePair } from "./samples.testHelper";
import type { Stage } from "./stage";
import { stageAfter } from "./stage";

const RUNNERS = /^(?:batter|runner_\d)$/;
/** Plays in which a runner and somebody in the field come close, with and without positions. */
const CLOSE_PLAYS = ["26-56", "37-254", "over-heads-runner", "room-at-bags", "66-36"];
const CLOSE_SAMPLES = ["doublePlay", "bunt", "triple", "fieldersChoice"] as const;
/** Anybody at all, reaching or not, may only pass this near. */
const TOUCHING = 0.45;
const PASSING = 0.35;

it("keeps runners and every fielder out of each other on saved close plays", async () => {
  const everyFielder = /^(P|C|1B|2B|3B|SS|LF|CF|RF)$/;
  const plays: [string, PlayEvent[]][] = CLOSE_SAMPLES.map((name) => [name, samplePair(name)]);
  for (const name of CLOSE_PLAYS) plays.push([name, await recordedPlay(name)]);
  const crowded: string[] = [];
  let looked = 0;
  for (const [name, events] of plays) {
    let stage: Stage | null = null;
    for (const event of events) {
      const script = buildPlayScript(event, {
        stage,
        pacing: "realistic",
        movement: currentMovement,
      });
      stage = stageAfter(script);
      const contact = script.cues.find((c) => c.kind === "sound" && c.sound.startsWith("bat_"));
      const live = event.kind === "steal" ? script.revealAt - 4 : contact?.t;
      if (live === undefined || script.revealAt <= live) continue;
      looked++;
      const runners = script.actors.filter(({ role }) => RUNNERS.test(role));
      const fielders = script.actors.filter(({ role }) => everyFielder.test(role));
      for (const runner of runners)
        for (const fielder of fielders) {
          let together = 0;
          for (let t = live; t < script.revealAt + 1; t += 0.1) {
            if (!isShown(runner, t) || !isShown(fielder, t)) continue;
            if (distance(sampleRoot(runner, t).at, sampleRoot(fielder, t).at) < TOUCHING)
              together += 0.1;
          }
          if (together > PASSING)
            crowded.push(
              `${name} ${label(script, runner.role, live)} in ${fielder.role} for ${together.toFixed(1)} s`,
            );
        }
    }
  }
  expect(looked).toBeGreaterThanOrEqual(plays.length);
  expect(crowded).toEqual([]);
});
