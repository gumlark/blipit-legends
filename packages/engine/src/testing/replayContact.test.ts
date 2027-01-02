import { beforeEach, expect, it, vi } from "vitest";

import type { Game } from "../contract";
import type { BatPhysics } from "../physics";
import { startPlay } from "../steps/play";
import { batterId, dice, emit, fielding, go, pitcherNow, startWork } from "../steps/work";
import { type RecordedContact, replayContact } from "./replayContact";

vi.mock(import("../steps/play"), () => ({ startPlay: vi.fn<typeof startPlay>() }));
vi.mock(import("../steps/work"), () => ({
  startWork: vi.fn<typeof startWork>(),
  batterId: vi.fn<typeof batterId>(),
  pitcherNow: vi.fn<typeof pitcherNow>(),
  fielding: vi.fn<typeof fielding>(),
  dice: vi.fn<typeof dice>(),
  emit: vi.fn<typeof emit>(),
  go: vi.fn<typeof go>(),
}));

const physics = { sweepSphereCapsule: vi.fn<BatPhysics["sweepSphereCapsule"]>() };
const spot = { x: 0, y: 0.2 };
const contact: RecordedContact = {
  flight: { kind: "slider", spot, seen: spot, speed: 38, arrives: 0.44 },
  swing: { swing: true, aim: spot, at: 0.43 },
  launch: { speed: 30, angle: -5, spray: 10 },
};

// Only the pitch state belongs to this helper. The mocked steps own the rest.
const beforePitch = (thisHalf?: number) =>
  ({
    phase: { at: "between" },
    now: {
      inning: 5,
      pitchNo: 67,
      going: null,
      teams: [{ pitches: 33, thisHalf }, { pitches: 34 }],
    },
  }) as Game;

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(startWork).mockImplementation((before) => ({
    game: structuredClone(before),
    events: [],
  }));
  vi.mocked(fielding).mockReturnValue(0);
  vi.mocked(batterId).mockReturnValue("H9");
  vi.mocked(pitcherNow, { partial: true }).mockReturnValue({ id: "A1" });
  vi.mocked(dice).mockReturnValue({ chance: () => 0.5, normal: () => 0 });
  vi.mocked(startPlay, { partial: true }).mockReturnValue({ tick: 0, start: "contact" });
});

it.each([
  { thisHalf: 7, after: -0.01, elapsed: 0.43, count: 8 },
  { thisHalf: undefined, after: undefined, elapsed: 0.44, count: 1 },
])(
  "starts live fielding after $elapsed seconds and charges only the fielding arm",
  ({ thisHalf, after, elapsed, count }) => {
    const before = beforePitch(thisHalf);
    const launch = after === undefined ? contact.launch : { ...contact.launch, after };
    const out = replayContact(before, { ...contact, launch }, physics);
    expect(before).toEqual(beforePitch(thisHalf));
    expect(out.game.now.pitchNo).toBe(68);
    expect(out.game.now.teams).toEqual([{ pitches: 34, thisHalf: count }, { pitches: 34 }]);
    expect(vi.mocked(emit).mock.calls.map(([, event]) => event)).toEqual([
      { type: "pitch", batter: "H9", pitcher: "A1", flight: contact.flight },
      { type: "swing", batter: "H9", answer: contact.swing },
      { type: "contact", batter: "H9", launch },
    ]);
    expect(dice).toHaveBeenCalledWith(out.game);
    expect(startPlay).toHaveBeenCalledWith(
      out.game,
      vi.mocked(dice).mock.results[0]!.value,
      {
        start: "contact",
        flight: elapsed,
        launch,
        going: null,
        batterRuns: true,
        bunt: false,
        away: null,
        outs: [],
      },
      true,
      physics,
    );
    expect(go).toHaveBeenCalledWith(out, {
      at: "live",
      play: { tick: 0, start: "contact" },
      count: null,
      decided: null,
      pitch: { flight: contact.flight, call: "inPlay", correct: true },
    });
  },
);

it.each(["finished", "before the first inning", "runner going"])(
  "rejects a pitch with the game state %s before emitting any events",
  (state) => {
    const before = beforePitch();
    if (state === "finished") before.phase = { at: "final" };
    if (state === "before the first inning") before.now.inning = 0;
    if (state === "runner going") before.now.going = "H8";
    expect(() => replayContact(before, contact, physics)).toThrow(
      "Expected a pitch with no runner going",
    );
    expect(emit).not.toHaveBeenCalled();
    expect(startPlay).not.toHaveBeenCalled();
    expect(go).not.toHaveBeenCalled();
  },
);
