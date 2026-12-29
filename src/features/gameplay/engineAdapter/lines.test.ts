import type { Situation } from "@blipit/engine";
import type { State } from "@feat/gameplay/context/index";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { changeLine, playLines } from "./lines";
import { contactOf, type Play } from "./play";

/** The last line of a game that is played on from this situation in the ninth. */
const lastLine = (seed: number, change: (now: Situation) => void) => {
  const game = startEngineGame(seed);
  game.pitch();
  game.arrange((now) => {
    Object.assign(now, { inning: 9, outs: 0, balls: 0, strikes: 0, bases: [null, null, null] });
    change(now);
  });
  game.playOut();
  const { score, inning, atBat } = game.view();
  return { line: game.log.at(-1), score, inning, atBat };
};

const metres = (m: number, angle: number) =>
  contactOf({
    bunt: false,
    over: { launch: { angle, speed: 35, spray: 0 }, landing: [0, m] },
  } as unknown as Play);

/** Gives balls that nobody catches a runner to throw out at second. */
const someoneOnFirst = ({ bases, batting, teams }: Situation): void => {
  if (bases[0]) return;
  const [side, field] = [teams[batting], teams[1 - batting]];
  const onBase = bases.map((runner) => runner?.id);
  const id = [8, 7, 6]
    .map((back) => side.batting[(side.up + back) % 9])
    .find((one) => !onBase.includes(one))!;
  bases[0] = { id, pitcher: field.fielders.P, earned: true };
};

/** Gives fly balls a runner who may tag up, when nobody is on. */
const someoneOnSecond = ({ bases, batting, teams }: Situation): void => {
  if (bases.some(Boolean)) return;
  const [side, field] = [teams[batting], teams[1 - batting]];
  const id = side.batting[(side.up + 8) % 9];
  bases[1] = { id, pitcher: field.fielders.P, earned: true };
};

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
    { strikes: 2, foul: true, line: "bunted foul. Strike three! He's out!" },
    { strikes: 1, swing: true, line: "swing and a miss. Strike 2." },
  ])("$line", ({ strikes, safe, foul, swing, line }) => {
    const before = { ...startEngineGame().view(), strikes };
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
      { ...startEngineGame().view(), balls: 3 },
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

describe("how an error is told", () => {
  it.each([
    [0, " The batter is safe at first."],
    [1, " The batter is safe at second."],
    [null, " The batter is safe."],
  ])("names the base the batter got to: %s", (base, safe) => {
    const before = startEngineGame().view();
    const id = startEngineGame().session().running.game.now.teams[1].fielders.SS;
    const bases = [0, 1, 2].map((bag) => (bag === base ? { id: "A1" } : null));
    const lines = playLines(
      {
        ...{ pitch: { flight: { kind: "fastball" } }, call: "inPlay", goingFrom: null },
        ...{ bunt: false, steps: [], misplayed: [] },
        over: {
          ...{ batting: 0, batter: "A1", errors: [id], launch: { angle: -5, spray: 0, speed: 30 } },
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
    const view = startEngineGame(1).view();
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

  it("tells of nobody moving up on a catch that ends the half", () => {
    let [ends, tagged] = [0, 0];
    // Until a runner has also tagged up with fewer than two outs, which is still told of.
    for (let seed = 1; seed <= 80 && (ends === 0 || tagged === 0); seed++) {
      const game = startEngineGame(seed);
      let said = 0;
      game.playOut(() => {
        const event = game.events().at(-1);
        const lines = game.log.slice(said);
        said = game.log.length;
        game.arrange(someoneOnSecond);
        if (event?.kind !== "pitch" || !/^(fly|pop|line)_out$/.test(event.result ?? "")) return;
        const tags = lines.some((line) => line.startsWith("Runner tags up from second"));
        if (!event.endsHalf) return void (tagged += Number(tags));
        const runners = event.moves.filter(({ from, to }) => from !== "batter" && to !== "out");
        ends += runners.length;
        expect(tags).toBe(false);
        for (const { from, to } of runners) expect(to).toBe(from);
      });
    }
    expect(ends).toBeGreaterThan(0);
    expect(tagged).toBeGreaterThan(0);
  }, 90_000);

  it("says where every ball in play went, and who fielded the outs", () => {
    const told: string[] = [];
    for (let seed = 1; seed <= 6; seed++) {
      const game = startEngineGame(seed);
      let said = 0;
      game.playOut(() => {
        const event = game.events().at(-1);
        const lines = game.log.slice(said);
        said = game.log.length;
        if (event?.kind !== "pitch" || !event.contact || event.contact === "bunt") return;
        const text = lines.join(" / ");
        told.push(text);
        expect(text).toMatch(
          /\b(left|center|right|short|first|second|third|mound|catcher|infield|everyone is safe|Diving stop|dives and misses|taken away)\b/,
        );
        expect(text).not.toMatch(/undefined|the defense|into the outfield|Into the gap/);
        if (/_out$/.test(event.result ?? "") && event.result !== "ground_out")
          expect(text).not.toMatch(/grounder/i);
        if (event.result === "homerun") expect(text).toMatch(/Home run!|home run!/);
      });
      // Pitches, outs and changes too.
      expect(game.log.join(" / ")).not.toContain("—");
    }
    // Plays of the same kind don't all read alike.
    for (const wording of ["puts it away", "caught by", "out at first.", "that ball is gone"])
      expect(
        told.some((text) => text.includes(wording)),
        wording,
      ).toBe(true);
  }, 90_000);

  it("doesn't call a ball in the air that dropped a ground ball", () => {
    const told = new Map<string, number>();
    for (let seed = 1; seed <= 40 && told.size < 2; seed++) {
      const game = startEngineGame(seed);
      let said = 0;
      game.playOut(() => {
        const event = game.events().at(-1);
        const lines = game.log.slice(said);
        said = game.log.length;
        game.arrange(someoneOnFirst);
        if (event?.kind !== "pitch") return;
        const grounded = event.contact?.endsWith("grounder");
        for (const start of ["Grounder to", "drops, but the throw"]) {
          if (!lines.some((line) => line.includes(start))) continue;
          told.set(start, (told.get(start) ?? 0) + 1);
          expect(grounded, lines.join(" / ")).toBe(start.startsWith("Ground"));
        }
      });
    }
    expect(told.size).toBe(2);
  }, 90_000);
});

describe("a home run taken away", () => {
  it("is told as one, and any other catch is not", () => {
    const before = startEngineGame(1).view();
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

describe("how the end of a game is told", () => {
  it("320#10: no walk-off when the home team already led after the top of the ninth", () => {
    const { line, score } = lastLine(1, (now) => {
      Object.assign(now, { batting: 0, outs: 2, score: [0, 9] });
    });
    expect(score[1]).toBe(9);
    expect(line).toBe("Hosts win! No need to play the bottom of the 9th.");
  });

  it("tells a walk-off only when the winning run ends the game", () => {
    let walkOffs = 0;
    for (let seed = 1; seed <= 10; seed++) {
      const { line, score } = lastLine(seed, (now) => {
        Object.assign(now, { batting: 1, score: [3, 3] });
        now.bases[2] = { id: "H9", pitcher: "A-arm1", earned: true };
        now.teams[1].up = 0;
      });
      // The home team can only win in its own half from here. Why the computer stole on the last
      // pitch is told before this line, never after it.
      if (score[1] > score[0]) walkOffs++;
      expect(line).toBe(
        score[1] > score[0] ? "Walk-off! Hosts win!" : "That's the ball game! Visitors win!",
      );
    }
    expect(walkOffs).toBeGreaterThan(0);
  });

  it("tells a visitors' win as the end of the ball game", () => {
    const { line } = lastLine(1, (now) => {
      Object.assign(now, { batting: 1, outs: 2, score: [9, 0] });
    });
    expect(line).toBe("That's the ball game! Visitors win!");
  });
});

describe("what happens on the bases", () => {
  const caught = { id: "A1", how: "caught", credit: ["H8"], at: null, tick: 280 };
  /** A line drive to center by A1, with A2 on first. */
  const told = (ruling: object, { errors = [] as string[], outs = 0, others = {} } = {}) => {
    const view = startEngineGame(1).view();
    const before: State = { ...view, outs, baseRunnerIds: ["A2", null, null], ...others };
    const play = {
      ...{ pitch: {}, call: "inPlay", goingFrom: null, bunt: false },
      ...{ misplayed: [], steps: [{ type: "fielded", by: "H8", effort: "routine" }] },
      over: {
        ruling: { outs: [], runs: [], bases: [null, null, null], ...ruling },
        ...{ batting: 0, batter: "A1", errors, fieldedBy: "CF", pitchNo: 1 },
        ...{ launch: { angle: 15, speed: 40, spray: 0 }, landing: [0, -70] },
      },
    } as unknown as Play;
    return playLines(play, before);
  };
  const on = (...ids: (string | null)[]) => ids.map((id) => id && { id });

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

  it("tells a double play on a catch, and only the last count of outs", () => {
    const outs = [caught, { ...caught, id: "A2", how: "doubledOff", at: 1 }];
    const play = { batter: "out", outs };
    expect(told(play).slice(1)).toEqual(["Runner doubled off!", "Double play!", "Two outs."]);
    expect(told(play, { outs: 1 }).at(-1)).toBe("Three outs.");
    expect(told({ batter: "out", outs: [caught] })).not.toContain("Double play!");
  });
});
