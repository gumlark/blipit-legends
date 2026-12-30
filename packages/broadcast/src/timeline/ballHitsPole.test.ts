import type { FoulPoleTouch } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { ballHitsPole } from "./ballHitsPole";

const hit = (speed: number, part: FoulPoleTouch["part"] = "steel") =>
  ballHitsPole({ t: 14, at: [70, 12, -70], speed, part });

describe("a ball off a foul pole", () => {
  it("clangs louder and brighter the harder it hits, and never over the bat", () => {
    const [soft, hard, hardest] = [hit(5), hit(25), hit(60)];
    expect(soft.map(({ sound }) => sound)).toEqual(["pole", "pole_bright"]);
    const bright = ([steel, high]: typeof soft) => high!.gain / steel!.gain;
    expect(hard[0]!.gain).toBeGreaterThan(1.8 * soft[0]!.gain);
    expect(bright(hard)).toBeGreaterThan(3 * bright(soft));
    expect(hardest[0]!.gain).toBeLessThan(1);
    expect(hard[0]).toMatchObject({ t: 14, at: [70, 12, -70] });
  });

  it("only rattles in the screen beside it", () => {
    expect(hit(25, "screen").map(({ sound }) => sound)).toEqual(["pole_screen"]);
    expect(hit(25, "screen")[0]!.gain).toBeGreaterThan(hit(5, "screen")[0]!.gain);
  });
});
