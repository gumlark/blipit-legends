import { buildPlayScript } from "@blipit/broadcast/timeline/buildScript";
import type { PlayScript } from "@blipit/broadcast/timeline/playScript";
import { expect, it, vi } from "vitest";

import { middlePitch } from "@test/helpers/pitchingPractice";

import { delivery, framing } from "./delivery";

vi.mock("@blipit/broadcast/timeline/buildScript", () => ({
  buildPlayScript: vi.fn<typeof buildPlayScript>(),
}));

it.each([true, false])(
  "keeps the recorded pitch intact when building the scene with hitter %s",
  (hitter) => {
    const { event, flight, answer } = middlePitch("slider", "hitBatter");
    const roles = ["P", "C", "batter", "SS"] as const;
    const actors = roles.map<PlayScript["actors"][number]>((role) => ({
      role,
      team: role === "batter" ? 0 : 1,
      playerId: role,
      physique: { height: 1, heavy: 0, lean: 0, power: 0.2 },
      throws: "R",
      path: [],
      segments: [],
      reaches: [],
      equipment: { glove: "none", head: "cap" },
      visible: [0, 2],
    }));
    vi.mocked(buildPlayScript).mockReturnValue({
      event,
      actors,
      thrownAt: 1,
      duration: hitter ? 2 : 1.3,
      revealAt: 1,
      significance: 0,
      highlight: [0, 1],
      ball: [],
      spareBalls: [],
      cues: [],
      shots: [],
      hit: null,
    });
    const { script, release, end } = delivery({ flight, answer }, { saved: {}, hitter });
    expect(answer).toHaveBeenCalledWith({ swing: false });
    expect(buildPlayScript).toHaveBeenLastCalledWith(
      hitter
        ? event
        : {
            ...event,
            result: null,
            outcome: "ball",
            recorded: { ...event.recorded, call: "ball" },
          },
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
    expect(plate.shift).toBeCloseTo(
      (-0.75 * Math.min(clientWidth / 5.2, clientHeight / 10)) / clientHeight,
    );
    expect(camera.view(screen)).toEqual(plate);
  }
  expect(framing(160).ratio).toBeGreaterThan(camera.ratio);
});
