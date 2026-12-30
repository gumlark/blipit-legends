import { describe, expect, it } from "vitest";

import { blockingCatcher, BODY_SURFACES, catcherBody, pitcherBody } from "./bodies";
import { headAtPitch } from "./heads";
import type { Thing } from "./solid";

const capsules = (things: readonly Thing[]) =>
  things.flatMap(({ parts }) =>
    parts.map(({ shape }) => {
      if (shape.kind !== "capsule") throw new Error("expected capsules only");
      return shape;
    }),
  );
const [right, left] = (["R", "L"] as const).map((throws) => pitcherBody({ throws }));

describe("the pitcher's body", () => {
  it("has a name of its own for every part", () => {
    const ids = right!.map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toContain("pitcher:trunk");
    expect(ids).toContain("pitcher:shin:left");
    expect(left!.map(({ id }) => id).sort()).toEqual([...ids].sort());
  });

  it("is bare only where he wears nothing", () => {
    for (const { id, kind } of right!) expect(kind).toBe(id.includes("forearm") ? "body" : "cloth");
  });

  it("is the mirror image for a left-hander, with his own left on his left", () => {
    const [a, b] = [capsules(right!), capsules(left!)];
    a.forEach(({ from, to, radius }, i) => {
      expect(b[i]).toMatchObject({
        from: { ...from, x: -from.x },
        to: { ...to, x: -to.x },
        radius,
      });
    });
    // He faces home, so his left is toward first base, +x.
    for (const body of [right!, left!]) {
      const x = (id: string) => capsules(body.filter((part) => part.id === id))[0]!.from.x;
      for (const part of ["upper-arm", "forearm", "thigh", "shin", "foot"])
        expect(x(`pitcher:${part}:left`)).toBeGreaterThan(x(`pitcher:${part}:right`));
    }
  });

  it("is right under his head, also for somebody taller", () => {
    for (const heightCm of [170, 183, 201]) {
      const head = headAtPitch({ who: "pitcher", throws: "R", heightCm }).position;
      const trunk = capsules(pitcherBody({ throws: "R", heightCm }).slice(0, 1));
      const top = Math.max(...trunk.map(({ to, radius }) => to.y + radius));
      expect(Math.abs(head.y - top)).toBeLessThan(0.08);
      expect(Math.abs(head.x - (trunk[0]!.from.x + trunk[1]!.from.x) / 2)).toBeLessThan(0.05);
    }
  });

  it("leaves a ball the most off a shin, and the least off a chest protector", () => {
    const { mitt, ...worn } = BODY_SURFACES;
    expect(mitt.bounce).toBeLessThan(worn.protector.bounce);
    for (const { bounce, grip } of Object.values(worn)) {
      expect(bounce).toBeLessThanOrEqual(BODY_SURFACES.shin.bounce);
      expect(bounce).toBeGreaterThanOrEqual(BODY_SURFACES.protector.bounce);
      expect(grip).toBeGreaterThan(0);
    }
  });
});

describe("the catcher's body", () => {
  const body = catcherBody();
  const xOf = (id: string) => capsules(body.filter((part) => part.id === id))[0]!.from.x;

  it("wears armor on his chest and shins", () => {
    const armor = body.filter(({ kind }) => kind === "gear").map(({ id }) => id);
    expect(armor).toEqual(["catcher:trunk", "catcher:shin:left", "catcher:shin:right"]);
    expect(new Set(body.map(({ id }) => id)).size).toBe(body.length);
  });

  it("faces the pitcher, with his own left toward third base", () => {
    for (const part of ["upper-arm", "forearm", "thigh", "shin", "foot"])
      expect(xOf(`catcher:${part}:left`)).toBeLessThan(xOf(`catcher:${part}:right`));
  });

  it("is right under his mask", () => {
    const head = headAtPitch({ who: "catcher" }).position;
    const top = Math.max(...capsules(body.slice(0, 1)).map(({ to, radius }) => to.y + radius));
    expect(Math.abs(head.y - top)).toBeLessThan(0.1);
  });
});

describe("the catcher behind a pitch in the dirt", () => {
  it("has his mask and his mitt, and a hard guard on each shin", () => {
    const ids = blockingCatcher().map(({ id }) => id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids).toEqual(expect.arrayContaining(["catcher:mitt", "catcher:mask", "catcher:trunk"]));
    expect(BODY_SURFACES["shin-guard"]).not.toHaveProperty("leaves");
    expect(BODY_SURFACES.protector.leaves).toBeLessThan(BODY_SURFACES.trunk.leaves!);
  });

  it("goes down where the ball comes, all of him", () => {
    const [here, there] = [blockingCatcher(), blockingCatcher({ aside: 0.4 })];
    here.forEach(({ pose }, i) => {
      expect(there[i]!.pose!.position.x - pose!.position.x).toBeCloseTo(0.4);
      expect(there[i]!.pose!.position.z).toBeCloseTo(pose!.position.z);
    });
  });
});
