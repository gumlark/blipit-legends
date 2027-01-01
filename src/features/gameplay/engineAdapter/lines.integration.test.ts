import type { Situation } from "@blipit/engine";
import { describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGameEngine } from "./session";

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

describe("the lines of real games", () => {
  it("tells all of them in real games, and counts a tip as a miss and a held swing as let go", async () => {
    // As the app plays them. Without its physics most fouls don't say where they went.
    const engine = await loadGameEngine();
    const wanted = [
      /he checks his swing\. Ball/,
      /he tries to hold up, but he went\. Strike/,
      /the (first|third) base umpire says he held up\. /,
      /the (first|third) base umpire says he went\. Strike/,
      /foul tip, into the glove\. Strike [12]\./,
      /foul tip, into the glove\. Strike three! He's out!/,
      /foul ball, straight back\. /,
      /foul ball, down the (first|third) base side\. /,
      /foul ball, up toward the seats on the (first|third) base side\. /,
      /foul ball, popped up out of reach\. /,
      /foul ball, off the dirt at the plate\. /,
    ];
    let missing = wanted;
    let [tips, held] = [0, 0];
    // All of them come up in game 21. The others are for when the engine plays it differently.
    const seeds = [21, ...Array.from({ length: 40 }, (_, i) => i + 1)];
    for (const seed of seeds) {
      if (missing.length === 0) break;
      const game = startEngineGame(seed, {}, engine);
      let read = 0;
      game.playOut(() => {
        const lines = game.log.slice(read);
        read = game.log.length;
        const event = game.events().at(-1);
        if (event?.kind !== "pitch") return;
        // Only a dropped one, which has its own line, goes without.
        const bare = lines.some((line) => line.includes(", foul ball. "));
        if (bare) expect(lines.length).toBeGreaterThan(1);
        if (lines.some((line) => line.includes("foul tip"))) {
          tips++;
          expect(event).toMatchObject({ outcome: "swinging_strike", swung: true });
          expect(event.recorded?.tip).toBe(true);
        }
        if (lines.some((line) => /(checks his swing|held up)\. Ball/.test(line))) {
          held++;
          expect(event).toMatchObject({ outcome: "ball", swung: false });
          expect(event.recorded?.swing).toEqual({ swing: false });
          expect(event.recorded?.check?.went).toBe(false);
        }
      });
      missing = missing.filter((words) => !game.log.some((line) => words.test(line)));
    }
    expect(missing).toEqual([]);
    expect(tips).toBeGreaterThan(0);
    expect(held).toBeGreaterThan(0);
  }, 90_000);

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
