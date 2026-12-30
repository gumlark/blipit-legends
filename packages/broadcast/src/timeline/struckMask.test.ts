import type { BallPath } from "@blipit/engine";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { ActorSegment, SoundId } from "@blipit/scene3d/timeline/types";
import type { PitchEvent, PlayEvent, RecordedPitch } from "@feat/gameplay/context/playEvents";
import { expect, it } from "vitest";

import { playUntil } from "@test/helpers/broadcast";

import { buildPlayScript } from "./buildScript";
import { TICKS } from "./recordedBall";

const wanted = (e: PlayEvent): e is PitchEvent => e.kind === "pitch" && e.outcome === "foul";
const play = playUntil(2, { wanted, count: 1 }).flat().find(wanted)!;

/** Seconds from the bat to the mask. */
const LATER = 0.05;
/** A foul straight back that strikes what `id` says, and comes down in front of the plate. */
const film = (id?: string) => {
  const spot = { x: 0, y: 0 };
  const path: BallPath = {
    startTick: 0,
    points: [
      [0, 0, 0.9, -0.5],
      [LATER * TICKS, 0, 0.95, 1.4],
      [30, 1, 0, -2],
      [60, 2, 0, -4],
    ],
    lands: 30,
    leaves: null,
    ...(id && { strikes: [{ tick: LATER * TICKS, id, kind: "mask" }] }),
  };
  const recorded: RecordedPitch = {
    flight: { kind: "fastball", speed: 40, arrives: 0.42, spot, seen: spot },
    call: "foul",
    swing: { swing: true, at: 0.42, aim: spot },
    launch: { speed: 38, angle: 1, spray: 178, after: 0 },
    path,
    track: null,
    steps: [],
  };
  const script = buildPlayScript({ ...play, recorded }, { stage: null, pacing: "realistic" });
  const heard = (wanted: SoundId) =>
    script.cues.filter((cue) => cue.kind === "sound" && cue.sound === wanted).map(({ t }) => t);
  /** When a movement has somebody feel it. */
  const feels = ({ t0, offset, motion }: ActorSegment) =>
    t0 - offset + getMotionInfo(motion).markers.contact!;
  const segment = (role: "C" | "ump_plate", motion: string) =>
    script.actors.find((a) => a.role === role)!.segments.find((s) => s.motion === motion);
  return { script, segment, feels, heard, struck: heard("bat_foul")[0] + LATER };
};

it("throws the catcher's head back the moment the ball strikes, and has him crouch again", () => {
  const { script, segment, feels, heard, struck } = film("catcher:mask");
  const felt = segment("C", "catcher_masked")!;
  expect(feels(felt)).toBeCloseTo(struck, 3);
  expect(segment("ump_plate", "umpire_masked")).toBeUndefined();
  expect(heard("mask")).toEqual([expect.closeTo(struck, 3)]);
  const { segments } = script.actors.find(({ role }) => role === "C")!;
  expect(segments[segments.indexOf(felt) + 1].motion).toBe("catcher_crouch");
});

it("lets the umpire clear his head before he calls the foul", () => {
  const { segment, feels, struck } = film("umpire:mask");
  const [felt, call] = [
    segment("ump_plate", "umpire_masked")!,
    segment("ump_plate", "umpire_foul")!,
  ];
  expect(feels(felt)).toBeCloseTo(struck, 3);
  expect(call.t0).toBeGreaterThan(struck + 0.9);
  expect(segment("C", "catcher_masked")).toBeUndefined();
});

it("leaves everybody alone when the ball strikes nobody", () => {
  for (const id of [undefined, "ground"]) {
    const { segment, heard } = film(id);
    expect(segment("C", "catcher_masked")).toBeUndefined();
    expect(segment("ump_plate", "umpire_masked")).toBeUndefined();
    expect(heard("mask")).toEqual([]);
  }
});
