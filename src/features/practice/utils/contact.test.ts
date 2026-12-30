import "fake-indexeddb/auto";

import type { SwingAnswer } from "@blipit/engine";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { practiceGame } from "@feat/gameplay/engineAdapter/practice";
import { beforeAll, describe, expect, it } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { contactOf } from "./contact";
import { isPerfect, isSolid, RAISED } from "./words";

const OFFS = [0, -0.005, 0.005, 0.015, -0.015];
/** Metres of the strike zone's half height that the bat goes too high or too low. */
const MISREAD = [0, 0.15, -0.15, 0.3, -0.3];

describe.each(["R", "L"] as const)("where a bat meets the ball, batting %s", (hand) => {
  const swings: { event: PitchEvent; off: number }[] = [];
  beforeAll(async () => {
    const view = startEngineGame().view();
    const hands = view.handednessByTeam.map((team, i) =>
      Object.fromEntries(
        [...Object.keys(team), ...(view.lineupOrder[i] ?? [])].map((id) => [id, hand]),
      ),
    ) as typeof view.handednessByTeam;
    const game = practiceGame({ ...view, handednessByTeam: hands }, 7, await loadGamePhysics());
    for (let number = 1; number <= 10; number++) {
      const { flight, answer } = game.pitch(number, {
        kind: game.kinds[0]!,
        target: { x: 0, y: 0 },
      });
      for (const by of MISREAD)
        // A bat at the right height swings at every time, the others at two that change by the pitch.
        for (const off of by ? [OFFS[number % 5]!, OFFS[(number + 2) % 5]!] : OFFS) {
          const aim = { x: flight.spot.x, y: flight.spot.y + RAISED + by };
          const swing: SwingAnswer = { swing: true, at: flight.arrives + off, aim, shape: { loft: 0 } }; // prettier-ignore
          swings.push({ event: answer(swing), off });
        }
    }
    // A few hundred swings, each with the bat and the ball as bodies.
  }, 60_000);

  it("is on top for grounders and under for the ones that go up or back", () => {
    const angles = { top: [] as number[], middle: [] as number[], under: [] as number[] };
    for (const { event } of swings) {
      const contact = contactOf(event);
      if (!contact) continue;
      const { angle, spray } = event.recorded!.launch!;
      // Straight up is 90 degrees and straight back 180, so a foul back from under counts as steeper.
      const isBack = contact.height === "under" && Math.abs(spray) > 90;
      angles[contact.height].push(isBack ? 180 - angle : angle);
    }
    for (const each of Object.values(angles)) expect(each.length).toBeGreaterThan(10);
    expect(Math.max(...angles.top)).toBeLessThan(8);
    expect(Math.min(...angles.middle)).toBeGreaterThan(-5);
    expect(Math.min(...angles.under)).toBeGreaterThan(8);
  });

  it("is perfect for most good swings, and never for a foul, a miss or a weak hit", () => {
    const perfect = swings.filter(({ event, off }) => isPerfect(event, off));
    expect(perfect.length).toBeGreaterThan(10);
    expect(perfect.every(({ event }) => event.outcome === "in_play" && isSolid(event))).toBe(true);
    // The other way round, a ball that was hit well was met on or close to its middle.
    for (const { event } of swings)
      if (isSolid(event)) expect(Math.abs(contactOf(event)!.low)).toBeLessThan(0.45);
  });
});
