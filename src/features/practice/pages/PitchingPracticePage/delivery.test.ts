import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import type { PracticePitch } from "@feat/gameplay/engineAdapter/practice";
import { expect, it, vi } from "vitest";

import { middlePitch } from "@test/helpers/pitchingPractice";

import { delivery, framing } from "./delivery";

vi.mock("@blipit/broadcast/timeline/buildScript", () => ({
  buildPlayScript: vi.fn<typeof buildPlayScript>(),
}));

it.each([true, false])(
  "keeps the recorded pitch intact when building the scene with hitter %s",
  (hitter) => {
    const event = { recorded: { call: "hitBatter" } } as ReturnType<PracticePitch["answer"]>;
    const answer = vi.fn<PracticePitch["answer"]>().mockReturnValue(event);
    const { flight } = middlePitch("slider");
    const actors = ["P", "C", "batter", "SS"].map((role) => ({ role })) as PlayScript["actors"];
    const play = { actors, thrownAt: 1, duration: hitter ? 2 : 1.3 } as PlayScript;
    vi.mocked(buildPlayScript).mockReturnValue(play);
    const { script, release, end } = delivery({ flight, answer }, { saved: {}, hitter });
    expect(answer).toHaveBeenCalledWith({ swing: false });
    expect(buildPlayScript).toHaveBeenLastCalledWith(
      hitter
        ? event
        : expect.objectContaining({ result: null, outcome: "ball", recorded: { call: "ball" } }),
      expect.objectContaining({ pacing: "brisk", stage: null }),
    );
    expect(event.recorded?.call).toBe("hitBatter");
    expect(script.actors.map((actor) => actor.role)).toEqual(
      hitter ? ["P", "C", "batter"] : ["P", "C"],
    );
    expect(script.spareBalls).toEqual([]);
    expect(script.inNet).toBeNull();
    expect(release).toBeCloseTo(0.6);
    expect(end).toBeCloseTo(hitter ? 1.76 : 1.3);
  },
);

it("matches SVG scale on tall and wide pictures with the same lens throughout", () => {
  const camera = framing(183);
  const screen = document.createElement("canvas");
  for (const [clientWidth, clientHeight] of [
    [360, 500],
    [900, 600],
  ] as const) {
    Object.defineProperties(screen, {
      clientWidth: { value: clientWidth, configurable: true },
      clientHeight: { value: clientHeight, configurable: true },
    });
    const plate = camera.view(screen);
    expect(plate.shift).toBeCloseTo(-Math.min(clientWidth / 8, clientHeight / 12) / clientHeight);
    expect(camera.view(screen)).toEqual(plate);
  }
  expect(framing(160).ratio).toBeGreaterThan(camera.ratio);
});
