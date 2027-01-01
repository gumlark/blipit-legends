import { buildSeats, handsNear, SEAT_WIDTH } from "../stands";
import { NOTICE, planScramble } from "./scramble";

export const people = buildSeats()
  .filter((_, i) => i % 5 !== 0)
  .map((seat) => ({ seat }));
export const spot = handsNear(44, -14)!;
export const LANDS = 12;
export const plan = planScramble(people, { spot, lands: LANDS, starts: LANDS - NOTICE, seed: 77 });
export const clearRow = [-1, 0, 1].map((place) => ({
  seat: { ...people[0]!.seat, x: place * SEAT_WIDTH, y: 0, z: 0, yaw: 0, place },
}));
export const surprise = planScramble(clearRow, {
  spot: [0, 1.5, 0],
  lands: LANDS,
  starts: LANDS,
  seed: 77,
});
