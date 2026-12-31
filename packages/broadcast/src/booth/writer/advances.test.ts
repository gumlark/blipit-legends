import type { GreatPlay } from "@blipit/scene3d/timeline/types";
import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

import type { HandPitch } from "../../testing/handPlays.testHelper";
import { handPitch, move, withRunners } from "../../testing/handPlays.testHelper";
import type { ClipLibrary } from "../recorded/library";
import { createClipLibrary } from "../recorded/library";
import { makeNamedMatchup } from "../testing/transcript";
import { hasAdvance, outOnFly } from "./advances";
import { createCommentaryWriter } from "./index";
import { RUNNER_ARRIVES, RUNNER_GOES } from "./phrases/advances";
import { GREAT_PLAY } from "./phrases/greatPlays";

const initial = makeNamedMatchup(4);
const onFirst = withRunners(initial, [true, false, false]);
const onSecond = withRunners(initial, [false, true, false]);
const onBoth = withRunners(initial, [true, true, false]);
const onThird = withRunners(initial, [false, false, true]);

/** An out on which these runners move up a base. */
const movesUp = (
  before: typeof initial,
  result: HandPitch["result"],
  from: readonly (0 | 1)[],
): PitchEvent =>
  handPitch({
    before,
    result,
    moves: [
      ...from.map((base) => move(before, base, base === 0 ? 1 : 2)),
      move(before, "batter", "out"),
    ],
  });
const TAGGED = (["fly_out", "line_out", "pop_out"] as const).map((result) =>
  movesUp(onSecond, result, [1]),
);
const fly = handPitch({ before: onSecond, result: "fly_out" });
const sacrifice = handPitch({
  before: { ...onThird, score: [2, 1] },
  result: "sacrifice_fly",
});

const call = (
  event: PitchEvent,
  beat: "result" | "aftermath" = "result",
  great: GreatPlay | null = null,
): string => {
  const writer = createCommentaryWriter();
  writer.reset(initial);
  const lines = writer.write({
    beat,
    event,
    presented: event.after,
    // As on the air, where a run gets more time.
    available: event.runs > 0 ? 7 : 5.5,
    style: "television",
    significance: 0.4,
    ball: { toward: "center", fielder: "CF", great },
  });
  return lines.map(({ text }) => text).join(" ");
};

describe("what the runners do with an out", () => {
  it("tells every time a runner tags up", () => {
    for (const event of TAGGED) expect(call(event)).toMatch(/\btags?\b.*third|over to third/);
    expect(call(movesUp(onFirst, "fly_out", [0]))).toMatch(/\btags?\b.*second/);
    expect(call(movesUp(onBoth, "fly_out", [1, 0]))).toMatch(/both runners tag|the runners tag/i);
  });

  it("tells when a ground ball moves a runner over", () => {
    for (const [event, where] of [
      [movesUp(onSecond, "ground_out", [1]), /third/],
      [movesUp(onFirst, "ground_out", [0]), /second/],
      [movesUp(onBoth, "ground_out", [1, 0]), /both runners/],
    ] as const) {
      expect(call(event)).toMatch(where);
      expect(call(event)).not.toMatch(/\btag/);
    }
  });

  it("says nothing about runners who stayed where they were", () => {
    for (const before of [initial, onFirst, onSecond, onBoth, onThird]) {
      const event = handPitch({ before, result: "fly_out" });
      expect(hasAdvance(event)).toBe(false);
      expect(call(event)).not.toMatch(/\btag|moves? (up|over)/);
    }
  });

  it("calls a runner out on a fly ball for what it was", () => {
    const caughtOff = (outAt: 1 | 2): PitchEvent => ({
      ...fly,
      result: "double_play",
      outs: 2,
      moves: [
        { playerId: fly.batterId, from: "batter", to: "out" },
        { playerId: null, from: 1, to: "out", outAt },
      ],
    });
    expect(call(caughtOff(2))).toMatch(/(out|in time)! Double play/);
    expect(call(caughtOff(1))).toMatch(/can't get back|double off/);
    expect(outOnFly(fly)).toBeNull();
    // The engine files these under the catch, and the catch may have been a great one.
    const asLiner: PitchEvent = { ...caughtOff(1), result: "line_out", contact: "line_drive" };
    expect(call(asLiner, "result", "snag")).toMatch(/can't get back|double off/);
    const noBase = {
      ...caughtOff(1),
      moves: caughtOff(1).moves.map((m) => ({ ...m, outAt: undefined })),
    };
    expect(call(noBase)).toMatch(/can't get back|double off/);
    // A run is the bigger news, and three outs are no double play.
    expect(outOnFly({ ...caughtOff(2), runs: 1 })).toBeNull();
    expect(outOnFly({ ...caughtOff(2), outs: 3 })).toBeNull();
  });

  it("calls a catch when it is made, and the runner when he gets there", () => {
    const [event] = TAGGED;
    const writer = createCommentaryWriter();
    writer.reset(initial);
    const say = (beat: "caught" | "result") =>
      writer
        .write({
          beat,
          event,
          presented: beat === "caught" ? event.before : event.after,
          available: 4.5,
          style: "television",
          significance: 0.4,
          ball: { toward: "center", fielder: "CF", great: "run" },
        })
        .map(({ text }) => text)
        .join(" ");
    const [caught, result] = [say("caught"), say("result")];
    expect(GREAT_PLAY.run).toContain(caught);
    expect(result).toMatch(/\btags?\b.*third|over to third/);
    expect(result).not.toMatch(/catch|caught/i);
  });

  /** A fly ball called as it is made, and then the runner, as in the 3D view. */
  const callInSteps = (
    event: PitchEvent,
    recordings?: ClipLibrary,
    tagging: "next" | "home" = "next",
  ) => {
    const writer = createCommentaryWriter(undefined, recordings);
    writer.reset(initial);
    return (["caught", "result"] as const).map((beat) =>
      writer.write({
        beat,
        event,
        presented: beat === "caught" ? event.before : event.after,
        available: 5,
        tagging: beat === "caught" ? tagging : undefined,
        style: "television",
        significance: 0.4,
        ball: { toward: "center", fielder: "CF", great: null },
      }),
    );
  };
  const wordsOf = (lines: { text: string }[]) => lines.map(({ text }) => text).join(" ");

  it("calls the race as it is run: the runner leaving, and then what came of it", () => {
    for (const event of TAGGED) {
      const [leaves, arrives] = callInSteps(event);
      expect(RUNNER_GOES.any).toContain(wordsOf(leaves));
      expect(leaves[0].energy).toBe("electric");
      expect(arrives[0].energy).toBe("excited");
      expect(wordsOf(arrives)).toMatch(/^(Safe at|And safe at|Made it to|Got there!|And the)/);
    }
  });

  it("calls the runner home on a sacrifice fly, and the run in once", () => {
    const [leaves, arrives] = callInSteps(sacrifice, undefined, "home");
    expect([...RUNNER_GOES.home, ...RUNNER_GOES.any]).toContain(wordsOf(leaves));
    expect(wordsOf(arrives).match(/plate|run scores|that's a run/gi)).not.toBeNull();
  });

  it("calls the throw that gets him, without the catch over again", () => {
    // The engine files it under the catch, and the rules of old under a double play.
    for (const result of ["fly_out", "double_play"] as const) {
      const [leaves, arrives] = callInSteps({
        ...fly,
        result,
        outs: 2,
        moves: [
          { playerId: fly.batterId, from: "batter", to: "out" },
          { playerId: null, from: 1, to: "out", outAt: 2 },
        ],
      });
      expect(RUNNER_GOES.any).toContain(wordsOf(leaves));
      expect(RUNNER_ARRIVES.out).toContain(arrives[0].text);
      expect(arrives[0].energy).toBe("excited");
    }
  });

  it("sees the runner go with what is recorded today", async () => {
    const folder = repositoryPath("public/broadcast/booth");
    vi.stubGlobal("fetch", async () => new Response(readFileSync(`${folder}/manifest.json`)));
    const library = createClipLibrary("/");
    await library.ready();
    vi.unstubAllGlobals();
    const plays = [sacrifice, TAGGED[0]];
    for (const event of plays) {
      const [leaves, arrives] = callInSteps(event, library);
      expect(wordsOf(leaves)).toMatch(/here comes the runner|runner's going|There goes the runner/);
      expect(leaves.concat(arrives).filter(({ clips }) => !clips)).toEqual([]);
      expect(arrives.length).toBeGreaterThan(0);
    }
  });

  it("tells a run that wins the game also after calling the catch", () => {
    const before = { ...onThird, inning: 9, atBat: 1 as const, score: [2, 2] as [number, number] };
    const event = handPitch({ before, result: "sacrifice_fly" });
    expect(event.endsGame).toBe(true);
    const writer = createCommentaryWriter();
    writer.reset(before);
    const say = (beat: "caught" | "result") =>
      writer.write({
        beat,
        event,
        presented: beat === "caught" ? event.before : event.after,
        available: 4.5,
        style: "television",
        significance: 1,
        ball: { toward: "center", fielder: "CF", great: null },
      });
    expect(say("caught").length).toBeGreaterThan(0);
    expect(say("result").length).toBeGreaterThan(0);
  });

  it("tells the second out behind a run", () => {
    const before = withRunners(initial, [true, false, true]);
    const event = handPitch({
      before,
      result: "sacrifice_fly",
      moves: [move(before, 2, "home"), move(before, "batter", "out"), move(before, 0, "out", 1)],
    });
    expect(call(event)).toMatch(/other runner! Double play/);
  });

  it("gives the outs once when the next hitter is only known by his position", () => {
    const event = handPitch({ before: initial, result: "ground_out" });
    // Everything is recorded but the hitters' names.
    const nameless = {
      covers: () => true,
      find: (_: string, text: string) =>
        /Here's|is next|Here comes [A-Z]|digs|steps|up\b.*[A-Z]\w+\.$/.test(text) ? null : ["x"],
    } as unknown as ClipLibrary;
    for (let i = 0; i < 12; i++) {
      const writer = createCommentaryWriter(undefined, nameless);
      writer.reset({ ...initial, gameInstanceId: `outs-${i}` });
      const said = (["result", "matchup"] as const)
        .flatMap((beat) =>
          writer.write({
            beat,
            event,
            presented: event.after,
            available: 6,
            style: "television",
            significance: 0.1,
          }),
        )
        .map(({ text }) => text)
        .join(" ");
      expect(said.match(/\b(one|two) (outs?|down)\b/gi)?.length ?? 0, said).toBeLessThan(2);
    }
  });
});
