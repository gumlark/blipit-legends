import { groundHeight } from "@blipit/scene3d/field/ground";
import { headAt, headPoint, looseGear } from "@blipit/scene3d/timeline/headgear";
import { handPoint, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { loseCap } from "./capOff";
import type { PlayScript } from "./playScript";
import type { ScriptDraft } from "./scriptDraft";
import { type Stage, stageAfter } from "./stage";

/** The center fielder of this game loses his cap on the way to a single. */
const SEED = 2;
const loserIn = ({ actors }: PlayScript) =>
  actors.find(({ headgear, equipment }) => headgear && equipment.head === "cap");

/** It never jumps, and never sinks into the ground. */
const expectSmooth = (track: ActorTrack, t: number): void => {
  for (let time = t; time < t + 1.5; time += 0.01) {
    const [a, b] = [looseGear(track, time)!, looseGear(track, time + 0.01)!];
    expect(Math.hypot(...a.at.map((value, i) => value - b.at[i]))).toBeLessThan(0.1);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.05);
    expect(Math.abs(a.give - b.give)).toBeLessThan(0.3);
  }
};

let event: PlayEvent;
let before: Stage | null = null;
let first: PlayScript;
let lost: PlayScript;
let next: PlayScript;
beforeAll(() => {
  const game = startEngineGame(SEED);
  let stage: Stage | null = null;
  let last = 0;
  while (!next && !game.view().gameOver) {
    game.pitch();
    for (const now of game.events().filter(({ seq }) => seq > last)) {
      last = now.seq;
      const script = buildPlayScript(now, { stage, pacing: "realistic" });
      if (now.kind === "pitch") first ??= script;
      if (lost) next ??= script;
      else if (loserIn(script)) [event, before, lost] = [now, stage, script];
      stage = stageAfter(script);
    }
  }
}, 110_000);

describe("a fielder who loses his cap", () => {
  it("plays on without it, and its crown falls in", () => {
    const track = loserIn(lost)!;
    const { t, to } = track.headgear!.thrown!;
    expect(t).toBeGreaterThan(lost.thrownAt!);
    expect(headAt(track, t - 0.01)).toBe("cap");
    expect(headAt(track, t)).toBe("none");
    expect(sampleRoot(track, t).speed).toBeGreaterThan(5);
    expectSmooth(track, t);
    expect(looseGear(track, t)!.give).toBe(0);
    const { at, give } = looseGear(track, lost.duration)!;
    expect(give).toBeGreaterThan(0.5);
    expect([at[0], at[2]]).toEqual([...to]);
  });

  it("goes back for it and has it on before the next pitch", () => {
    const track = loserIn(next)!;
    const { lies, taken, on } = track.headgear!;
    expect(lies).toEqual(loserIn(lost)!.headgear!.thrown!.to);
    const [x, , z] = handPoint(track, taken!, "throwing");
    expect(Math.hypot(x - lies![0], z - lies![1])).toBeLessThan(0.2);
    expect(headAt(track, on! - 0.01)).toBe("none");
    expect(headAt(track, on!)).toBe("cap");
    expect(looseGear(track, on! - 0.001)!.give).toBeLessThan(0.05);
    expect(on!).toBeLessThan(next.thrownAt! - 2);
  });

  it("loses it at the same moment whenever the play is shown", () => {
    const again = buildPlayScript(event, { stage: before, pacing: "realistic" });
    expect(loserIn(again)!.headgear).toEqual(loserIn(lost)!.headgear);
  });
});

describe("a pitcher who throws his cap off", () => {
  /** The same pitch by so many others, until one of them loses it. */
  const throwIt = (more: Partial<PitchEvent> = {}, worn = {}): ActorTrack[] => {
    const pitcher = first.actors.find(({ role }) => role === "P")!;
    return Array.from({ length: 4000 }, (_, i) => {
      const track = { ...pitcher, ...worn, playerId: `pitcher-${i % 400}` } as ActorTrack;
      const draft = { thrownAt: first.thrownAt, actors: new Map([["P", { track }]]) };
      loseCap(draft as unknown as ScriptDraft, { seq: i, ...more } as PitchEvent);
      return track;
    }).filter(({ headgear }) => headgear?.thrown);
  };

  it("does so now and then, and it lands in front of the rubber", () => {
    const tracks = throwIt();
    // One in 25 wears a loose one, and loses it on one pitch in 15.
    expect(tracks.length).toBeGreaterThan(2);
    expect(tracks.length).toBeLessThan(30);
    for (const track of tracks) {
      const { t, to } = track.headgear!.thrown!;
      expectSmooth(track, t);
      const [x, , z] = headPoint(track, t);
      expect(Math.hypot(to[0] - x, to[1] - z)).toBeLessThan(0.9);
      expect(to[1]).toBeGreaterThan(sampleRoot(track, t).at[1] + 1);
    }
  });

  it("keeps it on when he has only just put it on again, and when the inning is over", () => {
    expect(throwIt({}, { headgear: { lies: [0, 0], taken: 1, on: 3 } })).toEqual([]);
    expect(throwIt({ endsHalf: true })).toEqual([]);
  });
});
