import { sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { beforeAll, describe, expect, it } from "vitest";

import { recordedGame } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { wayOf } from "./followTrack";
import type { PlayScript } from "./playScript";

/** Metres a second that nobody runs, not even to get to where the game had him. */
const TOO_FAST = 12;

/** The third baseman gets in the way of a runner who comes round third, and both go down. */
describe("a runner and a fielder who run into each other", () => {
  let script: PlayScript;
  let fallen: ActorTrack[];
  beforeAll(async () => {
    const [event] = await recordedGame(233, 83);
    script = buildPlayScript(event, { stage: null, pacing: "realistic" });
    fallen = script.actors.filter(({ knockedDown }) => knockedDown);
  });

  it("both go down at the same moment, right next to each other", () => {
    expect(fallen.map(({ role }) => role).sort()).toEqual(["3B", "runner_2"]);
    const [a, b] = fallen.map(({ knockedDown }) => knockedDown![0]);
    expect(a.t).toBe(b.t);
    const [p, q] = fallen.map((track) => sampleRoot(track, a.t).at);
    const apart = Math.hypot(p[0] - q[0], p[1] - q[1]);
    expect(apart).toBeGreaterThan(0.2);
    expect(apart).toBeLessThan(0.7);
  });

  it("are pushed away from each other", () => {
    const [a, b] = fallen.map(({ knockedDown }) => knockedDown![0].push);
    expect(a[0] * b[0] + a[1] * b[1]).toBeLessThan(0);
  });

  it("lie where the game had them, and are up when the game says", () => {
    const { event } = script;
    const recorded = "recorded" in event ? event.recorded : undefined;
    const steps = recorded!.steps.filter((step) => step.type === "fell");
    for (const track of fallen) {
      const [{ t, until }] = track.knockedDown!;
      const fell = steps.find(({ who }) => who === track.playerId)!;
      const contactAt = t - fell.tick / 50;
      const way = wayOf(recorded!.track!, track.playerId, contactAt);
      const lies = way.filter((stop) => stop.t > t && stop.t < until);
      expect(lies.length).toBeGreaterThan(0);
      for (const { t: when, at } of lies) {
        const drawn = sampleRoot(track, when).at;
        expect(Math.hypot(drawn[0] - at[0], drawn[1] - at[1])).toBeLessThan(0.15);
      }
      expect(sampleActor(track, t + 0.8).pose.pelvis[1]).toBeLessThan(0.4);
      expect(sampleActor(track, until + 0.4).pose.pelvis[1]).toBeGreaterThan(0.75);
    }
  });

  it("don't get there faster than anybody runs", () => {
    for (const track of fallen)
      for (let t = 0; t < script.revealAt; t += 0.1) {
        const [a, b] = [sampleRoot(track, t).at, sampleRoot(track, t + 0.1).at];
        expect(Math.hypot(a[0] - b[0], a[1] - b[1]) / 0.1).toBeLessThan(TOO_FAST);
      }
  });
});
