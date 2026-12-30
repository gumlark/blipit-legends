import { pitcherBody } from "@blipit/engine";
import type { PartSet } from "@blipit/scene3d/renderer/characters/assets";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { buildPlayScript } from "../timeline/buildScript";
import { stageAfter } from "../timeline/stage";

/** At each hand. */
const LOOKS = 7;
const WORN = [
  ["jersey", false],
  ["pants", false],
  ["arm", false],
  ["arm", true],
  ["shoe", false],
  ["shoe", true],
] as const;

/** A ball hit back at the pitcher has to come off what is drawn. */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

/** Seconds after the pitch is at the plate. */
const WHEN = 0.4;
/** Metres between two looks. */
const STEP = 0.01;
type Point = readonly [x: number, y: number, z: number];
/** What a ball from home plate would come to first: how far out it is, by where it flies. */
type Front = Map<string, number>;

const see = (front: Front, x: number, y: number, z: number) => {
  const key = `${Math.round(x / STEP)},${Math.round(y / STEP)}`;
  front.set(key, Math.max(front.get(key) ?? -Infinity, z));
};
/** Looks at a triangle from the front, everywhere on it. */
const seeTriangle = (front: Front, [a, b, c]: readonly Point[]) => {
  const long = Math.max(
    ...[a, b, c].map((p, i) => Math.hypot(p[0] - [b, c, a][i][0], p[1] - [b, c, a][i][1])),
  );
  const n = Math.ceil((long / STEP) * 1.5) + 1;
  for (let i = 0; i <= n; i++)
    for (let j = 0; i + j <= n; j++) {
      const [u, w] = [i / n, j / n];
      const [x, y, z] = [0, 1, 2].map((k) => a[k] + (b[k] - a[k]) * u + (c[k] - a[k]) * w);
      see(front, x, y, z);
    }
};

let parts: PartSet;
beforeAll(async () => {
  parts = await loadParts();
});
afterAll(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const engineFront = (throws: "L" | "R", heightCm: number): Front => {
  const front: Front = new Map();
  for (const { shape } of pitcherBody({ throws, heightCm }).flatMap((thing) => thing.parts)) {
    if (shape.kind !== "capsule") throw new Error("expected capsules only");
    const { from, to, radius } = shape;
    for (let k = 0; k <= 1; k += 0.02) {
      const [x, y, z] = (["x", "y", "z"] as const).map((a) => from[a] + (to[a] - from[a]) * k);
      for (let i = -radius; i <= radius; i += STEP / 2)
        for (let j = -radius; j <= radius; j += STEP / 2) {
          const deep = radius * radius - i * i - j * j;
          if (deep > 0) see(front, x + i, y + j, z + Math.sqrt(deep));
        }
    }
  }
  return front;
};

const compare = (drawn: Front, ours: Front) => {
  const both = [...drawn.keys()].filter((key) => ours.has(key));
  const apart = both.map((key) => ours.get(key)! - drawn.get(key)!).sort((a, b) => a - b);
  return {
    /** Share of the drawn pitcher that a ball would find there. */
    found: both.length / drawn.size,
    /** Share of ours where nothing is drawn. */
    air: 1 - both.length / ours.size,
    /** Metres that ours is nearer to home, in the middle of all places. */
    apart: apart[apart.length >> 1],
  };
};

describe("the pitcher's body as a ball hit back at him arrives", () => {
  it("is where he is drawn, for both hands", async () => {
    const check = new BodyCheck(parts);
    const seen = { L: [] as ReturnType<typeof compare>[], R: [] as ReturnType<typeof compare>[] };
    const pitches = { L: 0, R: 0 };
    for (const seed of [3, 42]) {
      let stage: Parameters<typeof buildPlayScript>[1]["stage"] = null;
      for (const entry of await playEngineGame(seed)) {
        const script = buildPlayScript(entry, { stage, pacing: "realistic" });
        stage = stageAfter(script);
        if (entry.kind !== "pitch" || !script.thrownAt) continue;
        const pitcher = script.actors.find(({ role }) => role === "P")!;
        const { throws, physique } = pitcher;
        if (pitches[throws]++ % 9 || seen[throws].length >= LOOKS) continue;
        const { pose, root, scale } = sampleActor(pitcher, script.thrownAt + WHEN);
        check.body(pose, physique, { throws });
        const drawn: Front = new Map();
        const middle = toWorld(root, scale, pose.pelvis)[0];
        const usual = throws === "L" ? 0.67 : -0.67;
        for (const [name, mirrored] of WORN) {
          const shape = check.shape(name, physique, mirrored);
          const points = check.skin(shape).map((p) => {
            const [x, y, z] = toWorld(root, scale, [p.x, p.y, p.z]);
            return [x - middle + usual, y, z] as const;
          });
          const { index } = shape.part;
          for (let t = 0; t < index.length; t += 3)
            seeTriangle(drawn, [points[index[t]], points[index[t + 1]], points[index[t + 2]]]);
        }
        seen[throws].push(compare(drawn, engineFront(throws, physique.height * 183)));
      }
    }
    // The middle one of them all, because now and then he is on his way to somewhere else by then.
    const middleOf = (values: number[]) => values.sort((a, b) => a - b)[values.length >> 1];
    for (const looks of Object.values(seen)) {
      expect(looks.length).toBeGreaterThan(2);
      expect(middleOf(looks.map(({ found }) => found))).toBeGreaterThan(0.85);
      expect(middleOf(looks.map(({ air }) => air))).toBeLessThan(0.15);
      expect(Math.abs(middleOf(looks.map(({ apart }) => apart)))).toBeLessThan(0.07);
    }
  });
});
