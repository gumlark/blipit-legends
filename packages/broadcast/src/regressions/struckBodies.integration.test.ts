import { blockingCatcher, type BodyThing, catcherBody, pitcherBody } from "@blipit/engine";
import { getMotionInfo } from "@blipit/scene3d/motion";
import type { PartSet } from "@blipit/scene3d/renderer/characters/assets";
import { BodyCheck, loadParts } from "@blipit/scene3d/renderer/characters/bodyCheck.testHelper";
import { sampleActor, toWorld } from "@blipit/scene3d/timeline/sampling";
import type { ActorTrack } from "@blipit/scene3d/timeline/types";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playEngineGame } from "@test/helpers/engineBroadcast";

import { buildPlayScript } from "../timeline/buildScript";
import { stageAfter } from "../timeline/stage";

const CLOTHES = [
  ["jersey", false],
  ["pants", false],
  ["arm", false],
  ["arm", true],
  ["shoe", false],
  ["shoe", true],
] as const;
const ARMOR = [
  ["chest_protector", false],
  ["shin_guard", false],
  ["shin_guard", true],
] as const;

/** Pictures of each of them that are looked at. */
const LOOKS = 7;
/** Who, the way from him to home, when after the pitch is at the plate, and what the engine says. */
const PEOPLE = [
  { name: "a right-handed pitcher", role: "P", throws: "R", home: 1, when: 0.4, stands: -0.67 },
  { name: "a left-handed pitcher", role: "P", throws: "L", home: 1, when: 0.4, stands: 0.67 },
  { name: "a catcher", role: "C", throws: "R", home: -1, when: 0.05, stands: 0 },
  {
    name: "a catcher on his knees",
    role: "C",
    throws: "R",
    home: -1,
    when: 0,
    stands: 0,
    down: true,
  },
] as const;
type Person = (typeof PEOPLE)[number];
type Body = readonly Pick<BodyThing, "parts">[];
const engineBody = (person: Person, heightCm: number): Body => {
  if (person.role === "P") return pitcherBody({ throws: person.throws, heightCm });
  // His mask and mitt have tests of their own.
  if ("down" in person)
    return blockingCatcher({ heightCm }).filter(({ id }) => !/mask|mitt|helmet/.test(id));
  return catcherBody({ heightCm });
};

/** Somebody in the middle of a pitch, or as he blocks one in the dirt. */
const poseOf = (person: Person, actor: ActorTrack, t: number) => {
  if (!("down" in person)) return sampleActor(actor, t);
  const params = { side: "R", style: 0.5 } as const;
  const block = { t0: 0, t1: 9, motion: "catcher_block", offset: 0, params } as const;
  const path = [{ t: 0, at: [0, 1.75] as const, yaw: Math.PI }];
  const strikes = getMotionInfo("catcher_block").markers.contact!;
  return sampleActor({ ...actor, segments: [block], path, reaches: [] } as ActorTrack, strikes);
};

/** A ball has to come off what is drawn: the pitcher's body and the catcher's. */
vi.setConfig({ testTimeout: 300_000, hookTimeout: 300_000 });

/** Metres between two looks. */
const STEP = 0.01;
type Point = readonly [x: number, y: number, z: number];
/** What a ball from home plate would come to first: how near it is to home, by where it flies. */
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

const frontOf = (body: Body, home: number): Front => {
  const front: Front = new Map();
  for (const { shape } of body.flatMap((thing) => thing.parts)) {
    if (shape.kind !== "capsule") throw new Error("expected capsules only");
    const { from, to, radius } = shape;
    for (let k = 0; k <= 1; k += 0.02) {
      const [x, y, z] = (["x", "y", "z"] as const).map((a) => from[a] + (to[a] - from[a]) * k);
      for (let i = -radius; i <= radius; i += STEP / 2)
        for (let j = -radius; j <= radius; j += STEP / 2) {
          const deep = radius * radius - i * i - j * j;
          if (deep > 0) see(front, x + i, y + j, z * home + Math.sqrt(deep));
        }
    }
  }
  return front;
};

const compare = (drawn: Front, ours: Front) => {
  const both = [...drawn.keys()].filter((key) => ours.has(key));
  const apart = both.map((key) => ours.get(key)! - drawn.get(key)!).sort((a, b) => a - b);
  return {
    /** Share of the drawn body that a ball would find there. */
    found: both.length / drawn.size,
    /** Share of ours where nothing is drawn. */
    air: 1 - both.length / ours.size,
    /** Metres that ours is nearer to home, in the middle of all places. */
    apart: apart[apart.length >> 1],
  };
};

type Look = ReturnType<typeof compare>;
let looks: Look[][];
beforeAll(async () => {
  const check = new BodyCheck(parts);
  looks = PEOPLE.map(() => []);
  const pitches = PEOPLE.map(() => 0);
  for (const seed of [3, 42]) {
    let stage: Parameters<typeof buildPlayScript>[1]["stage"] = null;
    for (const entry of await playEngineGame(seed)) {
      const script = buildPlayScript(entry, { stage, pacing: "realistic" });
      stage = stageAfter(script);
      // Those that the bat touched.
      if (entry.kind !== "pitch" || !script.thrownAt || !entry.recorded?.launch) continue;
      PEOPLE.forEach((person, i) => {
        const { role, home, when, stands } = person;
        const actor = script.actors.find((a) => a.role === role)!;
        const { throws, physique } = actor;
        if (role === "P" && throws !== person.throws) return;
        if (pitches[i]++ % 4 || looks[i].length >= LOOKS) return;
        const { pose, root, scale } = poseOf(person, actor, script.thrownAt! + when);
        check.body(pose, physique, { throws });
        const drawn: Front = new Map();
        const aside = stands - toWorld(root, scale, pose.pelvis)[0];
        for (const [name, mirrored] of role === "C" ? [...CLOTHES, ...ARMOR] : CLOTHES) {
          const shape = check.shape(name, physique, mirrored);
          const points = check.skin(shape).map((p) => {
            const [x, y, z] = toWorld(root, scale, [p.x, p.y, p.z]);
            return [x + aside, y, z * home] as const;
          });
          const { index } = shape.part;
          for (let t = 0; t < index.length; t += 3)
            seeTriangle(drawn, [points[index[t]], points[index[t + 1]], points[index[t + 2]]]);
        }
        looks[i].push(compare(drawn, frontOf(engineBody(person, physique.height * 183), home)));
      });
    }
  }
});

describe.each(PEOPLE.map(({ name }, i) => [name, i] as const))("%s", (_, i) => {
  /** The middle one of them all: now and then somebody is on his way to somewhere else by then. */
  const middleOf = (what: keyof Look) =>
    looks[i].map((look) => look[what]).sort((a, b) => a - b)[looks[i].length >> 1];

  it("is where he is drawn when the ball gets to him", () => {
    expect(looks[i].length).toBeGreaterThan(2);
    expect(middleOf("found")).toBeGreaterThan(0.85);
    expect(middleOf("air")).toBeLessThan(0.15);
    expect(Math.abs(middleOf("apart"))).toBeLessThan(0.07);
  });
});
