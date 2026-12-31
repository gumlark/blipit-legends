import type { GroundPoint } from "@blipit/scene3d/field/geometry";
import type { MotionName } from "@blipit/scene3d/motion/types";
import type { GreatPlay } from "@blipit/scene3d/timeline/types";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { describe, expect, it } from "vitest";

import { createCommentaryWriter } from "../booth/writer/index";
import { CHASE, GREAT_PLAY } from "../booth/writer/phrases/greatPlays";
import { boothRequests } from "../hooks/boothRequests";
import { greatPlayOf, isChased } from "./greatPlay";
import { DIVES } from "./handling";
import type { PlayScript } from "./playScript";
import type { SampleName } from "./samples.testHelper";
import { samplePitch } from "./samples.testHelper";

const FROM: GroundPoint = [0, -30];
const taken = (fielder: string, motion: MotionName, metres = 1) =>
  ({
    fielder,
    fielded: { motion, at: [FROM[0] + metres, 1, FROM[1]] },
  }) as Parameters<typeof greatPlayOf>[1];
const judge = (name: SampleName, fielder: string, motion: MotionName, metres?: number) =>
  greatPlayOf(samplePitch(name), taken(fielder, motion, metres), FROM);

describe("which outs are great plays", () => {
  const flying: MotionName[] = [...DIVES, "field_leap", "field_wall_leap"];

  it.each(flying)("counts every out made with %s", (motion) => {
    for (const name of ["flyOut", "lineOut", "popOut", "groundOut"] as const)
      expect(judge(name, "CF", motion)).not.toBeNull();
  });

  it("calls it a stop on the ground, where nobody makes a catch", () => {
    for (const motion of DIVES) {
      expect(judge("groundOut", "SS", motion)).toBe("stop");
      expect(judge("flyOut", "CF", motion)).toBe("dive");
    }
  });

  it("knows a turn, a snag, a long run and a play from the hole", () => {
    expect(judge("doublePlay", "SS", "field_ground")).toBe("turn");
    expect(judge("lineOut", "SS", "field_catch_high")).toBe("snag");
    expect(judge("flyOut", "CF", "field_catch_run", 15)).toBe("run");
    expect(judge("groundOut", "SS", "field_backhand", 5)).toBe("hole");
  });

  it("leaves routine outs, and plays with no out, alone", () => {
    expect(judge("flyOut", "CF", "field_catch_run", 13)).toBeNull();
    expect(judge("flyOut", "CF", "field_catch_high", 30)).toBeNull();
    expect(judge("lineOut", "LF", "field_catch_high")).toBeNull();
    expect(judge("groundOut", "SS", "field_backhand", 4)).toBeNull();
    expect(judge("groundOut", "2B", "field_backhand", 8)).toBeNull();
    expect(judge("single", "CF", "field_dive")).toBeNull();
  });
});

describe("a ball that somebody has to chase", () => {
  const chased = (event: PitchEvent, fielder: "CF" | "SS", metres: number) =>
    isChased(event, { fielder, lands: [FROM[0] + metres, FROM[1]] }, FROM);

  it("is one in the air that an outfielder is far from", () => {
    const fly = samplePitch("flyOut");
    expect(chased(fly, "CF", 10)).toBe(true);
    expect(chased(fly, "CF", 8)).toBe(false);
    expect(chased(fly, "SS", 10)).toBe(false);
    expect(chased(samplePitch("groundOut"), "CF", 10)).toBe(false);
  });

  it("sounds the same whether it is caught, falls in or is gone", () => {
    const fly = samplePitch("flyOut");
    for (const ending of [
      { result: "fly_out", outs: 1 },
      { result: "double", outs: 0 },
      { result: "homerun", outs: 0 },
    ] as const)
      expect(chased({ ...fly, ...ending }, "CF", 10)).toBe(true);
  });
});

/** As they are said: what a line needs before it may be used, such as `{ifRocket}`, is not heard. */
const patterns = Object.values(GREAT_PLAY)
  .flat()
  .map((words) =>
    words
      .replace(/\{if\w+\}/g, "")
      .replace(/[.*+?^$()|[\]\\]/g, "\\$&")
      .replace("{batter}", ".+"),
  )
  .map((words) => new RegExp(words));
const isGreatCall = (text: string) => patterns.some((words) => words.test(text));
/** That the inning or the game is over. */
const CLOSES = /inning|side|three out|aboard|left on|strands|ball game|it's over|final out/i;

/** An out of the kind that each great play can be made on. */
const OUT_FOR: Record<GreatPlay, SampleName> = {
  dive: "flyOut",
  stop: "groundOut",
  leap: "flyOut",
  run: "flyOut",
  hole: "groundOut",
  turn: "doublePlay",
  snag: "lineOut",
};
const KINDS = Object.keys(OUT_FOR) as GreatPlay[];
const GAMES = Array.from({ length: 20 }, (_, i) => `game-${i}`);

const booth = (game: string) => {
  const writer = createCommentaryWriter();
  writer.reset({ ...samplePitch("flyOut").before, gameInstanceId: game });
  return (beat: "contact" | "caught" | "result", event: PitchEvent, great: GreatPlay | null) =>
    writer
      .write({
        beat,
        event,
        presented: beat === "result" ? event.after : event.before,
        available: beat === "result" ? 6 : 3,
        style: "television",
        significance: 0.5,
        ball: {
          toward: "center",
          fielder: beat === "contact" ? null : "CF",
          great,
          chased: true,
        },
      })
      .map(({ text }) => text)
      .join(" ");
};

/** The catch, where the play has one of its own, and the call of the result. */
const called = (game: string, name: SampleName, great: GreatPlay | null) => {
  const say = booth(game);
  const event = samplePitch(name);
  const caught = name === "flyOut" || name === "lineOut" ? say("caught", event, great) : "";
  return `${caught} ${say("result", event, great)}`;
};

describe("how great plays are called", () => {
  const each = (great: (kind: GreatPlay) => GreatPlay | null, kinds = KINDS) =>
    kinds.flatMap((kind) => GAMES.map((game) => called(game, OUT_FOR[kind], great(kind))));

  it("gives them a call of their own, and routine outs none", () => {
    const special = each((kind) => kind);
    expect(special.filter(isGreatCall).length / special.length).toBeGreaterThan(0.85);
    expect(special.filter((text) => /put away for the out|Routine/.test(text))).toEqual([]);
    // A double play is always a great one, so it has no routine call.
    const routine = each(
      () => null,
      KINDS.filter((kind) => kind !== "turn"),
    );
    expect(routine.filter(isGreatCall)).toEqual([]);
  });

  it("does not give them away while the ball is in the air", () => {
    const heard = GAMES.map((game) => booth(game)("contact", samplePitch("flyOut"), null));
    expect(heard.filter(isGreatCall)).toEqual([]);
    expect(heard.some((text) => CHASE.some((words) => text.includes(words)))).toBe(true);
    const script: PlayScript = {
      event: samplePitch("flyOut"),
      duration: 10,
      revealAt: 6,
      significance: 0.5,
      highlight: [0, 10],
      actors: [],
      ball: [],
      spareBalls: [],
      shots: [],
      cues: [{ t: 2, kind: "booth", beat: "contact" }],
      hit: { toward: "center", fielder: "CF", great: "dive" },
    };
    const [contact] = boothRequests(script, { style: "television", rate: 1 });
    expect(contact.ball?.great).toBeNull();
  });

  it("does not always call them the same way", () => {
    for (const kind of KINDS) {
      const say = booth("one-game");
      const event = samplePitch(OUT_FOR[kind]);
      const texts = GREAT_PLAY[kind].map((_, seq) => say("result", { ...event, seq }, kind));
      const used = GREAT_PLAY[kind].filter((words) =>
        texts.some((text) => text.includes(words.replace(/\{if\w+\}/g, ""))),
      );
      expect(used.length, kind).toBeGreaterThanOrEqual(GREAT_PLAY[kind].length * 0.5);
    }
  });

  it("still closes the inning", () => {
    const calls = KINDS.flatMap((kind) => {
      const sample = samplePitch(OUT_FOR[kind]);
      const event: PitchEvent = {
        ...sample,
        endsHalf: true,
        before: { ...sample.before, outs: 2 },
        after: { ...sample.after, outs: 3 },
      };
      return GAMES.map((game) => booth(game)("result", event, kind));
    });
    expect(calls.filter((text) => CLOSES.test(text)).length / calls.length).toBeGreaterThan(0.8);
  });
});
