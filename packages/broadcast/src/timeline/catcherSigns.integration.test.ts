import { getMotionInfo } from "@blipit/scene3d/motion";
import { sampleActor, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { repositoryPath } from "@blipit/testing/paths";
import type { PitchType } from "@feat/gameplay/constants/pitchTypes";
import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";

import { buildPlayScript } from "./buildScript";
import { FINGERS } from "./catcherSigns";
import type { PlayScript } from "./playScript";
import { recordedPitchOf } from "./recordedPitch";
import { samplePair } from "./samples.testHelper";
import { stageAfter } from "./stage";

/** Gumlark, 2026-12-22: "Also the catcher is giving no hand signals" */

/** Each pitch is shown after the play before it, which leaves time for the signs. */
const after = ([before, play]: PlayEvent[]): PlayScript => {
  const first = buildPlayScript(before, { stage: null, pacing: "realistic" });
  return buildPlayScript(play, { stage: stageAfter(first), pacing: "realistic" });
};

let second: PlayScript;
let shaken: PlayScript;
let plain: PlayScript;
beforeAll(() => {
  const path = `${repositoryPath("src/test/plays")}/catcher-signs.json`;
  const saved = JSON.parse(readFileSync(path, "utf8")) as PlayEvent[];
  [second, shaken, plain] = [saved.slice(0, 2), saved.slice(2), samplePair("opening")].map(after);
});

const pitchOf = ({ event }: PlayScript): PitchType =>
  recordedPitchOf(event)?.flight.kind ??
  (event.kind === "pitch" ? event.pitchType : null) ??
  "fastball";

/** The catcher's signs before this pitch, and the pitcher's answer to them. */
const talkOf = ({ actors }: PlayScript) => {
  const [catcher, pitcher] = ["C", "P"].map((who) => actors.find(({ role }) => role === who)!);
  const given = catcher.segments.find(({ motion }) => motion === "catcher_signs")!;
  const answer = pitcher.segments.find(({ motion }) => /^pitch_sign_/.test(motion))!;
  return { catcher, given, answer, signs: given.params.signs! };
};

/** When the pitcher nods. */
const nodOf = (script: PlayScript): number => {
  const { answer } = talkOf(script);
  return answer.t0 + getMotionInfo(answer.motion, answer.params).markers.call!;
};

it("gives the sign for the pitch that comes, in time for the pitcher's nod", () => {
  for (const script of [second, shaken, plain]) {
    const { given, answer, signs } = talkOf(script);
    const where = `#${script.event.seq}`;
    expect(given.t0 + signs[0].at, `${where} looks in`).toBeGreaterThan(answer.t0 + 0.4);
    const last = signs[signs.length - 1];
    const over = given.t0 + last.at + last.shown;
    expect(over, where).toBeLessThan(nodOf(script));
    expect(over, where).toBeGreaterThan(nodOf(script) - 0.2);
  }
  const fingers = (script: PlayScript) => talkOf(script).signs.map((sign) => sign.fingers);
  // With somebody on second the real one hides in a row.
  expect(second.event.before.baseLayout[1]).toBeTruthy();
  expect(fingers(second)).toContain(FINGERS[pitchOf(second)]);
  expect(fingers(second).length).toBeGreaterThan(2);
  // Shaken off: something else first, and then what he throws.
  expect(talkOf(shaken).answer.motion).toBe("pitch_sign_shake");
  expect(fingers(shaken).length).toBeGreaterThan(1);
  expect(fingers(shaken).at(-1)).toBe(FINGERS[pitchOf(shaken)]);
  for (const other of fingers(shaken).slice(0, -1))
    expect(other).not.toBe(FINGERS[pitchOf(shaken)]);
  expect(fingers(plain)).toEqual([FINGERS[pitchOf(plain)]]);
});

it("holds out as many fingers as the sign has, from the crouch", () => {
  for (const script of [second, shaken, plain]) {
    const { catcher, given, signs } = talkOf(script);
    for (const { at, fingers } of signs) {
      const t = given.t0 + at + 0.08;
      const { pose } = sampleActor(catcher, t)!;
      const hand = pose.fingers?.[catcher.throws === "R" ? 1 : 0] ?? [];
      const where = `#${script.event.seq} at ${t.toFixed(1)}`;
      expect(hand.filter((straight) => straight > 0.8).length, where).toBe(fingers);
      expect(pose.pelvis[1], where).toBeLessThan(0.65);
      expect(sampleRoot(catcher, t).speed, where).toBeLessThan(0.05);
    }
  }
});

it("is down in the crouch whenever the pitcher takes a sign", () => {
  for (const script of [second, shaken, plain]) {
    const { pose } = sampleActor(talkOf(script).catcher, nodOf(script))!;
    expect(pose.pelvis[1], `#${script.event.seq}`).toBeLessThan(0.65);
  }
});
