import { groundHeight } from "@blipit/scene3d/field/ground";
import {
  fallenAt,
  gripOn,
  handInRapier,
  headAt,
  headPoint,
  looseGear,
} from "@blipit/scene3d/timeline/headgear";
import { handPoint, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import RAPIER from "@dimforge/rapier3d-compat";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { buildPlayScript } from "./buildScript";
import { loseCap } from "./capOff";
import type { PlayScript } from "./playScript";
import type { ScriptDraft } from "./scriptDraft";
import { type Stage, stageAfter } from "./stage";

/** The fielder of this game loses his cap on the way to a single. */
const SEED = 18;
const loserIn = ({ actors }: PlayScript) =>
  actors.find(
    ({ headgear, equipment }) =>
      equipment.head === "cap" && Boolean(headgear?.thrown ?? headgear?.lies),
  );

/** Where it comes to rest. */
const rest = (track: ActorTrack) => fallenAt(track, Infinity);
/** It never jumps, isn't flung up, and never sinks into the ground. */
const expectSmooth = (track: ActorTrack, t: number): void => {
  const [, from] = looseGear(track, t)!.at;
  for (let time = t - 0.2; time < t + 6; time += 0.01) {
    const [a, b] = [looseGear(track, time)!, looseGear(track, time + 0.01)!];
    // He runs at 9 m/s, and his head swings.
    expect(Math.hypot(...a.at.map((value, i) => value - b.at[i]))).toBeLessThan(0.15);
    if (time > t) expect(a.at[1] - from).toBeLessThan(0.14);
    expect(a.at[1] - groundHeight(a.at[0], a.at[2])).toBeGreaterThan(0.005);
  }
};

let event: PlayEvent;
let before: Stage | null = null;
let first: PlayScript;
let lost: PlayScript;
let next: PlayScript;
beforeAll(async () => {
  await RAPIER.init();
  handInRapier(RAPIER);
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
    const { t } = track.headgear!.thrown!;
    expect(t).toBeGreaterThan(lost.thrownAt!);
    // It tips back on his head first.
    expect(headAt(track, t - 0.3)).toBe("cap");
    expect(headAt(track, t)).toBe("none");
    expect(sampleRoot(track, t).speed).toBeGreaterThan(5);
    expectSmooth(track, t);
    expect(looseGear(track, t)!.crown!.every((give) => Math.abs(give) < 1e-3)).toBe(true);
    const { at, crown } = rest(track);
    expect(Math.max(...crown!.map(Math.abs))).toBeGreaterThan(0.01);
    // Behind him, on the way he ran.
    const { at: then, yaw } = sampleRoot(track, t);
    const { at: later } = sampleRoot(track, t + 1);
    const along = (x: number, z: number) =>
      (x - then[0]) * Math.sin(yaw) + (z - then[1]) * Math.cos(yaw);
    expect(along(at[0], at[2])).toBeGreaterThan(0);
    expect(along(at[0], at[2])).toBeLessThan(along(...later));
  });

  it("goes back for it and has it on before the next pitch", () => {
    const track = loserIn(next)!;
    const { lies, taken, on } = track.headgear!;
    expect(lies!.at).toEqual(rest(loserIn(lost)!).at);
    // His fingers are at the bill, and the cap goes from there without a jump.
    const hold = gripOn(track, lies!);
    const hand = handPoint(track, taken!, "throwing");
    expect(Math.hypot(...hand.map((value, i) => value - hold[i]))).toBeLessThan(0.08);
    for (let time = taken! - 0.1; time < on! - 0.02; time += 0.01) {
      const [a, b] = [looseGear(track, time)!, looseGear(track, time + 0.01)!];
      expect(Math.hypot(...a.at.map((value, i) => value - b.at[i]))).toBeLessThan(0.09);
    }
    // It comes to sit where a cap sits.
    const last = looseGear(track, on! - 0.001)!.at;
    expect(Math.hypot(...headPoint(track, on!).map((value, i) => value - last[i]))).toBeLessThan(
      0.02,
    );
    expect(headAt(track, on! - 0.01)).toBe("none");
    expect(headAt(track, on!)).toBe("cap");
    expect(on!).toBeLessThan(next.thrownAt! - 2);
  });

  it("loses it at the same moment whenever the play is shown", () => {
    const again = buildPlayScript(event, { stage: before, pacing: "realistic" });
    expect(loserIn(again)!.headgear).toEqual(loserIn(lost)!.headgear);
  });
});

describe("a pitcher who throws his cap off", () => {
  /** The same pitch by so many others, until one of them loses it. */
  const throwIt = (
    more: Partial<PitchEvent> = {},
    worn = {},
    { thrownAt } = first,
  ): ActorTrack[] => {
    const pitcher = first.actors.find(({ role }) => role === "P")!;
    return Array.from({ length: 4000 }, (_, i) => {
      const track = { ...pitcher, ...worn, playerId: `pitcher-${i % 400}` } as ActorTrack;
      const draft = { thrownAt, actors: new Map([["P", { track }]]) };
      loseCap(draft as unknown as ScriptDraft, { seq: i, ...more } as PitchEvent);
      return track;
    }).filter(({ headgear }) => headgear?.thrown);
  };

  it("does so now and then, and it falls near him, in front of the rubber", () => {
    const tracks = throwIt();
    // One in 25 wears a loose one, and loses it on one pitch in 15.
    expect(tracks.length).toBeGreaterThan(2);
    expect(tracks.length).toBeLessThan(30);
    for (const track of tracks) {
      const { t } = track.headgear!.thrown!;
      expectSmooth(track, t);
      const [x, , z] = headPoint(track, t);
      const { at: to } = rest(track);
      expect(Math.hypot(to[0] - x, to[2] - z)).toBeLessThan(3);
      expect(to[2]).toBeGreaterThan(sampleRoot(track, t).at[1]);
    }
  });

  it("keeps it on when he has only just put it on again, and when the inning is over", () => {
    expect(
      throwIt({}, { headgear: { lies: { at: [0, 0, 0], turn: [0, 0, 0, 1] }, taken: 1, on: 3 } }),
    ).toEqual([]);
    expect(throwIt({ endsHalf: true })).toEqual([]);
  });

  it("keeps it on when he throws so soon that a slow phone couldn't work out the fall", () => {
    expect(throwIt({}, {}, { ...first, thrownAt: 6 })).toEqual([]);
  });

  it("keeps it on as long as there is no physics to let it fall", () => {
    handInRapier(null);
    expect(throwIt()).toEqual([]);
    handInRapier(RAPIER);
  });
});
