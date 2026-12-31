import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { changeLine, playLines } from "./lines";
import { contactOf, type Play } from "./play";
import { readyView } from "./readyTeams.testHelper";

const metres = (m: number, angle: number) =>
  contactOf({
    bunt: false,
    over: { launch: { angle, speed: 35, spray: 0 }, landing: [0, m] },
  } as unknown as Play);

describe("a bunt attempt at the plate", () => {
  it.each([
    { strikes: 0, line: "missed the bunt. Strike 1." },
    { strikes: 1, line: "missed the bunt. Strike 2." },
    { strikes: 2, line: "missed the bunt. Strike three! He's out!" },
    {
      strikes: 2,
      safe: true,
      line: "missed the bunt. Strike three, but the ball gets away! The batter is safe.",
    },
    { strikes: 1, foul: true, line: "bunted foul. Strike 2." },
    { strikes: 2, foul: true, line: "bunted foul. Strike three! He's out!" },
    { strikes: 1, swing: true, line: "swing and a miss. Strike 2." },
  ])("$line", ({ strikes, safe, foul, swing, line }) => {
    const before = { ...readyView(), strikes };
    const batter = "A1";
    const ruling = {
      batter: strikes === 2 ? "strikeout" : null,
      outs: strikes === 2 && !safe ? [{ id: batter }] : [],
      runs: [],
    };
    const lines = playLines(
      {
        pitch: { flight: { kind: "fastball" } },
        call: foul ? "foul" : "swingingStrike",
        goingFrom: null,
        bunt: !swing,
        over: { batter, ruling, errors: [] },
      } as unknown as Play,
      before,
    );
    expect(lines).toEqual([
      ...(swing ? [] : ["Batter squares to bunt..."]),
      `Fastball, ${line}`,
      ...(ruling.outs.length ? ["One out."] : []),
    ]);
  });
});

describe("a green light at 3-0", () => {
  const told = (call: string, greenLight: boolean) =>
    playLines(
      {
        ...{ pitch: { flight: { kind: "fastball" } }, call, goingFrom: null, bunt: false },
        ...(greenLight && { greenLight }),
        over: { batter: "A1", ruling: { batter: null, outs: [], runs: [], bases: [] }, errors: [] },
      } as unknown as Play,
      { ...readyView(), balls: 3 },
    );
  const LET_GO = "He had the green light, but it wasn't his pitch, so he let it go.";

  it("tells the manager when the batter lets one go", () => {
    expect(told("ball", true)).toEqual(["Fastball, ball four. Take your base!", LET_GO]);
    expect(told("calledStrike", true)).toEqual(["Fastball, called strike 1.", LET_GO]);
  });

  it("says nothing after a swing, or without the sign", () => {
    expect(told("swingingStrike", true)).not.toContain(LET_GO);
    expect(told("ball", false)).not.toContain(LET_GO);
  });
});

describe("how a pitch is told", () => {
  const said = (change: Partial<Play>, launch?: { angle: number; spray: number }, strikes = 0) =>
    playLines(
      {
        ...{ pitch: { flight: { kind: "fastball" } }, goingFrom: null, bunt: false },
        ...change,
        over: {
          batter: "A1",
          launch: launch && { ...launch, speed: 30 },
          ruling: { batter: null, outs: [], runs: [], bases: [] },
          errors: [],
        },
      } as unknown as Play,
      { ...readyView(), strikes },
    )[0];

  it.each([
    [{ angle: 40, spray: 170 }, "straight back"],
    [{ angle: 10, spray: 60 }, "down the first base side"],
    [{ angle: 10, spray: -60 }, "down the third base side"],
    [{ angle: 35, spray: 60 }, "up toward the seats on the first base side"],
    [{ angle: 70, spray: -80 }, "popped up out of reach"],
    [{ angle: -60, spray: 20 }, "off the dirt at the plate"],
  ])("says where a foul went: %j %s", (launch, where) => {
    expect(said({ call: "foul" }, launch)).toBe(`Fastball, foul ball, ${where}. Strike 1.`);
    expect(said({ call: "foul" }, launch, 2)).toBe(
      `Fastball, foul ball, ${where}. The count stays.`,
    );
  });

  it("says who ruled on a checked swing, and how", () => {
    const by = (went: boolean, umpire: "plate" | "first") => ({ reach: 0.5, went, by: umpire });
    const tell = (call: Play["call"], went: boolean, umpire: "plate" | "first") =>
      said({ call, check: by(went, umpire) });
    expect(
      said({
        call: "swingingStrike",
        check: {
          ...by(true, "first"),
          appeal: { initial: "ball", requestedBy: "manager", via: "plate" },
        },
      }),
    ).toBe(
      "Fastball, the manager asks for help on the check, and the first base umpire says he went. Strike 1.",
    );
    expect(tell("ball", false, "plate")).toBe("Fastball, he checks his swing. Ball 1.");
    expect(tell("calledStrike", false, "plate")).toBe(
      "Fastball, he checks his swing. Called strike 1.",
    );
    expect(tell("swingingStrike", true, "plate")).toBe(
      "Fastball, he tries to hold up, but he went. Strike 1.",
    );
    expect(tell("ball", false, "first")).toBe(
      "Fastball, he checks his swing, and the first base umpire says he held up. Ball 1.",
    );
    expect(tell("swingingStrike", true, "first")).toBe(
      "Fastball, he checks his swing, and the first base umpire says he went. Strike 1.",
    );
  });
});

describe("how an error is told", () => {
  it.each([
    [0, " The batter is safe at first."],
    [1, " The batter is safe at second."],
    [null, " The batter is safe."],
  ])("names the base the batter got to: %s", (base, safe) => {
    const before = readyView();
    const bases = [0, 1, 2].map((bag) => (bag === base ? { id: "A1" } : null));
    const lines = playLines(
      {
        ...{ pitch: { flight: { kind: "fastball" } }, call: "inPlay", goingFrom: null },
        ...{ bunt: false, steps: [], misplayed: [] },
        over: {
          ...{
            batting: 0,
            batter: "A1",
            errors: ["H5"],
            launch: { angle: -5, spray: 0, speed: 30 },
          },
          ...{ landing: [0, 20], ruling: { batter: "error", outs: [], runs: [], bases } },
        },
      } as unknown as Play,
      before,
    );
    expect(lines.join(" ")).toMatch(/Error on .+\./);
    expect(lines.find((line) => line.startsWith("Error on"))).toContain(safe);
  });
});

describe("how an out is told", () => {
  it("calls a high ball a pop-up only over the infield", () => {
    expect(metres(30, 60)).toBe("pop_up");
    expect(metres(70, 60)).toBe("medium_fly");
    expect(metres(100, 55)).toBe("deep_fly");
    expect(metres(40, 35)).toBe("pop_up");
  });

  it.each([
    { pitches: 90, inning: 6, arms: 1, why: "pitcher fatigue becoming a concern" },
    { pitches: 40, inning: 4, arms: 1, why: "looking for a fresh arm" },
    { pitches: 40, inning: 8, arms: 2, why: "pitcher fatigue becoming a concern" },
    { pitches: 5, inning: 9, arms: 2, why: "looking fresh arm late in the game" },
  ])("says why the computer changes pitchers: $why", ({ pitches, inning, arms, why }) => {
    const view = readyView();
    const [away, [line]] = view.pitcherGameLog;
    const before: State = {
      ...view,
      inning,
      pitcherPitchCount: [0, pitches],
      pitcherGameLog: [away, Array.from({ length: arms }, () => line)],
    };
    const change = { side: 1, as: "pitch", by: "computer", out: "H-arm1", in: "H-arm2" } as const;
    const event = { ...change, type: "changed", stays: false, n: 1, pitchNo: 1 } as const;
    expect(changeLine(event, before, 0.5)).toBe(`Hosts manager: H Arm 2 now pitching (${why}).`);
  });
});

describe("a home run taken away", () => {
  it("is told as one, and any other catch is not", () => {
    const before = readyView();
    const outs = [{ id: "A1", how: "caught", credit: ["H8"], at: null, tick: 280 }];
    const ruling = { batter: "out", outs, runs: [], bases: [null, null, null] };
    const told = (robbed?: true) =>
      playLines(
        {
          ...{ pitch: {}, call: "inPlay", goingFrom: null },
          ...{ misplayed: [], steps: [{ type: "fielded", by: "H7", effort: "routine" }] },
          bunt: false,
          over: {
            ...{ ruling, batting: 0, batter: "A1", errors: [], robbed },
            ...{ launch: { angle: 35, speed: 46, spray: 0 }, landing: [0, -125] },
          },
        } as unknown as Play,
        before,
      )[0];
    expect(told(true)).toBe("Up over the wall, and a home run is taken away!");
    expect(told()).toMatch(/^Deep fly ball to center\. .+ hauls it in at the warning track\.$/);
  });
});

describe("what happens on the bases", () => {
  const caught = { id: "A1", how: "caught", credit: ["H8"], at: null, tick: 280 };
  /** A line drive to center by A1, with A2 on first. */
  const told = (
    ruling: object,
    { errors = [] as string[], outs = 0, others = {}, steps = [] as object[] } = {},
  ) => {
    const view = readyView();
    const before: State = { ...view, outs, baseRunnerIds: ["A2", null, null], ...others };
    const play = {
      ...{ pitch: {}, call: "inPlay", goingFrom: null, bunt: false },
      ...{ misplayed: [], steps: [{ type: "fielded", by: "H8", effort: "routine" }, ...steps] },
      over: {
        ruling: { outs: [], runs: [], bases: [null, null, null], ...ruling },
        ...{ batting: 0, batter: "A1", errors, fieldedBy: "CF", pitchNo: 1 },
        ...{ launch: { angle: 15, speed: 40, spray: 0 }, landing: [0, -70] },
      },
    } as unknown as Play;
    return playLines(play, before);
  };
  const on = (...ids: (string | null)[]) => ids.map((id) => id && { id });

  it("says that a throw hit a runner, and whose error it is if somebody moves up", () => {
    const steps = [{ type: "struck", runner: "A2", by: "H8", tick: 200 }];
    const ruling = { batter: "single", bases: on("A1", "A2", null) };
    expect(told(ruling, { steps }).at(-1)).toBe("The throw hits a runner!");
    const lines = told({ ...ruling, bases: on(null, "A1", "A2") }, { steps, errors: ["H8"] });
    expect(lines.join(" ")).toMatch(/hits a runner with the throw! Error on/);
    expect(lines).not.toContain("The throw hits a runner!");
  });

  it.each([
    { bases: on(null, "A1", null), runs: [], says: "The batter takes another base." },
    { bases: on(null, "A1", null), runs: [{ id: "A2" }], says: "Everyone moves up." },
    { bases: on("A1", null, "A2"), runs: [], says: "That lets a runner take another base." },
  ])("says who an error on a single moves up: $says", ({ bases, runs, says }) => {
    const single = { batter: "single", bases, runs };
    expect(told(single, { errors: ["H8"] })).toContain(says);
    expect(told(single).join()).not.toMatch(/another base|moves up/);
  });

  it("counts the run from first apart from the others on a double", () => {
    const runs = [{ id: "A3" }, { id: "A2" }];
    const double = { batter: "double", bases: on(null, "A1", null), runs };
    const lines = told(double, { others: { baseRunnerIds: ["A2", null, "A3"] } });
    expect(lines).toContain("Runner scores from first on the double!");
    expect(lines).toContain("Another run scores too!");
  });

  it("tells who tags up on a catch, and of nobody once that ends the half", () => {
    const fly = { batter: "sacrificeFly", outs: [caught], runs: [{ id: "A3" }] };
    const others = { baseRunnerIds: [null, "A2", "A3"] };
    const lines = told({ ...fly, bases: on(null, null, "A2") }, { others });
    expect(lines).toContain("Runner tags up from third. Sacrifice fly! One run scores.");
    expect(lines).toContain("Runner tags up from second to third!");
    const ends = { batter: "out", outs: [caught], bases: on(null, null, "A2") };
    expect(told(ends, { others, outs: 2 }).join()).not.toContain("tags up");
  });

  it("tells a double play on a catch, and only the last count of outs", () => {
    const outs = [caught, { ...caught, id: "A2", how: "doubledOff", at: 1 }];
    const play = { batter: "out", outs };
    expect(told(play).slice(1)).toEqual(["Runner doubled off!", "Double play!", "Two outs."]);
    expect(told(play, { outs: 1 }).at(-1)).toBe("Three outs.");
    expect(told({ batter: "out", outs: [caught] })).not.toContain("Double play!");
  });
});
