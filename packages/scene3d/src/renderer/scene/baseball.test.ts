import {
  type BufferGeometry,
  type Mesh,
  type MeshStandardMaterial,
  PerspectiveCamera,
  Scene,
} from "three";
import { describe, expect, it, vi } from "vitest";

import { BALL_RADIUS } from "../../field/geometry";
import { seamPoint, STITCHES } from "../../field/seam";
import type { BallTurn } from "../../timeline/ballTurn";
import type { BallSegment } from "../../timeline/types";
import { nearBall } from "../ballShade";
import { BallView } from "./BallView";
import { baseballMaterial, baseballShape } from "./baseball";

const DEAD: BallSegment[] = [{ t0: 0, t1: 9, kind: "dead", at: [0, 1, 0] }];

describe("the seam of a baseball", () => {
  const points = Array.from({ length: 1000 }, (_, i) => seamPoint(i / 1000));
  const apart = (i: number, j: number) => Math.hypot(...points[i].map((v, n) => v - points[j][n]));

  it("is as long as a real one, about 44 cm", () => {
    const long = points.reduce((sum, _, i) => sum + apart(i, (i + 1) % 1000), 0) * BALL_RADIUS;
    expect(long).toBeGreaterThan(0.41);
    expect(long).toBeLessThan(0.46);
  });

  it("comes within about an inch of itself and never crosses", () => {
    let narrowest = Infinity;
    for (let i = 0; i < 1000; i += 5)
      for (let j = i + 120; j < Math.min(1000, i + 880); j++)
        narrowest = Math.min(narrowest, apart(i, j) * BALL_RADIUS);
    expect(narrowest).toBeGreaterThan(0.022);
    expect(narrowest).toBeLessThan(0.031);
  });
});

describe("the size of a ball", () => {
  /** An upright phone and a wide screen: how high the picture is on the page, and the camera's angle. */
  const PHONE = { dots: 598, fov: 44 };
  const WIDE = { dots: 1080, fov: 33 };
  const inHand: BallSegment = { t0: -1, t1: 0, kind: "held", by: "P", hand: "throwing" };
  const flies: BallSegment = {
    ...{ t0: 0, t1: 4, kind: "flight", from: [0, 1, 0], to: [0, 1, -90], accel: [0, -9.8, 0] },
  } as const;
  type As = "hit" | "from afar" | "hit before" | "lying" | "pitch";
  const drawnAt = (metres: number, { dots, fov }: typeof PHONE, as: As) => {
    const scene = new Scene();
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(fov, 1, 0.1, 500);
    camera.position.set(0, 20, 0);
    camera.lookAt(0, 20, -metres);
    const at = [0, 20, -metres] as const;
    const ball: BallSegment[] =
      as === "lying"
        ? [{ t0: 0, t1: 9, kind: "dead", at }]
        : as === "hit before"
          ? [flies]
          : [inHand, flies];
    view.standOut();
    if (as === "hit") view.follow("near");
    if (as === "from afar") view.follow("far");
    view.update(at, { ball, time: 2, dots }, camera);
    const { scale, material } = scene.children[0] as Mesh<BufferGeometry, MeshStandardMaterial>;
    return { size: scale.x, shines: material.emissiveIntensity };
  };
  it("is its real one on a wide screen, all the way to the outfield wall, in the air and lying", () => {
    for (const metres of [5, 20, 40, 70, 100])
      for (const as of ["hit", "lying"] as const)
        expect(drawnAt(metres, WIDE, as).size, `${as} at ${metres}`).toBeLessThan(1.05);
  });
  it("is its real one on an upright phone as far as the infield goes", () => {
    for (const as of ["hit", "lying"] as const)
      expect(drawnAt(50, PHONE, as).size).toBeCloseTo(1, 1);
  });
  it("grows on an upright phone only so far that it fills one dot of the page", () => {
    for (const metres of [70, 100, 120])
      for (const as of ["hit", "lying"] as const) {
        const { size } = drawnAt(metres, PHONE, as);
        const high = 2 * metres * Math.tan((PHONE.fov * Math.PI) / 360);
        expect((size * 2 * BALL_RADIUS * PHONE.dots) / high).toBeCloseTo(1, 1);
        expect(size).toBeLessThan(2.4);
      }
  });
  it("is a little larger for a pitch, until it was hit, and for who watches a hit from the plate", () => {
    const pitch = drawnAt(18, PHONE, "pitch").size;
    expect(pitch).toBeGreaterThan(1.3);
    expect(pitch).toBeLessThan(2.2);
    expect(drawnAt(18, PHONE, "hit").size).toBe(1);
    expect(drawnAt(100, PHONE, "from afar").size).toBeCloseTo(
      1.5 * drawnAt(100, PHONE, "hit").size,
      1,
    );
  });
  it("stays as it is for a hit that is still up while the pitcher takes the next ball", () => {
    for (const metres of [20, 50, 100])
      expect(drawnAt(metres, PHONE, "hit before").size).toBe(drawnAt(metres, PHONE, "hit").size);
  });
  it("shines instead, once it was hit, to be found against the sky and the seats", () => {
    const pitch = drawnAt(10, PHONE, "pitch").shines;
    for (const metres of [10, 100])
      expect(drawnAt(metres, PHONE, "hit").shines).toBeGreaterThan(pitch + 0.2);
  });
});

describe("a ball that lies on the ground near the camera", () => {
  const shown = (up: number, from: "near" | null = "near") => {
    const scene = new Scene();
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(44, 0.5);
    camera.position.set(-0.25, 1.7, 5);
    view.follow(from);
    const at = [0.75, BALL_RADIUS + up, 1.15] as const;
    view.update(at, { ball: [{ t0: 0, t1: 9, kind: "dead", at }], time: 1 }, camera);
    return scene.children[0] as Mesh<BufferGeometry, ReturnType<typeof baseballMaterial>>;
  };
  it("does not shine, also while everybody looks at it, and shines again once it is up", () => {
    expect(shown(0).material.emissiveIntensity).toBeLessThan(0.02);
    expect(shown(0, null).material.emissiveIntensity).toBeLessThan(0.02);
    expect(shown(2).material.emissiveIntensity).toBeGreaterThan(0.3);
  });
  it("takes its light from the ground, and lies on it and not in it", () => {
    const [low, high] = [shown(0), shown(2)];
    expect(low.material.userData.around.ground.value).toBe(1);
    expect(high.material.userData.around.ground.value).toBe(0);
    expect(low.position.y).toBe(BALL_RADIUS);
    expect(high.position.y).toBe(BALL_RADIUS + 2);
  });
});

describe("a ball in the grass", () => {
  const bladesRound = (x: number, up: number, z: number): number => {
    const scene = new Scene();
    const camera = new PerspectiveCamera(20, 1);
    camera.position.set(x, 1, z + 2);
    const at = [x, BALL_RADIUS + up, z] as const;
    new BallView(scene).update(at, { ball: [{ t0: 0, t1: 9, kind: "dead", at }], time: 1 }, camera);
    const { material } = scene.children[0] as Mesh<never, ReturnType<typeof baseballMaterial>>;
    return material.userData.around.grass.value.x;
  };
  it("has the shadows of blades on it, up to a little over its middle", () => {
    expect(bladesRound(20, 0, -60)).toBeGreaterThan(BALL_RADIUS);
    expect(bladesRound(20, 0, -60)).toBeLessThan(1.5 * BALL_RADIUS);
  });
  it("has none on the dirt or in the air", () => {
    expect(bladesRound(0, 0, -1)).toBe(0);
    expect(bladesRound(20, 1, -60)).toBe(0);
  });
});

describe("the shade of whoever holds the ball", () => {
  /** What a place on it that faces sideways keeps of the light in the shade, by the shader's own sums. */
  const keeps = (gloved: number): number => {
    const scene = new Scene();
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(42, 1, 0.1, 500);
    const hold = () => ({ gloved, opens: [0, 1, 0], shut: 1, share: 1 }) as const;
    const ball: BallSegment[] = [{ t0: 0, t1: 9, kind: "held", by: "P", hand: "throwing" }];
    view.update([0, 1, -3], { ball, time: 1, hold }, camera);
    const { material } = scene.children[0] as Mesh<
      BufferGeometry,
      ReturnType<typeof baseballMaterial>
    >;
    const { opens, rim } = material.userData.around;
    const k = 0.55 / 1.6;
    const open = k * k * (3 - 2 * k) * (1 - 0.35 * rim.value.y);
    return (1 + opens.value.w * (0.12 + 0.88 * open - 1)) * (1 + 0.35 * rim.value.z);
  };
  it("leaves it white between fingers and dark in a shut glove", () => {
    expect(keeps(0)).toBeGreaterThan(0.95);
    expect(keeps(0)).toBeLessThan(1.2);
    expect(keeps(1)).toBeLessThan(0.35);
  });
});

describe("the turn of a ball", () => {
  const turnedAt = (metres: number) => {
    const scene = new Scene();
    const view = new BallView(scene);
    const camera = new PerspectiveCamera(42, 1, 0.1, 500);
    const turn = { turn: [0, 1, 0, 0] as const, spin: 100, axis: [1, 0, 0] as const };
    const turned = () => turn as unknown as BallTurn;
    view.update([0, 1, -metres], { ball: DEAD, time: 1, turned, dots: 200 }, camera);
    return { by: scene.children[0]!.quaternion.y, size: scene.children[0]!.scale.x };
  };
  it("shows also when the ball is drawn larger than life", () => {
    expect(turnedAt(5)).toEqual({ by: 1, size: 1 });
    const far = turnedAt(40);
    expect(far.size).toBeGreaterThan(1.8);
    expect(far.by).toBe(1);
  });
});

describe("the ball that is drawn", () => {
  const shape = baseballShape();
  const [at, seam] = [shape.getAttribute("position"), shape.getAttribute("seam")];

  it("has the size of a baseball all round", () => {
    for (let i = 0; i < at.count; i++)
      expect(Math.hypot(at.getX(i), at.getY(i), at.getZ(i))).toBeCloseTo(BALL_RADIUS, 6);
  });

  it("counts every stitch once, without a tear where the seam closes", () => {
    let [first, last] = [Infinity, -Infinity];
    for (let i = 0; i < seam.count; i += 3) {
      const corners = [0, 1, 2].map((n) => [seam.getX(i + n), seam.getY(i + n)]);
      const beside = Math.min(...corners.map(([, aside]) => Math.abs(aside)));
      if (beside > 0.12) continue;
      const stitches = corners.map(([stitch]) => stitch);
      expect(Math.max(...stitches) - Math.min(...stitches)).toBeLessThan(6);
      first = Math.min(first, ...stitches);
      last = Math.max(last, ...stitches);
    }
    expect(last - first).toBeGreaterThan(STITCHES - 1);
    expect(last - first).toBeLessThan(STITCHES + 6);
  });

  it("is sewn on both sides of the seam", () => {
    const sides = Array.from({ length: seam.count }, (_, i) => Math.sign(seam.getY(i)));
    const left = sides.filter((side) => side < 0).length / sides.length;
    expect(left).toBeGreaterThan(0.45);
    expect(left).toBeLessThan(0.55);
  });

  it("finds every place in three's shader where it adds the stitches", async () => {
    const { ShaderLib } = await import("three");
    const material = baseballMaterial();
    const { vertexShader, fragmentShader } = ShaderLib.standard;
    const shader = { vertexShader, fragmentShader, uniforms: {} as Record<string, unknown> };
    material.onBeforeCompile(shader as never, null as never);
    expect(shader.vertexShader).toContain("vSeam = seam");
    for (const part of [
      "threadOf(vSeam",
      "0.85, thread",
      "bumped(-vView",
      "*= diffuseColor.rgb;",
      "soil *",
      "float rub = lumps",
      "behindBlades(geometryPosition, lamp.direction)",
      "*= fromBelow",
      "opens.w > 0.0",
      "#define RE_Direct RE_Direct_Cupped",
    ])
      expect(shader.fragmentShader).toContain(part);
    expect(shader.uniforms.smear).toBe(material.userData.smear);
  });

  it("lies in the shade of the glove that holds it, and no longer once it is thrown", () => {
    const scene = new Scene();
    const view = new BallView(scene);
    const { material } = scene.children[0] as Mesh<never, ReturnType<typeof baseballMaterial>>;
    const { opens, rim } = material.userData.around;
    const camera = new PerspectiveCamera(30, 1);
    camera.position.set(0, 1, 2);
    const ball = [{ t0: 0, t1: 9, kind: "held", by: "C", hand: "glove" }] as const;
    const hold = { gloved: 1, opens: [0, 0, 1], shut: 0, share: 1 } as const;
    view.update([0, 1, 0], { ball, time: 1, hold: () => hold }, camera);
    expect(opens.value.toArray()).toEqual([0, 0, 1, 1]);
    expect(nearBall.heldBall.value.toArray()).toEqual([0, 1, 0, BALL_RADIUS]);
    expect(material.emissiveIntensity).toBeLessThan(0.01);
    const lowRim = rim.value.x;
    view.update([0, 1, 0], { ball, time: 1, hold: () => ({ ...hold, shut: 1 }) }, camera);
    expect(rim.value.x).toBeGreaterThan(lowRim + 1);
    view.update([0, 1, 0], { ball, time: 1, hold: () => ({ ...hold, gloved: 0 }) }, camera);
    expect(opens.value.w).toBeLessThan(0.7);
    view.update([0, 1, 0], { ball: DEAD, time: 1 }, camera);
    expect(opens.value.w).toBe(0);
    // On its way it still shades whoever is close.
    expect(nearBall.heldBall.value.w).toBe(BALL_RADIUS);
    view.dispose();
  });

  it("keeps on shading the glove while it lands in it", () => {
    const view = new BallView(new Scene());
    const camera = new PerspectiveCamera(30, 1);
    camera.position.set(0, 1, 1);
    const ball = [
      { t0: 0, t1: 1, kind: "dead", at: [0, 1, 0] },
      { t0: 1, t1: 9, kind: "held", by: "C", hand: "glove" },
    ] as const;
    const round = [0, 0.5, 1].map((share, i) => {
      const hold = () => ({ gloved: 1, opens: [0, 0, 1] as const, shut: 0, share });
      view.update([0, 1, 0], { ball, time: 0.99 + i * 0.02, hold }, camera);
      return nearBall.heldBall.value.w;
    });
    expect(round).toEqual([BALL_RADIUS, BALL_RADIUS, BALL_RADIUS]);
    // Working out a hand takes time, so nobody is asked about one that isn't in the picture.
    const hold = vi.fn(() => null);
    camera.lookAt(0, 1, 9);
    view.update([0, 1, 0], { ball, time: 2, hold }, camera);
    expect(hold).not.toHaveBeenCalled();
    view.dispose();
  });

  it("turns, blurs with its spin, and glows only from afar", () => {
    const scene = new Scene();
    const view = new BallView(scene);
    const mesh = scene.children[0] as Mesh<never, ReturnType<typeof baseballMaterial>>;
    const camera = new PerspectiveCamera(30, 1);
    const turned = () => ({ turn: [0, 1, 0, 0] as const, spin: 240, axis: [1, 0, 0] as const });
    camera.position.set(0, 1, 1);
    view.update([0, 1, 0], { ball: DEAD, time: 1, turned }, camera);
    expect(mesh.quaternion.toArray()).toEqual([0, 1, 0, 0]);
    const live = mesh.material.userData.smear.value.length();
    const near = mesh.material.emissiveIntensity;
    view.update([0, 1, 0], { ball: DEAD, time: 1, turned, rate: 0.25 }, camera);
    expect(live).toBeCloseTo(0.12);
    expect(mesh.material.userData.smear.value.length()).toBeCloseTo(live / 4);
    camera.position.set(0, 1, 120);
    const unseen = () => expect.fail("too far away to see how it is turned");
    view.update([0, 1, 0], { ball: DEAD, time: 1, turned: unseen }, camera);
    expect(near).toBeLessThan(0.1);
    expect(mesh.material.emissiveIntensity).toBeCloseTo(0.25);
    view.dispose();
    expect(scene.children).toHaveLength(0);
  });
});
