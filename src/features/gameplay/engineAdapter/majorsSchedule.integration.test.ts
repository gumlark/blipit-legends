import { advance, createGame, type Setup } from "@blipit/engine";
import { expect, it } from "vitest";

import { assignment, majorsSchedule } from "./majorsSchedule";
import { loadGamePhysics } from "./physics";

it("keeps the two directions of a same-day rematch in the historical schedule", () => {
  const fixture = majorsSchedule();
  const first = fixture(24),
    back = fixture(28);
  expect(first.seed).toBe(25);
  expect(back.seed).toBe(29);
  const starter = (side: (typeof first.teams)[number]) =>
    side.players[side.startingPitcher].ratings;
  expect(first.teams.map(starter)).toEqual([...back.teams].reverse().map(starter));
});

it("gives each club ten opponents, five starts at home and five away", () => {
  const meetings = new Set<string>();
  const slots = new Map<number, Set<string>>();
  for (let round = 0; round < 10; round++) {
    const today = new Set<number>();
    for (let game = 0; game < 8; game++) {
      const pairing = assignment(80 + round * 8 + game, "unique");
      const clubs = [pairing.away, pairing.home];
      expect(pairing.pool).toBe(2);
      clubs.forEach((id, side) => {
        today.add(id);
        const starts = slots.get(id) ?? new Set<string>();
        starts.add(side + "-" + pairing.slots[side]);
        slots.set(id, starts);
      });
      meetings.add(clubs.sort((a, b) => a - b).join("-"));
    }
    expect(today.size).toBe(16);
  }
  expect(meetings.size).toBe(80);
  for (const starts of slots.values()) expect(starts.size).toBe(10);
});

it("restarts at the same effective fixture on both sides of a group boundary", () => {
  const current = majorsSchedule("unique");
  for (const index of [78, 79, 80, 81]) {
    const setup = current(index);
    expect(setup.seed).toBe(index + 1);
    expect(majorsSchedule("unique")(index)).toEqual(setup);
  }
});

it("uses the visiting order first, and replays the same pitches for the same sides", async () => {
  const physics = await loadGamePhysics();
  const fixture = majorsSchedule();
  const sample = fixture(24);
  const reversed = fixture(28);
  expect(reversed.teams).toEqual([sample.teams[1], sample.teams[0]]);
  const firstInning = (teams: Setup["teams"]) => {
    const setup = { ...sample, teams, tracks: false };
    const top = advance(createGame(setup), { until: "half", physics });
    const bottom = advance(top.game, { until: "pitch", physics });
    return [top, bottom].map(({ events }, side) => {
      const pitch = events.find((e) => e.type === "pitch");
      if (!pitch) throw new Error("Expected a pitch");
      expect(pitch.batter).toBe(teams[side].lineup[0].id);
      expect(pitch.pitcher).toBe(teams[1 - side].startingPitcher);
      return pitch.flight;
    });
  };
  const pitches = firstInning(sample.teams);
  expect(firstInning(reversed.teams)).not.toEqual(pitches);
  expect(firstInning(sample.teams)).toEqual(pitches);
});
