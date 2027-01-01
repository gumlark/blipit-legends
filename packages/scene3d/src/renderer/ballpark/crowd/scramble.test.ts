import { describe, expect, it, vi } from "vitest";

import { buildSeats, handsNear, type Seat, SEAT_WIDTH } from "../stands";
import { type Chaser, NOTICE, planScramble } from "./scramble";
import { clearRow, LANDS, people, plan, spot, surprise } from "./scramble.testHelper";

const holdsBall = ([, { reaction }]: [number, Chaser]): boolean =>
  reaction.part!.clip.play(0, 1, LANDS + 3.3 - reaction.at).to === "ball_up";
const metres = ({ x, z }: Seat): number => Math.hypot(x - spot[0], z - spot[2]);

// Thousands of seats and people take a while on a busy build machine.
vi.setConfig({ testTimeout: 300_000 });

describe("a ball into the seats", () => {
  it("lands in the hands of a real seat, and only where there are seats", () => {
    expect(buildSeats().some(({ x, z }) => x === spot[0] && z === spot[2])).toBe(true);
    expect(handsNear(0, -30)).toBeNull();
  });

  it("gets only the people around it to their feet", () => {
    expect(plan.size).toBeGreaterThan(8);
    expect(plan.size).toBeLessThan(90);
    for (const i of plan.keys()) expect(metres(people[i]!.seat)).toBeLessThan(3.5);
  });

  it("returns everyone to their seat", () => {
    for (const { shift } of plan.values()) {
      expect(Math.abs(shift(LANDS - 3))).toBe(0);
      expect(Math.abs(shift(LANDS + 13))).toBe(0);
    }
  });

  it("keeps a full row planted around an occupied landing and an empty seat", () => {
    const seat = { ...people[0]!.seat, y: 0, z: 0, yaw: 0 };
    for (const places of [
      [-2, -1, 0, 1, 2],
      [-2, -1, 1, 2],
    ]) {
      const row = places.map((place) => ({ seat: { ...seat, x: place * SEAT_WIDTH, place } }));
      const chasers = planScramble(row, {
        spot: [0, 1.5, 0],
        lands: LANDS,
        starts: LANDS - NOTICE,
        seed: 77,
      });
      expect(chasers.size).toBe(row.length);
      for (const { shift } of chasers.values())
        for (const dt of [-NOTICE, -0.5, 0, 1.6, 3, 5.4])
          expect(Math.abs(shift(LANDS + dt))).toBe(0);
    }
  });

  it("leaves room for one person to stoop for a loose ball", () => {
    const diving = new Set<number>();
    for (const [i, { reaction }] of surprise)
      for (let t = LANDS; t < LANDS + 3; t += 1 / 30)
        if (reaction.part!.clip.play(0, 1, t - LANDS).from.startsWith("stoop")) diving.add(i);
    expect([...diving]).toEqual([1]);

    // Directly ahead, even someone sitting still can be hit by a stoop.
    const front = { ...clearRow[1]!.seat, row: clearRow[1]!.seat.row - 1, z: 0.84, y: -0.305 };
    const packed = planScramble([...clearRow, { seat: front }], {
      spot: [0, 1.5, 0],
      lands: LANDS,
      starts: LANDS,
      seed: 77,
      mayJoin: (seat) => seat !== front,
    });
    for (let t = LANDS; t < LANDS + 3; t += 1 / 30)
      expect(packed.get(1)!.reaction.part!.clip.play(0, 1, t - LANDS).from).not.toMatch(/^stoop/);
  });

  it("keeps people in one row in order as they crowd together, and nobody jumps", () => {
    const placed = (i: number, time: number): number => {
      const { seat } = people[i]!;
      const along = seat.x * Math.cos(seat.yaw) - seat.z * Math.sin(seat.yaw);
      return along + plan.get(i)!.shift(time);
    };
    const chasers = [...plan.keys()];
    for (let time = LANDS - 2; time < LANDS + 10; time += 0.1) {
      for (const i of chasers) {
        expect(Math.abs(placed(i, time + 1 / 30) - placed(i, time))).toBeLessThan(0.1);
        const next = chasers.find(
          (k) =>
            people[k]!.seat.section === people[i]!.seat.section &&
            people[k]!.seat.row === people[i]!.seat.row &&
            people[k]!.seat.place === people[i]!.seat.place + 1,
        );
        if (next === undefined) continue;
        const [before, after] = [i, next].map((k) => placed(k, LANDS - 5));
        const gap = (placed(next, time) - placed(i, time)) * Math.sign(after! - before!);
        expect(gap).toBeGreaterThan(0.2);
      }
    }
  });

  it("does not award a ball to someone too far away, above it or across an aisle", () => {
    const seat = { ...people[0]!.seat, x: 0, y: 0, z: 0, yaw: 0 };
    const catches = (x: number, y: number, z: number) => {
      const attempt = planScramble([{ seat }], {
        spot: [x, y, z],
        lands: LANDS,
        starts: LANDS - NOTICE,
        seed: 77,
      });
      return [...attempt].some(holdsBall);
    };
    expect(catches(2.4, 1.5, 0)).toBe(false);
    expect(catches(0, 3, 0)).toBe(false);
    expect(catches(0, 1.5, 1.5)).toBe(false);
    expect(catches(1.2, 1.5, 0)).toBe(true);
  });

  it("can reach along a row past an empty seat when the nearest fan is in another row", () => {
    const seat = { ...people[0]!.seat, x: 0, y: 0, z: 0, yaw: 0 };
    const guests = [
      { seat: { ...seat, z: 0.9, row: seat.row + 1 } },
      { seat: { ...seat, x: 1.1 } },
    ];
    const attempt = planScramble(guests, {
      spot: [0, 1.5, 0],
      lands: LANDS,
      starts: LANDS,
      seed: 77,
    });
    const holding = [...attempt].filter(holdsBall);
    expect(attempt.get(1)!.shift(LANDS + 0.8)).toBeCloseTo(0);
    expect(attempt.get(1)!.shift(LANDS + 2.2)).toBeCloseTo(-1.1);
    expect(Math.abs(attempt.get(1)!.shift(LANDS + 5.4))).toBe(0);
    expect(holding.map(([i]) => i)).toEqual([1]);
  });

  it("gives the ball to somebody even where few seats are taken", () => {
    const few = people.filter((_, i) => i % 9 === 0);
    const chasers = planScramble(few, { spot, lands: LANDS, starts: LANDS - NOTICE, seed: 5 });
    const holding = [...chasers].filter(holdsBall);
    expect(holding).toHaveLength(1);
  });
});
