import "fake-indexeddb/auto";

import {
  advance,
  type BatPhysics,
  type Game,
  keepUp,
  openSaved,
  saveGame,
  type Seat,
  type SwingAnswer,
} from "@blipit/engine";
import { trialBat } from "@blipit/engine/testing";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { practiceGame } from "./practice";
import { start } from "./simulation";

it("sends the same pitch and bat to impact in a seated game and in practice", async () => {
  const actual = await loadGamePhysics();
  const strike = vi.fn(actual.strike!);
  const measuredBat = vi.fn<NonNullable<BatPhysics["measuredBat"]>>(() => undefined);
  const physics = { ...actual, strike, measuredBat };
  const teams = structuredClone(startEngineGame().view());
  const id = teams.lineupOrder[0][0]!;
  const body = { heightCm: 186, weightKg: 95, bulk: 0, softness: 0 };
  teams.playerOverrides[0][id] = { ...teams.playerOverrides[0][id], physical: body };
  const sessionSeed = 7;
  const pitchNumber = 1;
  const practice = practiceGame(teams, sessionSeed, physics);
  const call = { kind: practice.kinds[0]!, target: { x: 0, y: 0 } };
  const pitch = practice.pitch(pitchNumber, call);

  // Each practice delivery has its own seed. The pitcher's form lasts for the session.
  const { running, view } = start(teams, sessionSeed + pitchNumber);
  running.game.setup.pitcherFormSeed = sessionSeed;
  const seats: Seat[] = [
    { side: 0, role: "player", id: view.lineupOrder[0][0]! },
    { side: 1, role: "player", id: view.rosterPitchers[1][view.activePitcherIdx[1]]! },
  ];
  const orders = seats.map((seat) => ({ do: "takeSeat", seat }) as const);
  const seated = advance(running.game, { orders, until: "now", physics });
  const asked = advance(seated.game, { until: "pitch", physics });
  if (asked.game.open?.kind !== "pitch") throw Error("Missing pitch decision");
  const thrown = advance(asked.game, {
    answer: { question: asked.game.open.id, by: "person", value: call },
    until: "pitch",
    physics,
  });
  const { open } = thrown.game;
  if (open?.kind !== "swing") throw Error("Missing swing decision");
  const event = thrown.events.find((item) => item.type === "pitch");
  expect(event?.flight).toEqual(pitch.flight);

  const cut = { swing: true, at: pitch.flight.arrives, aim: pitch.flight.spot } as const;
  const compare = (value: SwingAnswer, blows: number) => {
    measuredBat.mockClear();
    strike.mockClear();
    const practiceEvent = pitch.answer(value);
    const plans = measuredBat.mock.calls.slice();
    const paths = measuredBat.mock.results.slice();
    expect(plans).toHaveLength(value.swing === true ? 1 : 0);
    measuredBat.mockClear();
    const practiceCalls = strike.mock.calls.slice();
    expect(practiceCalls).toHaveLength(blows);
    strike.mockClear();
    const game = advance(thrown.game, {
      answer: { question: open.id, by: "person", value },
      until: "pitch",
      physics,
    });
    expect(measuredBat.mock.calls).toEqual(plans);
    expect(measuredBat.mock.results).toEqual(paths);
    expect(strike.mock.calls).toEqual(practiceCalls);
    return { practiceEvent, game };
  };
  compare({ swing: false }, 0);
  compare({ ...cut, swing: "check" }, 0);
  compare({ ...cut, at: cut.at + 0.2 }, 0);
  compare({ swing: "bunt" }, 0);
  const legacy = compare(cut, 1);
  expect(legacy.game.events).toEqual(
    advance(thrown.game, {
      answer: { question: open.id, by: "person", value: cut },
      until: "pitch",
      physics: actual,
    }).events,
  );

  measuredBat.mockImplementation(trialBat);
  const shaped = { ...cut, shape: { loft: 0 } };
  const { practiceEvent, game } = compare(shaped, 1);
  expect(measuredBat.mock.calls[0]![0]).toEqual(body);
  const swing = game.events.find((e) => e.type === "swing");
  expect(swing?.bat).toBeDefined();
  const launch =
    game.events.find((e) => e.type === "contact")?.launch ??
    game.events.find((e) => e.type === "call")?.deflection;
  expect(launch?.bat).toBeDefined();
  // This pitch clips the moving bat before the chosen time. The event
  // keeps the scheduled pose while the launch records the impact pose.
  expect(launch?.after).toBeLessThan(0);
  expect(swing?.bat?.pivot).not.toEqual(launch?.bat?.pivot);
  expect(practiceEvent.recorded?.launch).toEqual(launch);

  const waiting = keepUp(keepUp(keepUp(running, seated), asked), thrown);
  const reopened = openSaved(JSON.parse(JSON.stringify(saveGame(waiting))));
  if (!reopened.ok) throw Error(reopened.why);
  expect(reopened.running.game.setup.pitcherFormSeed).toBe(sessionSeed);
  const repeat = (from: Game) => {
    const again = advance(from, {
      answer: { question: open.id, by: "person", value: shaped },
      until: "pitch",
      physics,
    });
    const facts = (events: typeof again.events) =>
      events.filter((e) => e.type === "swing" || e.type === "call" || e.type === "contact");
    expect(facts(again.events)).toEqual(facts(game.events));
  };
  repeat(reopened.running.game);
  repeat({ ...thrown.game, setup: { ...thrown.game.setup, tracks: false } });

  // The same pitch was hittable with the original plan. A measured miss
  // must never give the batter another attempt with the old swing.
  measuredBat.mockImplementation((fit, by, answer) =>
    trialBat(fit, by, answer)!.map((part) => ({
      ...part,
      pivot: { ...part.pivot, y: part.pivot.y + 1 },
    })),
  );
  const miss = compare(shaped, 0);
  expect(miss.practiceEvent.outcome).toBe("swinging_strike");
  const raised = miss.game.events.find((e) => e.type === "swing");
  expect(raised?.bat?.pivot[1]).toBeCloseTo(swing!.bat!.pivot[1] + 1, 4);
  expect(miss.game.events).toContainEqual(expect.objectContaining({ call: "swingingStrike" }));
});
