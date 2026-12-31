import { SHAKES_EVERY } from "@blipit/scene3d/motion/clips/betweenPitcher";
import type { MotionName } from "@blipit/scene3d/motion/types";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { describe, expect, it, vi } from "vitest";

import type { SignsAsked } from "./catcherSigns";
import { FINGERS, giveSigns, ROW } from "./catcherSigns";
import type { ScriptDraft } from "./scriptDraft";

/** Seconds into the pitcher's answer at which he nods, when he agrees at once. */
const NODS = 1.5;
const SET = 12;

const give = (asked: Partial<SignsAsked> = {}, { busy = 0, seed = 1 } = {}) => {
  const catcher = { idleFrom: busy, loop: vi.fn(), play: vi.fn() };
  const pitcher = {
    markerOf: (motion: MotionName) => (motion === "pitch_sign_shake" ? NODS + SHAKES_EVERY : NODS),
  };
  const draft = { get: (role: string) => (role === "C" ? catcher : pitcher) };
  const taken = giveSigns(draft as unknown as ScriptDraft, {
    pitch: "slider",
    row: 1,
    every: ROW.slow,
    reads: 0,
    answer: "pitch_sign_nod",
    start: SET - 3,
    set: SET,
    vary: cosmeticFor(`signs:${seed}`),
    ...asked,
  });
  const [, from, , params] = catcher.play.mock.calls[0] ?? [];
  const signs: { at: number; fingers: number; shown: number }[] = (params?.signs ?? []).map(
    (sign: { at: number; fingers: number; shown: number }) => ({ ...sign, at: from + sign.at }),
  );
  return { taken, catcher, signs };
};
const fingers = (signs: { fingers: number }[]) => signs.map((sign) => sign.fingers);
const SEEDS = Array.from({ length: 40 }, (_, i) => i);

describe("the catcher's sign", () => {
  it("is the one for the pitch that comes", () => {
    for (const pitch of ["fastball", "curveball", "slider", "changeup", "splitter"] as const) {
      const { taken, signs } = give({ pitch });
      expect(taken).toBe(true);
      expect(fingers(signs)).toEqual([FINGERS[pitch]]);
    }
  });

  it("is over just as the pitcher nods", () => {
    const [sign] = give().signs;
    const nod = SET - 3 + NODS;
    expect(sign.at + sign.shown).toBeLessThan(nod);
    expect(sign.at + sign.shown).toBeGreaterThan(nod - 0.2);
  });

  it("hides in a row with somebody looking in", () => {
    for (const seed of SEEDS) {
      const { signs } = give({ row: 4, reads: 3 * ROW.slow }, { seed });
      expect(signs).toHaveLength(4);
      expect(fingers(signs)).toContain(FINGERS.slider);
    }
  });

  it("comes after other ones when the pitcher shakes them off", () => {
    for (const seed of SEEDS) {
      const { signs } = give({ answer: "pitch_sign_shake" }, { seed });
      expect(signs).toHaveLength(2);
      expect(fingers(signs).at(-1)).toBe(FINGERS.slider);
      expect(fingers(signs)[0]).not.toBe(FINGERS.slider);
    }
  });

  it("is not given without the time to hide it, but he still gets down", () => {
    const { taken, catcher, signs } = give({ row: 0 });
    expect(taken).toBe(true);
    expect(signs).toEqual([]);
    expect(catcher.loop).toHaveBeenCalledWith("catcher_crouch", expect.any(Number));
  });

  it("leaves a catcher who is busy too long to whoever asked", () => {
    const { taken, catcher } = give({}, { busy: SET });
    expect(taken).toBe(false);
    expect(catcher.play).not.toHaveBeenCalled();
    expect(catcher.loop).not.toHaveBeenCalled();
  });
});
