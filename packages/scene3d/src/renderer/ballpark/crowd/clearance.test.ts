import { describe, expect, it } from "vitest";

import { buildSeats, type Seat } from "../stands";
import { blocks, leftAlone, mayScramble } from "./clearance";

/** The rules for leaving seats empty, in one section of the park. */
const seats = buildSeats().filter((seat) => seat.section === 0);
const spotOf = ({ x, y, z }: Seat): [number, number, number] => [x, y, z];

/** Seats by where they are, to find those round a spot without looking at all of them. */
const around = (() => {
  const key = (x: number, z: number): string => `${Math.floor(x / 3)},${Math.floor(z / 3)}`;
  const grid = new Map<string, Seat[]>();
  for (const seat of seats) {
    const at = key(seat.x, seat.z);
    grid.set(at, [...(grid.get(at) ?? []), seat]);
  }
  return (seat: Seat): Seat[] =>
    [-3, 0, 3].flatMap((a) =>
      [-3, 0, 3].flatMap((b) => grid.get(key(seat.x + a, seat.z + b)) ?? []),
    );
})();

describe("who makes room for a viewer", () => {
  it("leaves nobody talking to, or holding, a friend who is not there", () => {
    const people = [1, 1, 2, 2, 2, 3].map((party) => ({ party }));
    expect([...leftAlone(people, new Set([3]))].sort()).toEqual([2, 4]);
    expect([...leftAlone(people, new Set([1, 2]))].sort()).toEqual([0, 3]);
    expect(leftAlone(people, new Set()).size).toBe(0);
  });

  it("empties the seat itself, and leaves at most a small gap round it", () => {
    let [most, all] = [0, 0];
    for (const seat of seats) {
      const gone = around(seat).filter((other) => blocks(other, spotOf(seat)));
      expect(gone).toContain(seat);
      most = Math.max(most, gone.length);
      all += gone.length;
    }
    // Their own, those beside and behind, and the few between them and the game.
    expect(all / seats.length).toBeLessThan(16);
    expect(most).toBeLessThan(26);
  });

  it("lets nobody next to them join a scramble for the ball", () => {
    const [seat] = seats as [Seat];
    const joining = around(seat).filter((other) => mayScramble(other, spotOf(seat)));
    expect(joining.length).toBeGreaterThan(0);
    // People squeeze up to 1.3 m along their row.
    for (const { x, z } of joining)
      expect(Math.hypot(x - seat.x, z - seat.z)).toBeGreaterThan(1.3 + 0.9);
  });
});
