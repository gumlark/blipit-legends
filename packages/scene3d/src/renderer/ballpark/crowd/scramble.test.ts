import { describe, expect, it, vi } from "vitest";

import { buildSeats, handsNear, type Seat, SEAT_WIDTH } from "../stands";
import { behave } from "./behavior";
import { NOTICE, planScramble } from "./scramble";

const people = buildSeats()
  .filter((_, i) => i % 5 !== 0)
  .map((seat) => ({ seat }));
const mind = { supports: 1, energy: 0.6, party: 3, friend: 0 } as const;
const spot = handsNear(44, -14)!;
const LANDS = 12;
const plan = planScramble(people, { spot, lands: LANDS, starts: LANDS - NOTICE, seed: 77 });
const clearRow = [-1, 0, 1].map((place) => ({
  seat: { ...people[0]!.seat, x: place * SEAT_WIDTH, y: 0, z: 0, yaw: 0, place },
}));
const surprise = planScramble(clearRow, {
  spot: [0, 1.5, 0],
  lands: LANDS,
  starts: LANDS,
  seed: 77,
});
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

  it("has everyone up before it lands and back in their own seat afterwards", () => {
    for (const [i, { reaction, shift }] of plan) {
      const upAt = behave(mind, i, LANDS, [reaction]);
      expect(upAt.to.startsWith("sit")).toBe(false);
      expect(Math.abs(shift(LANDS - 3))).toBe(0);
      expect(Math.abs(shift(LANDS + 13))).toBe(0);
      expect(behave(mind, i, LANDS + 13, [reaction]).to.startsWith("sit")).toBe(true);
    }
  });

  it("leaves exactly one fan holding the ball", () => {
    const holding = [...plan].filter(
      ([i, { reaction }]) => behave(mind, i, LANDS + 3.3, [reaction]).to === "ball_up",
    );
    expect(holding).toHaveLength(1);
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
        if (behave(mind, i, t, [reaction]).from.startsWith("stoop")) diving.add(i);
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
      expect(behave(mind, 1, t, [packed.get(1)!.reaction]).from).not.toMatch(/^stoop/);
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

  it("moves from one pose to the next without a jump, whoever gets the ball", () => {
    for (const [seed, warning] of [
      [77, 1],
      [78, 1],
      [79, 1],
      [80, 1],
      [77, 0],
    ] as const) {
      // A packed front row would suppress the late stoop we need to sample.
      const chasers =
        warning === 0
          ? surprise
          : planScramble(people, { spot, lands: LANDS, starts: LANDS - warning, seed });
      for (const [i, { reaction }] of chasers) {
        const weights = (time: number): Record<string, number> => {
          const { from, to, mix } = behave(mind, i, time, [reaction]);
          return from === to ? { [to]: 1 } : { [from]: 1 - mix, [to]: mix };
        };
        let before = weights(LANDS - 1);
        for (let time = LANDS - 1; time < LANDS + 12; time += 1 / 60) {
          const now = weights(time);
          for (const pose of Object.keys({ ...before, ...now })) {
            if (pose.startsWith("sit")) continue;
            const jump = Math.abs((now[pose] ?? 0) - (before[pose] ?? 0));
            expect(jump, `${seed}: ${i} ${pose} at ${time.toFixed(2)}`).toBeLessThan(0.3);
          }
          before = now;
        }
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
      return [...attempt].some(
        ([i, { reaction }]) => behave(mind, i, LANDS + 3.3, [reaction]).to === "ball_up",
      );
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
    const holding = [...attempt].filter(
      ([i, { reaction }]) => behave(mind, i, LANDS + 3.3, [reaction]).to === "ball_up",
    );
    expect(attempt.get(1)!.shift(LANDS + 0.8)).toBeCloseTo(0);
    expect(attempt.get(1)!.shift(LANDS + 2.2)).toBeCloseTo(-1.1);
    expect(Math.abs(attempt.get(1)!.shift(LANDS + 5.4))).toBe(0);
    expect(holding.map(([i]) => i)).toEqual([1]);
  });

  it("gives the ball to somebody even where few seats are taken", () => {
    const few = people.filter((_, i) => i % 9 === 0);
    const chasers = planScramble(few, { spot, lands: LANDS, starts: LANDS - NOTICE, seed: 5 });
    const holding = [...chasers].filter(
      ([i, { reaction }]) => behave(mind, i, LANDS + 3.3, [reaction]).to === "ball_up",
    );
    expect(holding).toHaveLength(1);
  });
});
