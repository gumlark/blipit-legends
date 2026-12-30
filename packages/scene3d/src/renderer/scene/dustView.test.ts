import { Scene } from "three";
import { describe, expect, it } from "vitest";

import type { BallSegment, PlayScript } from "../../timeline/types";
import type { Puff } from "./dust";
import { cloudOf, type DustAir, DustView } from "./dustView";

const STILL: DustAir = { wind: [0, 0], wetness: 0 };
const slide: Puff = { t: 0, at: [1, 0, -37], along: [-2, 0], force: 1, chalk: false };
const ages = Array.from({ length: 80 }, (_, i) => i * 0.025);
const cloudsOf = (puff: Puff, air = STILL) =>
  ages.map((age) => Array.from({ length: 5 }, (_, n) => cloudOf(puff, n, age, air)));
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

/** A ball that comes down hard at second `1` on the dirt beside second base. */
const bounce = (at: [number, number, number]): PlayScript => {
  const down: BallSegment = {
    kind: "flight",
    t0: 0,
    t1: 1,
    from: [at[0], 8, at[2] + 20],
    to: at,
    accel: [0, -9.8, 0],
  };
  const up: BallSegment = { ...down, t0: 1, t1: 2, from: at, to: [at[0], 3, at[2] - 20] };
  return { actors: [], ball: [down, up] } as unknown as PlayScript;
};
const DIRT = bounce([5, 0.037, -41]);
const GRASS = bounce([5, 0.037, -80]);

describe("cloudOf", () => {
  it("stays below the waist, thin, and is gone within two seconds", () => {
    const all = cloudsOf(slide).flat();
    for (const cloud of all) {
      if (!cloud) continue;
      expect(cloud.at[1] + cloud.radius * 0.6).toBeLessThan(0.95);
      expect(cloud.alpha).toBeLessThan(0.45);
    }
    expect(all.at(-1)).toBeNull();
  });

  it("drifts with the wind", () => {
    const x = (air: DustAir) => mean(cloudsOf(slide, air)[32].flatMap((c) => (c ? [c.at[0]] : [])));
    expect(x({ wind: [5, 0], wetness: 0 }) - x(STILL)).toBeGreaterThan(1);
  });

  it("raises little from a damp field and nothing from a soaked one", () => {
    const thick = (wetness: number) =>
      Math.max(...cloudsOf(slide, { ...STILL, wetness }).flat().map((c) => c?.alpha ?? 0)); // prettier-ignore
    expect(thick(0.4)).toBeLessThan(thick(0) * 0.4);
    expect(thick(0.4)).toBeGreaterThan(0);
    expect(thick(0.7)).toBe(0);
  });
});

describe("DustView", () => {
  it("draws nothing at all while nothing is in the air", () => {
    const view = new DustView(new Scene());
    const shown = [0.9, 1.1, 1.5, 4].map((time) => {
      view.update(DIRT, time, STILL);
      return view.mesh.visible;
    });
    expect(shown).toEqual([false, true, true, false]);
  });

  it("raises some from the second hop of a throw, and none where its arc only goes on", () => {
    const [down, up] = DIRT.ball as [BallSegment, BallSegment];
    const shows = (next: BallSegment) => {
      const view = new DustView(new Scene());
      view.update({ ...DIRT, ball: [down, { ...next, continuation: true } as BallSegment] }, 1.1, STILL); // prettier-ignore
      return view.mesh.visible;
    };
    expect(shows(up)).toBe(true);
    expect(shows({ ...up, to: [5, -4.9, -61] } as BallSegment)).toBe(false);
  });

  it("raises none on grass", () => {
    const view = new DustView(new Scene());
    view.update(GRASS, 1.1, STILL);
    expect(view.mesh.visible).toBe(false);
  });

  it("shows the same dust when the moment comes up again", () => {
    const view = new DustView(new Scene());
    const picture = (time: number) => {
      view.update(DIRT, time, STILL);
      const { cloud } = view.mesh.geometry.attributes;
      return Array.from(cloud.array).slice(0, 20);
    };
    const first = picture(1.2);
    expect(picture(1.6)).not.toEqual(first);
    expect(picture(1.2)).toEqual(first);
  });

  it("draws fewer clouds on Low", () => {
    const counts = [undefined, 3].map((clouds) => {
      const view = new DustView(new Scene(), clouds);
      view.update(DIRT, 1.1, STILL);
      return view.mesh.geometry.instanceCount;
    });
    expect(counts).toEqual([5, 3]);
  });

  it("leaves the scene when it is done", () => {
    const scene = new Scene();
    new DustView(scene).dispose();
    expect(scene.children).toEqual([]);
  });
});
