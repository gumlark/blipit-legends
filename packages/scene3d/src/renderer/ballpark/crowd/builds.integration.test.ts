import { describe, expect, it, vi } from "vitest";

import { bodyAt, BUILDS, PART, type Point, readLibrary } from "./posing.testHelper";

vi.setConfig({ testTimeout: 300_000 });

const libraries = [await readLibrary(), await readLibrary("neighbours")];
const everyone = libraries.flatMap((library) =>
  library.bodies.map((body, i) => ({ library, body, i })),
);

/** Each body is built and posed once, however many of the checks below look at it. */
type Model = ReturnType<typeof bodyAt>;
const models = new Map<unknown, Map<string, Model>>();
const modelOf: typeof bodyAt = (library, i, level, build) => {
  const known = models.get(library.bodies[i]) ?? new Map<string, Model>();
  models.set(library.bodies[i], known);
  const key = `${level} ${JSON.stringify(build)}`;
  let model = known.get(key);
  if (!model) {
    const made = bodyAt(library, i, level, build);
    const posed = new Map<string, ReturnType<Model["pose"]>>();
    model = {
      ...made,
      pose: (name) => {
        const at = posed.get(name) ?? made.pose(name);
        posed.set(name, at);
        return at;
      },
    };
    known.set(key, model);
  }
  return model;
};

type Triangle = readonly [number, number, number];
/** How far forward the cloth that faces forward reaches at this height and distance from the middle. */
const foremost = (
  at: readonly Point[],
  cloth: readonly Triangle[],
  [x, y]: readonly number[],
  edge = 0.02,
) => {
  let most = -Infinity;
  for (const [a, b, c] of cloth) {
    const [p, q, r] = [at[a]!, at[b]!, at[c]!];
    const area = (q[0] - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (q[1] - p[1]);
    if (area < 1e-7) continue;
    const v = ((x! - p[0]) * (r[1] - p[1]) - (r[0] - p[0]) * (y! - p[1])) / area;
    const w = ((q[0] - p[0]) * (y! - p[1]) - (x! - p[0]) * (q[1] - p[1])) / area;
    // The triangles round a point itself, which touch it with an edge, don't count.
    if (v < edge || w < edge || v + w > 1 - edge) continue;
    most = Math.max(most, p[2] + v * (q[2] - p[2]) + w * (r[2] - p[2]));
  }
  return most;
};

describe("a heavier and a slimmer body", () => {
  /** Widest and farthest forward at these heights, as shares of how tall the person is. */
  const measure = (
    at: readonly Point[],
    on: readonly boolean[],
    stature: number,
    [low, high]: readonly [number, number],
  ) => {
    // prettier-ignore
    const near = at.filter(([, y], k) => on[k]! && y > low * stature && y < high * stature);
    const x = near.map((p) => p[0]);
    return {
      wide: Math.max(...x) - Math.min(...x),
      front: Math.max(...near.map((p) => p[2])),
      back: Math.min(...near.map((p) => p[2])),
    };
  };
  /** Round the belt; the simplest bodies have few points, so theirs are looked for farther. */
  const beltAt = (level: number) => (level ? ([0.5, 0.72] as const) : ([0.57, 0.65] as const));

  it.each([0, 1, 2, 3])("differs in width and depth, but not at the back, at level %i", (level) => {
    for (const { library, body, i } of everyone) {
      if (level >= body.levels.length) continue;
      const [slim, plain, heavy] = (["slim", "photographed", "heavy"] as const).map((build) => {
        const model = modelOf(library, i, level, BUILDS[build]);
        // Without arms, which hang beside the waist.
        const trunk = model.bone.map((b, k) => b < 7 && model.part[k] === PART.body);
        return measure(model.pose("stand"), trunk, body.stature, beltAt(level));
      }) as [ReturnType<typeof measure>, ReturnType<typeof measure>, ReturnType<typeof measure>];
      const who = `${body.name}, level ${level}`;
      expect(heavy.wide / plain.wide, who).toBeGreaterThan(level ? 1.08 : 1.12);
      expect(heavy.wide / plain.wide, who).toBeLessThan(1.45);
      expect(slim.wide / plain.wide, who).toBeLessThan(0.93);
      expect(slim.wide / plain.wide, who).toBeGreaterThan(0.7);
      // The simplest bodies may have no point there at all.
      if (level < 2) expect(heavy.front - plain.front, who).toBeGreaterThan(0.02);
      expect(heavy.front - plain.front, who).toBeLessThan(0.15);
      expect(heavy.back, who).toBeGreaterThan(plain.back - 0.02);
    }
  });

  it("keeps a shirt under the jacket that covers it", () => {
    let [covered, out] = [0, 0];
    for (const { library, body, i } of everyone)
      body.levels.slice(0, 2).forEach((g, level) => {
        const slim = modelOf(library, i, level).rest;
        const heavy = modelOf(library, i, level, BUILDS.heavy).built;
        const index = g.index!.array;
        const { part } = modelOf(library, i, level);
        const atBelt = ([x, y]: Point): boolean => y > 0.5 * body.stature && y < 0.72 * body.stature && Math.abs(x) < 0.15; // prettier-ignore
        const cloth: Triangle[] = [];
        for (let t = 0; t < index.length; t += 3) {
          const corners = [index[t]!, index[t + 1]!, index[t + 2]!] as [number, number, number];
          if (part[corners[0]] === PART.body && corners.some((k) => atBelt(slim[k]!))) cloth.push(corners); // prettier-ignore
        }
        slim.forEach((p, k) => {
          if (part[k] !== PART.body || !atBelt(p)) return;
          const gap = foremost(slim, cloth, p) - p[2];
          if (gap < 0.002 || gap > 0.05) return;
          covered++;
          if (foremost(heavy, cloth, heavy[k]!) < heavy[k]![2]) out++;
        });
      });
    expect(covered).toBeGreaterThan(500);
    // A few at the very edge of a jacket look out from under it, as cloth does.
    expect(out / covered).toBeLessThan(0.05);
  });

  it("keeps a belly on the simpler body that is drawn a little farther off", () => {
    for (const { library, body, i } of everyone) {
      if (body.levels.length < 2) continue;
      const [near, far] = [0, 1].map((level) => {
        const { rest, built, part } = modelOf(library, i, level, BUILDS.heavy);
        const index = body.levels[level]!.index!.array;
        const cloth = Array.from({ length: index.length / 3 }, (_, t) => [index[t * 3]!, index[t * 3 + 1]!, index[t * 3 + 2]!] as const).filter(([a]) => part[a] === PART.body); // prettier-ignore
        const spots = [-0.06, -0.01, 0.04].map((x) => [x, 0.61 * body.stature]);
        return spots.reduce((sum, spot) => sum + foremost(built, cloth, spot, 0) - foremost(rest, cloth, spot, 0), 0) / 3; // prettier-ignore
      }) as [number, number];
      // Otherwise it pops out as somebody comes near.
      expect(far / near, body.name).toBeGreaterThan(0.45);
    }
  });

  it("has the same hands, feet, face and cap", () => {
    for (const { library, body, i } of everyone)
      body.levels.forEach((g, level) => {
        const heft = g.getAttribute("heft");
        const model = modelOf(library, i, level);
        const [neck, head] = library.header.headBones;
        const same = model.rest.flatMap((_, k) => {
          const bone = model.bone[k]!;
          // Neck, chin and cheeks do widen; eyes and what is above them do not.
          const skull = bone === head && model.rest[k]![1] > 0.93 * body.stature;
          const end = bone !== neck && [9, 13, 16, 19, 20, 21, 22, 23, 24, 25].includes(bone);
          const worn = model.part[k]! < PART.head;
          return skull || (end && g.getAttribute("skin").getZ(k) === 255) || worn ? [k] : [];
        });
        expect(same.length, body.name).toBeGreaterThan(5);
        for (const k of same)
          expect(Math.hypot(heft.getX(k), heft.getY(k), heft.getZ(k), heft.getW(k)), `${body.name}, level ${level}, point ${k}`).toBeLessThan(0.02); // prettier-ignore
      });
  });

  it("keeps the hands of everyone out of their belly", () => {
    const POSES = ["sit", "sit_lap", "sit_cup", "sit_phone", "sit_clap_shut", "sit_clap_low_shut", "sit_arms_folded", "stand_folded", "stand_clap_low_shut"]; // prettier-ignore
    for (const { library, body, i } of everyone) {
      const model = modelOf(library, i, 0, BUILDS.heavy);
      const pick = (wanted: (k: number) => boolean): number[] =>
        model.part.flatMap((part, k) => (part === PART.body && wanted(k) ? [k] : []));
      const hands = pick((k) => model.along[k]! > 0.9 && (model.bone[k]! > 19 || [9, 13].includes(model.bone[k]!))); // prettier-ignore
      const trunk = pick((k) => model.bone[k]! < 5);
      for (const pose of POSES) {
        const at = model.pose(pose);
        const buried = hands.filter((h) => {
          const [x, y, z] = at[h]!;
          return trunk.some((t) => Math.hypot(at[t]![0] - x, at[t]![1] - y) < 0.025 && at[t]![2] > z + 0.02); // prettier-ignore
        });
        expect(buried.length / hands.length, `${body.name}, ${pose}`).toBeLessThan(0.35);
      }
    }
  });
});
