import type { ActorSegment } from "@blipit/scene3d/timeline/types";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import type { SampleName } from "./samples.testHelper";
import { samplePlay } from "./samples.testHelper";

const HANDS = ["L", "R"] as const;
/** A play of this kind with whoever bats, or comes up to, from that side. */
const from = (name: SampleName, hand: "L" | "R"): PlayScript => {
  const event: PlayEvent = samplePlay(name);
  const batter =
    event.kind === "pinch_hitter" ? event.inId : (event as { batterId: string }).batterId;
  const hands: [object, object] = [{}, {}];
  hands[event.battingTeam] = { [batter]: hand };
  event.before.handednessByTeam = hands as PlayEvent["before"]["handednessByTeam"];
  return buildPlayScript(event, { stage: null, pacing: "realistic" });
};
const hitterOf = (script: PlayScript): ActorSegment[] =>
  script.actors.find(({ role }) => role === "batter" || role === "relief")!.segments;
const after = (segments: ActorSegment[], motion: string): ActorSegment | undefined =>
  segments[segments.findIndex((s) => s.motion === motion) + 1];

describe("a swing that puts nothing in play", () => {
  it.each(["swingingStrike", "foul"] as const)(
    "comes back round before anything else, %s",
    (name) => {
      for (const hand of HANDS) {
        const recover = after(hitterOf(from(name, hand)), "bat_swing");
        expect(recover?.motion).toBe("bat_recover");
        expect(recover!.t1 - recover!.t0).toBeGreaterThan(0.8);
      }
    },
  );
});

it("a hitter who strikes out finishes the swing, or steps out, before the head goes down", () => {
  const before = (["strikeoutSwinging", "strikeoutLooking"] as const).flatMap((name) =>
    HANDS.map((hand) => {
      const segments = hitterOf(from(name, hand));
      const slump = segments.find((s) => s.motion === "dejected")!;
      const done = segments[segments.indexOf(slump) - 1];
      expect(slump.t0).toBeGreaterThan(
        segments.find((s) => /bat_swing|bat_take/.test(s.motion))!.t1,
      );
      return segments.some((s) => s.motion === "bat_swing" && s.t0 < slump.t0)
        ? `swung, ${segments.some((s) => s.motion === "bat_recover")}`
        : `looked, ${done.motion}`;
    }),
  );
  expect(new Set(before)).toEqual(new Set(["swung, true", "looked, bat_step_out"]));
});

it.each(HANDS)("a pinch hitter takes a practice swing, batting %s", (hand) => {
  const script = from("pinchHitter", hand);
  const { inId } = script.event as { inId: string };
  const hitter = script.actors.find((actor) => actor.playerId === inId)!;
  const swing = hitter.segments.find(({ motion }) => motion === "bat_loosen");
  expect(swing).toBeDefined();
  expect(swing!.t1).toBeLessThanOrEqual(script.duration);
});

it.each(HANDS)("a bunter leaves the box in stride, bat in hand, batting %s", (hand) => {
  const { segments, equipment } = from("bunt", hand).actors.find(({ role }) => role === "batter")!;
  const run = segments.find((s) => s.motion === "bat_bunt_run")!;
  expect(after(segments, "bat_bunt")).toBe(run);
  // Letting go of the bat cuts the clip in two.
  const last = segments.filter((s) => s.motion === "bat_bunt_run").pop()!;
  expect(segments[segments.indexOf(last) + 1].motion).toMatch(/^(run|jog)$/);
  expect(equipment.batUntil).toBeGreaterThan(run.t0);
  expect(equipment.batUntil).toBeLessThanOrEqual(last.t1);
});
