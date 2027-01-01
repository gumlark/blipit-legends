import { gripPitch } from "@blipit/engine/testing";
import { getMotionInfo } from "@blipit/scene3d/motion";
import { FORCED } from "@blipit/scene3d/motion/forcedThrows";
import { distance } from "@blipit/scene3d/motion/testProbe";
import { handPoint } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { currentMovement } from "@feat/gameplay/engineAdapter/physics";
import { expect, it } from "vitest";

import { recordedPlay } from "@test/helpers/recordedGame";

import { buildPlayScript } from "./buildScript";
import { formOf, neverWindsUp } from "./pitchingForm";

/** Three kinds of pitch from each of the two starters. */
const SAVED = "pitching-styles";
const PITCHERS = Array.from({ length: 400 }, (_, i) => `pitcher-${i}`);

/** How he throws the same pitch in a game that was saved before pitchers threw by forces. */
const formBefore = (event: PitchEvent, { throws, playerId }: ActorTrack) => {
  const recorded = event.recorded!;
  const flight = gripPitch(recorded.flight, { pitcherId: playerId!, throws, movement: 0 });
  const saved = { ...event, recorded: { ...recorded, flight } };
  const { actors } = buildPlayScript(saved, { stage: null, pacing: "realistic" });
  const { segments } = actors.find(({ role }) => role === "P")!;
  return segments.find(({ motion }) => /^pitch_(?:windup|stretch)$/.test(motion))!.params.form;
};

it("has every pitcher throw all his pitches alike, from where the engine lets go of the ball", async () => {
  const kinds = new Set<string>();
  const forms = new Map<string, Set<string>>();
  const gaps: number[] = [];
  for (const event of await recordedPlay(SAVED)) {
    const release = event.kind === "pitch" ? event.recorded?.flight.release : undefined;
    if (event.kind !== "pitch" || !release) continue;
    const script = buildPlayScript(event, {
      stage: null,
      pacing: "realistic",
      movement: currentMovement,
    });
    const pitcher = script.actors.find(({ role }) => role === "P")!;
    const pitch = pitcher.segments.findLast(({ motion }) =>
      /^pitch_(?:windup|stretch)$/.test(motion),
    )!;
    const { form } = pitch.params;
    // His arm comes from where the throw was worked out, and the rest of the delivery is his own.
    const { slot } = FORCED[event.recorded!.flight.forced!].motion.form;
    expect(form).toEqual({ ...formOf(pitcher.playerId!), slot });
    if (!forms.has(pitcher.playerId!))
      expect(formBefore(event, pitcher)).toEqual(formOf(pitcher.playerId!));
    const seen = forms.get(pitcher.playerId!) ?? new Set();
    forms.set(pitcher.playerId!, seen.add(JSON.stringify(form)));
    kinds.add(event.recorded!.flight.kind);
    const t = pitch.t0 - pitch.offset + getMotionInfo(pitch.motion).markers.release!;
    // Without the last reach for the exact spot.
    const hand = handPoint({ ...pitcher, reaches: [] }, t, "throwing");
    gaps.push(Math.abs(hand[1] - release[1]));
  }
  expect(kinds.size).toBeGreaterThan(2);
  expect(forms.size).toBeGreaterThan(1);
  expect([...forms.values()].every((seen) => seen.size === 1)).toBe(true);
  expect(Math.max(...gaps)).toBeLessThan(0.3);
});

it("keeps the ball in the glove until the hands part, also when they come from over the head", async () => {
  const [event] = await recordedPlay(SAVED);
  const id = buildPlayScript(event!, { stage: null, pacing: "realistic" }).actors.find(
    ({ role }) => role === "P",
  )!.playerId!;
  const overhead = PITCHERS.filter((other) => formOf(other).hands > 0.2 && !neverWindsUp(other));
  const early: string[] = [];
  for (const other of overhead.slice(0, 25)) {
    const thrown = JSON.parse(JSON.stringify(event).replaceAll(id, other)) as PlayEvent;
    const { actors, ball } = buildPlayScript(thrown, { stage: null, pacing: "realistic" });
    const pitcher = actors.find(({ role }) => role === "P")!;
    const pitch = pitcher.segments.find(({ motion }) => motion === "pitch_windup")!;
    expect(pitch.params.form).toEqual(formOf(other));
    const release = pitch.t0 - pitch.offset + getMotionInfo("pitch_windup").markers.release!;
    const out = ball.find(
      (part) => part.kind === "held" && part.hand === "throwing" && part.t1 > release - 0.1,
    )!;
    const apart = (t: number): number =>
      distance(handPoint(pitcher, t, "glove"), handPoint(pitcher, t, "throwing"));
    // The change takes 0.07 s; soon after it the hands are clearly on their own ways.
    if (apart(out.t0 + 0.2) < 0.1) early.push(other);
  }
  expect(overhead.length).toBeGreaterThan(24);
  expect(early).toEqual([]);
});
