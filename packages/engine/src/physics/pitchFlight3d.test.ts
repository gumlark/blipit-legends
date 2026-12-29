import { describe, expect, it } from "vitest";

import type { PitchFlight, PitchKind, Ratings } from "../contract";
import { PI } from "../math";
import { diceFor } from "../random";
import type { Vector } from "./batPhysics";
import { add, dot, measured, RADIUS } from "./impact";
import { throwPitch } from "./pitch";
import { acceleration, airAt, pitchAtPlate, plate, zoneOffset } from "./pitchFlight3d";
import { armSlot, pitchStyle } from "./pitchStyle";
import { isStrike, umpireSeesStrike } from "./umpire";

const right = { throws: "R", movement: 0 } as const;
const zero = { x: 0, y: 0, z: 0 };
const length = (v: Vector) => Math.sqrt(dot(v, v));
const flight = (kind: PitchKind, speed: number, x = 0, y = 0): PitchFlight => ({
  kind,
  speed,
  spot: { x, y },
  seen: { x: 0, y: 0 },
  arrives: 17 / speed,
});

// Engine speeds (m/s), then June 13–15 Statcast RPM and movement (inches).
const samples = [
  ["fastball", 42.3, 2317, -7.76, 15.8],
  ["sinker", 41.8, 2195, -15.44, 7.19],
  ["cutter", 40, 2387, 2, 8.18],
  ["slider", 38.2, 2431, 4.3, 1.59],
  ["curveball", 35.9, 2584, 9.06, -10.89],
  ["changeup", 38.4, 1768, -14.76, 4.54],
  ["splitter", 38.8, 1359, -10.7, 2.78],
] as const;

/** An independent short-time march, including a no-spin companion to measure induced break. */
const follow = (p: ReturnType<typeof pitchAtPlate>, spin: Vector, depth: number) => {
  let point = p.release;
  let velocity = p.releaseVelocity;
  let seconds = 0;
  const air = { densityFactor: airAt(22.2), windX: 0, windZ: 0, spin };
  for (let step = 0; step < 1600 && point.z < depth - 1e-10; step++) {
    const dt = Math.min((depth - point.z) / velocity.z, 0.0005);
    const a = acceleration(velocity, point.y, air);
    point = add(point, add(velocity, a, dt / 2), dt);
    velocity = add(velocity, a, dt);
    seconds += dt;
  }
  return { point, velocity, seconds };
};

describe("individual delivery", () => {
  const base: Ratings = {
    power: 0,
    contact: 0,
    stamina: 0,
    velocity: 0,
    control: 0,
    movement: 0,
    speed: 0,
    fielding: 0,
  };

  it.each(samples)(
    "%s keeps the pitcher's signature through changes of game and a save",
    (kind) => {
      const plan = { kind, target: { x: 0.2, y: 0.1 } };
      const hand = { ...right, pitcherId: "starter-7" };
      const rival = { ...right, pitcherId: "starter-8" };
      const pitch = (seed: number, pitcherId?: string) =>
        throwPitch(
          plan,
          { pitcherId, pitcher: base, batter: base, sameSide: false, fresh: 1 },
          diceFor(seed, 4),
        );
      const first = pitch(51, hand.pitcherId);
      const second = pitch(12, hand.pitcherId);
      const other = pitch(51, rival.pitcherId);
      expect(first.spot).toEqual(other.spot);
      expect(first.speed).not.toEqual(other.speed);
      expect(first.speed - pitch(51).speed).toBeCloseTo(second.speed - pitch(12).speed, 2);
      const original = pitchAtPlate(first, hand, diceFor(51, 4));
      const different = pitchAtPlate(other, rival, diceFor(51, 4));
      expect(original.release).not.toEqual(different.release);
      const axis = (v: Vector) =>
        measured({ x: v.x / length(v), y: v.y / length(v), z: v.z / length(v) });
      expect(axis(original.spin)).not.toEqual(axis(different.spin));
      expect(length(original.spin)).not.toBeCloseTo(length(different.spin), 2);
      const nominal = pitchAtPlate(first, hand);
      const next = pitchAtPlate(second, hand);
      expect(next.release).toEqual(nominal.release);
      expect(length(next.spin)).toBeCloseTo(length(nominal.spin), 9);
      const mirrored = pitchAtPlate(
        { ...first, spot: { ...first.spot, x: -first.spot.x } },
        { ...hand, throws: "L" },
        diceFor(51, 4),
      );
      expect(mirrored.release).toEqual({ ...original.release, x: -original.release.x });
      expect(mirrored.spin).toEqual({
        x: original.spin.x,
        y: -original.spin.y,
        z: -original.spin.z,
      });
      expect(mirrored.arrives).toBe(original.arrives);
      const saved: PitchFlight = JSON.parse(
        JSON.stringify({
          ...first,
          release: measured(original.release),
          spin: measured(original.spin),
        }),
      );
      // Even a remapped id or a later edit must not retroactively change a throw.
      expect(
        pitchAtPlate(saved, { ...rival, heightCm: 202, movement: 18 }, diceFor(12, 4)),
      ).toEqual(original);
    },
  );

  it("shares an arm slot across grips but varies speed and spin by pitch type", () => {
    const grips = samples.map(([kind]) => pitchStyle("starter-7", kind));
    for (const key of ["x", "height", "extension"] as const)
      expect(new Set(grips.map((g) => g[key])).size).toBe(1);
    for (const key of ["mph", "rpm", "run", "rise"] as const)
      expect(new Set(grips.map((g) => g[key])).size).toBe(samples.length);
  });

  it("has bounded between-pitcher spread distinct from the small scatter on each throw", () => {
    const spread = (values: number[]) => {
      const mean = values.reduce((s, n) => s + n, 0) / values.length;
      return Math.sqrt(
        values.reduce((s, n) => s + (n - mean) * (n - mean), 0) / (values.length - 1),
      );
    };
    const throws = (same: boolean) =>
      Array.from({ length: 384 }, (_, i) => {
        const p = pitchAtPlate(
          flight("fastball", 42.3),
          { ...right, pitcherId: same ? "starter-7" : "starter-" + i },
          same ? diceFor(82, i) : undefined,
        );
        return [p.release.x, p.release.y, p.release.z, (length(p.spin) * 30) / PI];
      });
    const one = throws(true);
    const many = throws(false);
    for (const [i, expected] of [0.682 * 0.3048, 0.529 * 0.3048, 0.408 * 0.3048, 138].entries()) {
      const between = spread(many.map((p) => p[i]!));
      expect(between / expected).toBeGreaterThan(0.8);
      expect(between / expected).toBeLessThan(1.15);
      expect(between).toBeGreaterThan(spread(one.map((p) => p[i]!)));
    }
    const speed = many.map((_, i) => pitchStyle("starter-" + i, "fastball").mph);
    expect(Math.max(...speed.map(Math.abs))).toBeLessThanOrEqual(2 * 1.738);
    expect(spread(speed)).toBeGreaterThan(1.48);
    expect(spread(speed)).toBeLessThan(1.95);
  });
});

describe("physical delivery", () => {
  it.each(samples)(
    "%s matches measured movement, release speed and spin",
    (kind, speed, rpm, run, rise) => {
      const p = pitchAtPlate(flight(kind, speed), right);
      expect(length(p.releaseVelocity)).toBeCloseTo(speed, 9);
      expect((length(p.spin) * 30) / PI).toBeCloseTo(rpm, 7);
      expect(length(p.velocity) / speed).toBeGreaterThan(0.9);
      expect(length(p.velocity) / speed).toBeLessThan(0.93);
      expect(p.velocity.y).toBeLessThan(0);
      expect(p.crosses - p.arrives).toBeGreaterThan(0.006);
      expect(p.crosses - p.arrives).toBeLessThan(0.01);
      const reference = follow(p, p.spin, -0.5);
      expect(length(add(reference.point, p.position, -1))).toBeLessThan(0.001);
      expect(length(add(reference.velocity, p.velocity, -1))).toBeLessThan(0.01);
      expect(Math.abs(reference.seconds - p.arrives)).toBeLessThan(0.0001);
      // 2025 tracking ends at the front edge. Use that plane only for this comparison.
      const front = -17 * 0.0254;
      const change = add(follow(p, p.spin, front).point, follow(p, zero, front).point, -1);
      expect(Math.abs(change.x / 0.0254 - run)).toBeLessThan(1);
      expect(Math.abs(change.y / 0.0254 - rise)).toBeLessThan(1);
    },
  );

  it.each(samples)("%s mirrors hand, aim, wind and axial spin", (kind, speed) => {
    const r = pitchAtPlate(flight(kind, speed, 0.82, 0.65), {
      ...right,
      weather: { wind: [4, 2], celsius: 18 },
    });
    const l = pitchAtPlate(flight(kind, speed, -0.82, 0.65), {
      throws: "L",
      movement: 0,
      weather: { wind: [-4, 2], celsius: 18 },
    });
    for (const key of ["release", "releaseVelocity", "position", "velocity", "crossing"] as const) {
      expect(l[key]).toEqual({ ...r[key], x: -r[key].x });
    }
    expect(l.spin).toEqual({ x: r.spin.x, y: -r.spin.y, z: -r.spin.z });
    expect(l.arrives).toBe(r.arrives);
    expect(l.outsideBy).toBe(r.outsideBy);
  });

  it("preserves the same sampled miss through replay even if perception or estimated timing changes", () => {
    const raw = flight("splitter", 38.8, -0.8, 0.4);
    const p = pitchAtPlate(raw, right);
    expect(pitchAtPlate({ ...raw, arrives: p.arrives, seen: { x: 2, y: -1 } }, right)).toEqual(p);
    expect(pitchAtPlate(raw, right)).toEqual(p);
    expect(raw).toEqual(flight("splitter", 38.8, -0.8, 0.4));
  });

  it("uses the same measured ball in the swing and umpire after a save", () => {
    const raw = flight("slider", 38.2, 0.15, 0.4);
    const original = pitchAtPlate(raw, right, diceFor(49, 7));
    expect(pitchAtPlate(raw, right, diceFor(49, 7))).toEqual(original);
    const restored: PitchFlight = JSON.parse(
      JSON.stringify({
        ...raw,
        release: measured(original.release),
        spin: measured(original.spin),
        arrives: original.arrives,
      }),
    );
    expect(pitchAtPlate(restored, right)).toEqual(original);
    expect(pitchAtPlate(restored, right, diceFor(12, 5))).toEqual(original);
    const another = pitchAtPlate(raw, right, diceFor(49, 8));
    expect(another.release).not.toEqual(original.release);
    expect(another.spin).not.toEqual(original.spin);
    expect(another.velocity).not.toEqual(original.velocity);
    expect(another.position).toEqual(original.position);
    expect(length(another.releaseVelocity)).toBeCloseTo(raw.speed, 9);
    const mirror = pitchAtPlate(
      flight("slider", 38.2, -0.15, 0.4),
      { throws: "L", movement: 0 },
      diceFor(49, 7),
    );
    expect(mirror.release).toEqual({ ...original.release, x: -original.release.x });
    expect(mirror.arrives).toBe(original.arrives);
    expect(mirror.outsideBy).toBe(original.outsideBy);
  });

  it("reproduces pooled within-pitcher spread and the measured direction of covariance", () => {
    const sample = Array.from({ length: 1200 }, (_, i) => {
      const d = diceFor(819, i);
      const p = pitchAtPlate(flight("fastball", 42.3), right, d);
      return [p.release.x, p.release.y, p.release.z, (length(p.spin) * 30) / PI, d.normal("speed")];
    });
    const mean = (i: number) => sample.reduce((s, v) => s + v[i]!, 0) / sample.length;
    const covariance = (i: number, j: number) => {
      const a = mean(i),
        b = mean(j);
      return sample.reduce((s, v) => s + (v[i]! - a) * (v[j]! - b), 0) / (sample.length - 1);
    };
    const sd = (i: number) => Math.sqrt(covariance(i, i));
    const correlation = (i: number, j: number) => covariance(i, j) / (sd(i) * sd(j));
    for (const [i, target] of [0.0413, 0.0231, 0.0389, 80.97].entries())
      expect(Math.abs(sd(i) / target - 1)).toBeLessThan(0.1);
    expect(Math.abs(correlation(0, 1) - 0.309)).toBeLessThan(0.1);
    expect(Math.abs(correlation(1, 2) + 0.279)).toBeLessThan(0.1);
    expect(Math.abs(correlation(3, 4) - 0.263)).toBeLessThan(0.1);
  });

  it("responds to release size, movement, wind and temperature", () => {
    const raw = flight("fastball", 42.3);
    const small = pitchAtPlate(raw, { ...right, heightCm: 165 });
    const tall = pitchAtPlate(raw, { ...right, heightCm: 203 });
    expect(tall.release.z).toBeGreaterThan(small.release.z);
    expect(tall.release.y).toBeGreaterThan(small.release.y);
    expect(tall.arrives).toBeLessThan(small.arrives);
    const hard = pitchAtPlate(raw, { ...right, movement: 20 });
    const soft = pitchAtPlate(raw, { ...right, movement: -20 });
    expect(hard.velocity.y).toBeGreaterThan(soft.velocity.y);
    expect(length(hard.spin)).toBeGreaterThan(length(soft.spin));
    const pitch = (celsius: number, z: number) =>
      pitchAtPlate(raw, { ...right, weather: { celsius, wind: [0, z] } });
    expect(pitch(35, 0).arrives).toBeLessThan(pitch(0, 0).arrives);
    expect(pitch(20, 8).velocity.z).toBeGreaterThan(pitch(20, -8).velocity.z);
    expect(
      acceleration(zero, 1, { densityFactor: airAt(20), spin: zero, windX: 0, windZ: 0 }),
    ).toMatchObject({ y: -9.81 });
  });

  it("stays finite across off-target throws and the rating range", () => {
    for (const [kind, speed] of samples)
      for (const size of [160, 210])
        for (const movement of [-20, 20])
          for (const x of [-3, 3])
            for (const y of [-3, 3]) {
              const p = pitchAtPlate(flight(kind, speed + movement * 0.15, x, y), {
                ...right,
                movement,
                heightCm: size,
                batterHeightCm: 370 - size,
                weather: { wind: [-8, 6], celsius: 10 + movement },
              });
              expect(p.arrives).toBeGreaterThan(0.3);
              expect(p.arrives).toBeLessThan(0.6);
              expect(p.position.y).toBeGreaterThanOrEqual(2 * RADIUS);
              expect(p.outsideBy).toBeGreaterThan(1);
              expect(p.crossing.z).toBeCloseTo(-0.2159, 10);
              expect(p.velocity.z).toBeGreaterThan(27);
            }
  });
});

describe("physical strike zone", () => {
  it.each([165, 183, 205])(
    "touches the rectangle for a %i cm batter, including rounded corners",
    (h) => {
      for (const sign of [-1, 1]) {
        expect(zoneOffset(plate({ x: sign, y: 0 }, h), h)).toBe(0);
        expect(zoneOffset(plate({ x: 0, y: sign }, h), h)).toBe(0);
        expect(zoneOffset(plate({ x: sign, y: sign }, h), h)).toBeGreaterThan(0);
        const point = {
          x: sign * (0.2159 + 0.6 * RADIUS),
          y: 0.00535 * h + 0.8 * RADIUS,
          z: -0.2159,
        };
        expect(zoneOffset(point, h)).toBe(0);
        expect(zoneOffset({ ...point, y: point.y - 1e-6 }, h)).toBeLessThan(0);
        expect(zoneOffset({ ...point, y: point.y + 1e-6 }, h)).toBeGreaterThan(0);
      }
    },
  );

  it("tests the same physical height against each batter, and lets a curve enter or leave by mid-plate", () => {
    const point = { x: 0, y: 1, z: -0.2159 };
    expect(zoneOffset(point, 165)).toBeGreaterThan(0);
    expect(zoneOffset(point, 205)).toBeLessThan(0);
    expect(pitchAtPlate(flight("curveball", 35.9, 0, 1.04), right).outsideBy).toBeLessThan(0);
    expect(pitchAtPlate(flight("curveball", 35.9, 0, -0.96), right).outsideBy).toBeGreaterThan(0);
  });

  it("preserves command and umpire variation without another lost-pitch draw", () => {
    const base: Ratings = {
      power: 0,
      contact: 0,
      stamina: 0,
      velocity: 0,
      control: 0,
      movement: 0,
      speed: 0,
      fielding: 0,
    };
    const trials = (control: number) => {
      let strikes = 0,
        errors = 0,
        close = 0,
        ordinary = 0,
        lower = 0,
        higher = 0,
        perfectErrors = 0,
        wide = 0,
        tight = 0;
      for (let i = 0; i < 1400; i++) {
        const dice = diceFor(73, i);
        const kind = samples[i % samples.length]![0];
        const raw = throwPitch(
          { kind, target: { x: 0, y: 0 } },
          { pitcher: { ...base, control }, batter: base, sameSide: false, fresh: 1 },
          dice,
        );
        const { outsideBy } = pitchAtPlate(
          raw,
          {
            throws: i % 2 ? "R" : "L",
            movement: 0,
            batterHeightCm: i % 3 === 0 ? 165 : 200,
          },
          dice,
        );
        const truth = outsideBy <= 0;
        if (truth) strikes++;
        if (truth !== umpireSeesStrike(raw.spot, { missRate: 0, zone: "average" }, dice, outsideBy))
          perfectErrors++;
        if (truth !== umpireSeesStrike(raw.spot, undefined, dice, outsideBy)) {
          errors++;
          if (Math.abs(outsideBy) < 0.25) close++;
        }
        if (isStrike(raw.spot) !== umpireSeesStrike(raw.spot, undefined, dice)) ordinary++;
        if (
          truth !== umpireSeesStrike(raw.spot, { missRate: 50, zone: "average" }, dice, outsideBy)
        )
          lower++;
        if (
          truth !== umpireSeesStrike(raw.spot, { missRate: 90, zone: "average" }, dice, outsideBy)
        )
          higher++;
        if (umpireSeesStrike(raw.spot, { missRate: 70, zone: "wide" }, dice, outsideBy)) wide++;
        if (umpireSeesStrike(raw.spot, { missRate: 70, zone: "tight" }, dice, outsideBy)) tight++;
      }
      expect(perfectErrors).toBe(0);
      expect(close / errors).toBeGreaterThan(0.9);
      expect(lower).toBeLessThan(errors);
      expect(higher).toBeGreaterThan(errors);
      expect(Math.abs(errors - ordinary) / 1400).toBeLessThan(0.03);
      expect(errors / 1400).toBeGreaterThan(0.04);
      expect(errors / 1400).toBeLessThan(0.11);
      expect(wide).toBeGreaterThan(tight);
      return strikes / 1400;
    };
    const average = trials(0);
    expect(average).toBeGreaterThan(0.72);
    expect(average).toBeLessThan(0.84);
    expect(trials(-20)).toBeLessThan(average);
    expect(trials(20)).toBeGreaterThan(average);
  });
});

it("shows a pitcher's arm as high as he lets go of the ball", () => {
  const ids = Array.from({ length: 500 }, (_, i) => `arm-${i}`);
  const slots = ids.map(armSlot);
  ids.forEach((id, i) =>
    expect(pitchStyle(id, i % 2 ? "slider" : "fastball").height).toBeCloseTo(1.058 * slots[i]!, 9),
  );
  expect(Math.min(...slots)).toBeLessThan(-0.9);
  expect(Math.max(...slots)).toBeGreaterThan(0.9);
});
