import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { expect, it, vi } from "vitest";

import { pitchAt } from "../../timeline/recordedDoubles.testHelper";
import { type ClipLibrary, createClipLibrary } from "../recorded/library";
import { createCommentaryWriter } from "./index";

const calls = (
  event: PitchEvent,
  great: "stop" | null,
  recordings?: ClipLibrary,
  fielder: "1B" | "3B" | "P" = "1B",
  style: "television" | "radio" = recordings ? "radio" : "television",
) => {
  const writer = createCommentaryWriter(undefined, recordings);
  writer.reset(event.before);
  const third = fielder === "3B";
  // Hear a full rotation. One lucky draw could hide a bad call.
  return Array.from(
    { length: 6 },
    () =>
      writer.write({
        beat: "result",
        event,
        presented: event.after,
        available: 6,
        style,
        significance: 0.5,
        ball: { toward: third ? "left" : "right", fielder, great },
      })[0],
  );
};

it("calls the first baseman’s dive and the out he makes himself", async () => {
  const event = await pitchAt(8, 32);
  expect(event.recorded!.steps).toMatchObject([
    { type: "fielded", by: "A2", effort: "dive", tick: 48 },
    { type: "out", out: { credit: ["A2"], at: 1, tick: 184 } },
  ]);
  for (const line of calls(event, "stop")) {
    expect(line.text).toMatch(/dives.*gets the out/);
    expect(line.text).not.toMatch(/throw/i);
  }
  for (const line of calls(await pitchAt(712, 252), null)) expect(line.text).toBe("Out at first.");
});

it("announces the winning run even when the first baseman takes the bag himself", async () => {
  const play = await pitchAt(8, 32);
  const winning: PitchEvent = {
    ...play,
    before: { ...play.before, inning: 9, score: [0, 0] },
    after: { ...play.after, inning: 9, baseRunnerIds: [null, null, null], baseLayout: [0, 0, 0] },
    moves: play.moves.map((move) => (move.from === 2 ? { ...move, to: "home" } : move)),
    runs: 1,
    endsGame: true,
  };
  for (const line of calls(winning, "stop")) {
    expect(line.text).toMatch(/winning run|walks? it off|ball game/i);
    expect(line.text).not.toMatch(/throw/i);
  }
});

it("keeps the assisted call without saying the third baseman got up to throw from his knees", async () => {
  const event = await pitchAt(8, 221);
  expect(event.recorded!.steps).toMatchObject([
    { type: "fielded", by: "A4", effort: "dive" },
    { type: "threw", by: "A4", fromKnees: true, to: 1 },
    { type: "fielded", by: "A2" },
    { type: "out", out: { credit: ["A4", "A2"] } },
  ]);
  const lines = calls(event, "stop", undefined, "3B").map((line) => line.text);
  expect(lines.some((text) => text.includes("throws him out"))).toBe(true);
  expect(lines.join(" ")).not.toContain("he's up");
});

it("identifies the first baseman in Radio even on a ball deflected by the pitcher", async () => {
  const event = await pitchAt(712, 252);
  const out = event.recorded!.steps.find((s) => s.type === "out");
  if (out?.type !== "out") throw Error("Missing force");
  expect(out.out.credit).toEqual(["A2"]);
  for (const call of calls(event, null, undefined, "1B", "radio")) {
    expect(call.text).toMatch(/first baseman.*himself at first/i);
    expect(call.text).not.toMatch(/throw/i);
  }
  const deflected = {
    ...event,
    recorded: {
      ...event.recorded!,
      steps: event.recorded!.steps.map((s) =>
        s === out ? { ...out, out: { ...out.out, credit: ["P", "A2"] } } : s,
      ),
    },
  };
  for (const call of calls(deflected, null, undefined, "P", "radio")) {
    expect(call.text).toMatch(/first baseman.*himself at first/i);
    expect(call.text).not.toMatch(/pitcher|throw/i);
  }
});

it("uses the recorded radio call and a truthful short call if the diving line is unavailable", async () => {
  const event = await pitchAt(8, 32);
  const manifest = readFileSync(repositoryPath("public/broadcast/booth/manifest.json"));
  const library = createClipLibrary("/");
  vi.stubGlobal("fetch", async () => new Response(manifest));
  try {
    await library.ready();
    const line = calls(event, "stop", library)[0];
    expect(line.text).toMatch(/dives.*gets the out/);
    expect(line.clips?.length).toBeGreaterThan(0);
    await library.lost(line.clips![0], true);
    for (const other of calls(event, "stop", library)) {
      expect(other.text).toBe("Out at first.");
      expect(other.clips?.length).toBeGreaterThan(0);
    }
    const routine = await pitchAt(712, 252);
    const short = calls(routine, null, library)[0];
    expect(short.text).toBe("Out at first.");
    await library.lost(short.clips![0], true);
    for (const other of calls(routine, null, library)) {
      expect(other.text).toMatch(/^(They get the out at first\.|Out at the bag\.)/);
      expect(other.clips?.length).toBeGreaterThan(0);
      expect(other.clips).not.toContain(short.clips![0]);
    }
  } finally {
    vi.unstubAllGlobals();
  }
});
