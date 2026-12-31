import { sampleActor, sampleBall } from "@blipit/scene3d/timeline/sampling";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { makeMatchupState } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { buildLoosening } from "./loosenUp";
import type { PlayScript } from "./playScript";

/** The start of a game, as the player hands it over. Its name deals the small differences. */
const opening = (seed: number): PlayEvent => {
  const before = { ...makeMatchupState(), gameInstanceId: `game-${seed}` };
  const { inning, atBat: battingTeam } = before;
  return { kind: "session", seq: 0, before, after: before, inning, battingTeam };
};
const loosen = (seed: number, seconds: number, fromStands: boolean): PlayScript =>
  buildLoosening(opening(seed), { seconds, fromStands });
const built = new Map<string, PlayScript>();
/** Built once for all the tests, so don't change anything in it. */
const build = (seed: number, seconds = 23, fromStands = false): PlayScript => {
  const name = `${seed} ${seconds} ${fromStands}`;
  const script = built.get(name) ?? loosen(seed, seconds, fromStands);
  built.set(name, script);
  return script;
};
/** The players on the grass: nobody on a bench or in a bullpen, and no umpires. */
const onTheGrass = ({ actors }: PlayScript) =>
  actors.filter(({ role }) => !/^(bench|pen|ump)_/.test(role));

describe("the teams loosening up, with everything in it", () => {
  it("keeps everyone apart and at a pace people can run", () => {
    const wrong: string[] = [];
    for (const [seed, seconds] of [
      [42, 23],
      [7, 11],
      [3, 12],
    ])
      for (let actors = onTheGrass(build(seed, seconds)), t = 0; t < seconds; t += 0.1) {
        const there = actors.filter(({ visible }) => t >= visible[0] && t < visible[1]);
        const spots = there.map((track) => sampleActor(track, t).root);
        spots.forEach((a, i) => {
          if (a.speed > 8) wrong.push(`${there[i].role} runs ${a.speed.toFixed(1)} m/s`);
          spots.slice(i + 1).forEach((b, k) => {
            const metres = Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]);
            if (metres < 0.6)
              wrong.push(`${seed}: ${there[i].role} ${there[i + 1 + k].role} ${t.toFixed(1)}`);
          });
        });
      }
    expect(wrong).toEqual([]);
  });

  it("never lets a ball jump or stay behind", () => {
    const script = build(42);
    for (const segments of script.spareBalls) {
      const ball = { ...script, ball: segments };
      let last = sampleBall(ball, 0);
      for (let t = 0.02; t < script.duration; t += 0.02) {
        const now = sampleBall(ball, t);
        if (now && last)
          expect(Math.hypot(...now.map((v, i) => v - last![i])), t.toFixed(2)).toBeLessThan(0.8);
        last = now;
      }
      expect(segments[segments.length - 1].kind).toBe("held");
    }
  });

  it("gives everybody the hand and the glove they play with", () => {
    for (const seed of [42, 7, 3, 11, 12]) {
      const event = opening(seed);
      const next = buildPlayScript({ ...event }, { pacing: "realistic", stage: null });
      for (const actor of onTheGrass(build(seed)).filter(({ team }) => team === 1)) {
        const fielder = next.actors.find(({ role, team }) => role === actor.role && team === 1);
        if (!fielder) continue;
        expect(actor.throws, `${seed} ${actor.role}`).toBe(fielder.throws);
        expect(actor.equipment.glove, `${seed} ${actor.role}`).toBe(fielder.equipment.glove);
      }
    }
  });
});
