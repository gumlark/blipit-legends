import "fake-indexeddb/auto";

import { jointsOf } from "@blipit/scene3d/motion";
import { sampleActor, sampleRoot, toWorld } from "@blipit/scene3d/timeline/sampling";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it, vi } from "vitest";

import type { TeamWithRoster } from "@storage/types";
import { makeTeam, rosterOf } from "@test/helpers/customTeams";

import { BattingRound } from "./battingRound";
import { sideOf } from "./battingView";
import { showPitch } from "./livePitch";
import { stateFor } from "./matchup";

// Many pitches one after another, which takes a while on a busy machine.
vi.setConfig({ testTimeout: 120_000 });

const FRAME = 1 / 30;
const NEVER = Infinity;
/** Seconds from on time: far too early, early, on time, late, and a pitch that is let go. */
const TAPS = [-0.25, -0.09, 0, 0.06, NEVER];

let physics: Awaited<ReturnType<typeof loadGamePhysics>>;
beforeAll(async () => {
  physics = await loadGamePhysics();
});

const teamOf = (bats: "L" | "R" | "S"): TeamWithRoster => {
  const roster = rosterOf("aa");
  const lineup = roster.lineup.map((one) => ({ ...one, handedness: bats }));
  return makeTeam({ id: "aa", roster: { ...roster, lineup } });
};

const roundOf = (game: (number: number) => PracticeGame, slower: number, isEmpty = () => false) =>
  new BattingRound({
    game,
    choose: (n, { kinds }) => ({ kind: kinds[n % kinds.length]!, target: { x: 0, y: 0 } }),
    slower: () => slower,
    isEmpty,
    onSettled: () => {},
  });

const batterOf = (round: BattingRound) =>
  round.picture.script.actors.find(({ role }) => role === "batter")!;

/** Where the hitter is, as anybody sees it: his feet's spot, and the middle of his body. */
const seenAt = (round: BattingRound) => {
  const track = batterOf(round);
  const { root, scale, pose } = sampleActor(track, round.time);
  const [x, , z] = toWorld(root, scale, jointsOf(pose).pelvis);
  return { root: root.at, body: [x, z] as const };
};
const apart = (a: readonly [number, number], b: readonly [number, number]) =>
  Math.hypot(a[0] - b[0], a[1] - b[1]);

/** Plays pitches to the end and tells of every moment in which the hitter wasn't in his box. */
const strays = (round: BattingRound, pitches: number): string[] => {
  const found: string[] = [];
  let was: ReturnType<typeof seenAt> | null = null;
  let side = sideOf(batterOf(round));
  for (let n = 0; n < pitches; n++) {
    const tap = TAPS[n % TAPS.length]!;
    const { release, plate } = round.picture;
    if (sideOf(batterOf(round)) !== side) was = null;
    side = sideOf(batterOf(round));
    const box = sampleRoot(batterOf(round), release).at;
    while (!round.isOver) {
      if (round.canSwing && round.time >= plate + tap) round.swing({ since: 0 });
      const is = seenAt(round);
      const say = (what: string) => found.push(`pitch ${n + 1}, ${(round.time - release).toFixed(2)} s: ${what}`); // prettier-ignore
      if (apart(is.root, box) > 0.02) say(`${apart(is.root, box).toFixed(2)} m beside the box`);
      // Nobody walks here, so the body only shifts its weight. A swing takes it along, faster.
      if (was && round.waiting && apart(is.body, was.body) / FRAME > 2.5) say("he slides");
      was = is;
      round.advance(FRAME);
    }
    round.next();
  }
  return found;
};

const pitcherOf = (team: TeamWithRoster, batter: number, pitcher: number) =>
  practiceGame(
    {
      ...stateFor({
        team,
        batterId: team.roster.lineup[batter]!.id,
        pitcherId: team.roster.pitchers[pitcher]!.id,
      }),
      // New for every practice. How long the first pitcher takes depends on it: with this one, the
      // hitter digs in too late for the 2.7 s before the pitch in which he is seen ready.
      gameInstanceId: "practice-9",
    },
    5,
    physics,
  );

describe("the hitter between two pitches", () => {
  it("would still be on his way in at times, if it were a game", () => {
    const game = pitcherOf(teamOf("R"), 2, 0);
    const pitch = game.pitch(1, { kind: game.kinds[0]!, target: { x: 0, y: 0 } });
    const { script, release } = showPitch(pitch.answer({ swing: false }));
    const track = script.actors.find(({ role }) => role === "batter")!;
    const [late, box] = [release - 2.7, release].map((t) => sampleRoot(track, t).at);
    expect(apart(late!, box!)).toBeGreaterThan(0.5);
  });

  // The game has him walk up for every pitch. Digging in late moved him out of the box and back.
  it.each(["L", "R", "S"] as const)("stays in his box, batting %s", (bats) => {
    const team = teamOf(bats);
    const found = team.roster.lineup.flatMap((_, batter) => {
      const game = pitcherOf(team, batter, 0);
      return strays(
        roundOf(() => game, 1),
        6,
      ).map((what) => `hitter ${batter}, ${what}`);
    });
    expect(found).toEqual([]);
  });

  it.each([1, 2.5])("stays there at every level, %s times slower", (slower) => {
    const game = pitcherOf(teamOf("R"), 3, 0);
    expect(
      strays(
        roundOf(() => game, slower),
        10,
      ),
    ).toEqual([]);
  });

  it("stays there while the catcher throws more balls", () => {
    const game = pitcherOf(teamOf("R"), 3, 0);
    expect(strays(roundOf(() => game, 1, () => true), 5)).toEqual([]); // prettier-ignore
  });

  it("stands ready on the other side at once for a pitcher with the other arm", () => {
    const team = teamOf("S");
    const arm = (throws: "L" | "R") =>
      team.roster.pitchers.findIndex(({ handedness }) => handedness === throws);
    team.roster.lineup.forEach((_, batter) => {
      const games = [arm("R"), arm("L")].map((pitcher) => pitcherOf(team, batter, pitcher));
      const round = roundOf((n) => games[n % 2]!, 1);
      const first = sideOf(batterOf(round));
      expect(strays(round, 1)).toEqual([]);
      expect(sideOf(batterOf(round))).not.toBe(first);
      expect(strays(round, 4)).toEqual([]);
    });
  });
});
