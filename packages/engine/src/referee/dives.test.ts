import { describe, expect, it } from "vitest";

import type { FielderNow, Weather } from "../contract";
import { groundFielder, roomAt, skidFielder } from "../physics";

const defender = (): FielderNow => ({
  id: "SS",
  spot: "SS",
  speed: 7.5,
  arm: 34,
  vx: 5.5,
  vz: 0,
  x: 0,
  z: -36,
  lunge: null,
  busyUntil: 0,
  ran: 5,
});

describe("going to ground with a batted ball", () => {
  it("keeps momentum after an empty dive, changing skid distance with the surface", () => {
    const skid = (weather: Weather) => {
      const f = defender();
      f.z = -80;
      const { stand } = groundFielder(f, 0, weather);
      for (let i = 1; i < stand; i++) {
        const before = f.vx;
        skidFielder(f, weather);
        expect(f.vx).toBeLessThanOrEqual(before);
      }
      expect(f.vx).toBe(0);
      return f.x;
    };
    const dry: Weather = { celsius: 20, wind: [0, 0] };
    expect(skid({ ...dry, wetness: 1 })).toBeGreaterThan(skid(dry));
    expect(skid(dry)).toBeGreaterThan(1);
    expect(skid({ ...dry, park: { turf: "synthetic" } })).toBeLessThan(skid(dry));
  });

  it("stops at the wall instead of sliding through it", () => {
    const park = {
      fence: [
        [-45, 70, 3],
        [45, 70, 3],
      ],
    } as const;
    const f = { ...defender(), x: 0, z: -69.65, vz: -7, vx: 0 };
    for (let i = 0; i < 20; i++) skidFielder(f, { wind: [0, 0], celsius: 20, park });
    expect(roomAt([f.x, f.z], park)).toBeGreaterThan(0);
    expect(f.vz).toBe(0);
  });
});
