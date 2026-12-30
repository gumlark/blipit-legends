import type { Vec3 } from "@blipit/scene3d/field/geometry";
import { surfaceAt } from "@blipit/scene3d/field/playingSurface";
import { marksUntil, type Puff, puffsBetween } from "@blipit/scene3d/renderer/scene/dust";
import { cloudOf, keepClear } from "@blipit/scene3d/renderer/scene/dustView";
import { treadsAt } from "@blipit/scene3d/renderer/scene/treads";
import { sampleBall, sampleRoot } from "@blipit/scene3d/timeline/sampling";
import { beforeAll, describe, expect, it } from "vitest";

import type { PlayScript } from "../timeline/playScript";
import { filmGame } from "./games.testHelper";

const AIR = { wind: [2, 0] as [number, number], wetness: 0 };
/** Where the main camera behind the plate and one low beside first base sit. */
const CAMERAS: Vec3[] = [
  [0, 9, 24],
  [32, 3, -2],
];

/** How much of what is at `there` still shows through the dust between it and `eye`. */
const seenThrough = (puffs: Puff[], time: number, eye: Vec3, there: Vec3): number => {
  const way = there.map((v, i) => v - eye[i]);
  const far = Math.hypot(...way);
  let through = 1;
  for (const puff of puffs)
    for (let n = 0; n < 5; n++) {
      const cloud = cloudOf(puff, n, time - puff.t, AIR);
      if (!cloud) continue;
      const to = cloud.at.map((v, i) => v - eye[i]);
      const depth = to.reduce((sum, v, i) => sum + (v * way[i]) / far, 0);
      if (depth > far) continue;
      const off = Math.hypot(...to.map((v, i) => v - (way[i] / far) * depth)) / cloud.radius;
      through *=
        1 -
        Math.min(
          1,
          keepClear(cloud, eye, there) * cloud.alpha * Math.max(0, 1 - off * off) ** 2 * 1.3,
        );
    }
  return through;
};

describe("dust in whole games", () => {
  let game: PlayScript[];
  const all = (script: PlayScript) => puffsBetween(script, 0, script.duration);
  beforeAll(() => {
    // The second game has dives on dirt and on grass.
    game = [...filmGame(11), ...filmGame(19)];
  }, 180_000);

  it("comes up behind every slide on dirt, and only once the runner is down", () => {
    const slides = game.flatMap((script) =>
      script.actors.flatMap((track) =>
        track.segments
          .filter(({ motion }) => motion.startsWith("slide_"))
          .map((segment) => ({ script, segment })),
      ),
    );
    expect(slides.length).toBeGreaterThan(10);
    for (const { script, segment } of slides) {
      const about = `play ${script.event.seq}`;
      const puffs = puffsBetween(script, segment.t0, segment.t0 + 1.5).filter((p) => p.force > 0.3);
      expect(puffs.length, about).toBeGreaterThan(3);
      expect(puffs[0].t - segment.t0, about).toBeGreaterThan(0.15);
    }
  });

  it("comes up from a dive on dirt, and not from one on grass", () => {
    const dives = game.flatMap((script) =>
      script.actors.flatMap((track) =>
        track.segments.flatMap(({ motion, t0, t1 }) => {
          if (motion !== "field_dive" && motion !== "field_layout") return [];
          const { at } = sampleRoot(track, Math.min(t1, t0 + 1));
          const puffs = puffsBetween(script, t0, t0 + 1.5).filter(
            (puff) => Math.hypot(puff.at[0] - at[0], puff.at[2] - at[1]) < 4,
          );
          return [{ surface: surfaceAt(at), raised: puffs.length > 1 }];
        }),
      ),
    );
    const raised = (surface: string) =>
      new Set(dives.filter((dive) => dive.surface === surface).map((dive) => dive.raised));
    expect(raised("dirt")).toEqual(new Set([true]));
    expect(raised("grass")).toEqual(new Set([false]));
  });

  it("never comes from grass, and is white only on chalk", () => {
    const puffs = game.flatMap(all);
    expect(puffs.some(({ chalk }) => chalk)).toBe(true);
    for (const { at, chalk } of puffs)
      expect(surfaceAt([at[0], at[2]])).toBe(chalk ? "chalk" : "dirt");
  });

  it("is the same in a replay that starts in the middle", () => {
    const script = game.find((play) => all(play).length > 6) as PlayScript;
    const first = all(script);
    const { t } = first[4];
    const again = structuredClone(script);
    const late = puffsBetween(again, t, again.duration);
    expect(late).toEqual(first.filter((puff) => puff.t >= t));
  });

  it("never hides the ball, nor the glove that holds it for a tag", () => {
    let least = 1;
    for (const script of game)
      for (const { t } of all(script))
        for (const wait of [0.05, 0.15, 0.3, 0.6, 1]) {
          const time = t + wait;
          const ball = sampleBall(script, time);
          if (!ball) continue;
          const puffs = puffsBetween(script, time - 2, time);
          for (const eye of CAMERAS) least = Math.min(least, seenThrough(puffs, time, eye, ball));
        }
    expect(least).toBeGreaterThan(0.6);
  });

  it("leaves a mark under runners' shoes, on dirt only, and throws dirt behind them", () => {
    const script = game.find((play) =>
      play.actors.some(({ segments }) =>
        segments.some(({ motion, t0, t1 }) => motion === "run" && t1 - t0 > 2),
      ),
    )!;
    const end = Math.max(...script.actors.map(({ path }) => path[path.length - 1]!.t));
    const marks = marksUntil(script, end).filter(({ cleat }) => cleat);
    expect(marks.length).toBeGreaterThan(8);
    // One shoe, one mark: no step counts twice.
    expect(new Set(marks.map(({ t, at }) => `${t} ${at.join()}`)).size).toBe(marks.length);
    for (const { at, long } of marks) {
      expect(surfaceAt(at)).toBe("dirt");
      expect(long).toBeGreaterThan(0.2);
    }
    const kicked = puffsBetween(script, 0, end).filter(
      ({ force, chalk }) => !chalk && force <= 0.3,
    );
    expect(kicked.length).toBeGreaterThan(4);
  });

  it("has the grass give under shoes, and rise again behind them", () => {
    const script = game[0]!;
    const treads = treadsAt(script, 2);
    // The outfield stands on grass, two shoes each.
    expect(treads.length).toBeGreaterThanOrEqual(6);
    expect(treads.every(([x, z]) => surfaceAt([x, z]) === "grass")).toBe(true);
    let risen = 0;
    for (let time = 0; time < script.duration; time += 0.5)
      for (const [x, z, press] of treadsAt(script, time)) {
        expect(surfaceAt([x, z])).toBe("grass");
        expect(press).toBeGreaterThan(0);
        if (press < 0.6) risen++;
      }
    expect(risen).toBeGreaterThan(0);
  });

  it("comes up where a ball lands that the net let fall", () => {
    const [x, z] = [-0.7, 17.2];
    const falls = (since: number): Vec3 => [x, Math.max(0.037, 4 - 4.9 * since ** 2), z];
    const net = { t: 5, at: [x, 4, 18] as Vec3, way: [0, 0, 1] as Vec3, speed: 20, falls };
    const puffs = puffsBetween({ ...game[0], actors: [], ball: [], inNet: net }, 0, 10);
    expect(puffs).toHaveLength(1);
    expect(puffs[0].t).toBeCloseTo(5 + Math.sqrt(3.963 / 4.9), 1);
    expect(puffs[0].at[2]).toBe(z);
  });

  it("comes up too when the net was only worked out until just before that", () => {
    let until = 0.85;
    const falls = (since: number): Vec3 => [
      -0.7,
      Math.max(0.037, 4 - 4.9 * Math.min(since, until) ** 2),
      17.2,
    ];
    const net = { t: 5, at: [-0.7, 4, 18] as Vec3, way: [0, 0, 1] as Vec3, speed: 20, falls };
    const script = { ...game[0], actors: [], ball: [], inNet: { ...net, known: () => until } };
    expect(puffsBetween(script, 0, 5.84)).toEqual([]);
    until = Infinity;
    expect(puffsBetween(script, 0, 10)).toHaveLength(1);
  });
});
