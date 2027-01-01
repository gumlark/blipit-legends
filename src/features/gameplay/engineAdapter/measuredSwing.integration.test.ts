import "fake-indexeddb/auto";

import { advance, type Seat, type SwingAnswer } from "@blipit/engine";
import { expect, it, vi } from "vitest";

import { startEngineGame } from "@test/helpers/engine";

import { loadGamePhysics } from "./physics";
import { practiceGame } from "./practice";
import { start } from "./simulation";

it("sends the same pitch and bat to impact in a seated game and in practice", async () => {
  const actual = await loadGamePhysics();
  const strike = vi.fn(actual.strike!);
  const physics = { ...actual, strike };
  const teams = startEngineGame().view();
  const practice = practiceGame(teams, 7, physics);
  const call = { kind: practice.kinds[0]!, target: { x: 0, y: 0 } };
  const pitch = practice.pitch(1, call);

  // Practice starts a fresh game for pitch n with seed + n.
  const { running, view } = start(teams, 8);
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
    strike.mockClear();
    pitch.answer(value);
    const practiceCalls = strike.mock.calls.slice();
    expect(practiceCalls).toHaveLength(blows);
    strike.mockClear();
    advance(thrown.game, {
      answer: { question: open.id, by: "person", value },
      until: "pitch",
      physics,
    });
    expect(strike.mock.calls).toEqual(practiceCalls);
  };
  compare({ swing: false }, 0);
  compare({ ...cut, swing: "check" }, 0);
  compare({ ...cut, at: cut.at + 0.2 }, 0);
  compare(cut, 1);
});
