import type { StadiumAudio } from "@blipit/broadcast/audio/types";
import { createFreshGameState } from "@feat/gameplay/context/initialState";
import type { PitchEvent } from "@feat/gameplay/context/playEvents";
import type { PracticePitch } from "@feat/gameplay/engineAdapter/practice";
import type { useDelivery } from "@feat/practice/pages/PitchingPracticePage/useDelivery";
import type { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { vi } from "vitest";

type Teams = ReturnType<typeof useCustomTeams>;

export const readOnlyTeams = (teams: Teams["teams"]): Teams => ({
  teams,
  loading: false,
  failed: false,
  createTeam: vi.fn<Teams["createTeam"]>().mockRejectedValue(Error("Practice cannot create teams")),
  updateTeam: vi.fn<Teams["updateTeam"]>().mockRejectedValue(Error("Practice cannot update teams")),
  deleteTeam: vi.fn<Teams["deleteTeam"]>().mockRejectedValue(Error("Practice cannot delete teams")),
  refresh: vi.fn<Teams["refresh"]>(),
});

/** A pitch down the middle, with no simulation or script building. */
export function middlePitch(
  kind: PracticePitch["flight"]["kind"],
  call: "ball" | "hitBatter" = "ball",
): PracticePitch & { event: PitchEvent } {
  const flight = { kind, speed: 38, arrives: 0.4, spot: { x: 0, y: 0 }, seen: { x: 0, y: 0 } };
  const before = createFreshGameState(["away", "home"]);
  const event: PitchEvent = {
    kind: "pitch",
    seq: 1,
    before,
    after: { ...before },
    inning: 1,
    battingTeam: 0,
    pitcherId: "pitcher",
    batterId: "batter",
    pitchType: null,
    location: null,
    outcome: "ball",
    result: call === "hitBatter" ? "walk" : null,
    swung: false,
    contact: null,
    recorded: {
      flight,
      call,
      swing: { swing: false },
      launch: null,
      path: null,
      track: null,
      steps: [],
    },
    moves: [],
    outs: 0,
    runs: 0,
    endsHalf: false,
    endsGame: false,
  };
  return { flight, event, answer: vi.fn<PracticePitch["answer"]>().mockReturnValue(event) };
}

/** Finish a delivery immediately, without loading a graphics context. */
export const instantDelivery = (cancel: () => void): typeof useDelivery => {
  const cue = vi.fn();
  return () => ({
    phase: "ready",
    pending: false,
    ratio: 1,
    counter: undefined,
    canvas: { current: null },
    reducedMotion: false,
    picture: undefined,
    progress: 1,
    again: vi.fn(),
    set: vi.fn(),
    cancel,
    cue,
    play: (_pitch, done) => done(),
  });
};

export const practiceAudio = () =>
  ({
    unlock: vi.fn<StadiumAudio["unlock"]>().mockResolvedValue(undefined),
    holdClips: vi.fn<StadiumAudio["holdClips"]>(),
    setVolume: vi.fn<StadiumAudio["setVolume"]>(),
    setPaused: vi.fn<StadiumAudio["setPaused"]>(),
    flush: vi.fn<StadiumAudio["flush"]>(),
    setListener: vi.fn<StadiumAudio["setListener"]>(),
    setOnAir: vi.fn<StadiumAudio["setOnAir"]>(),
    setExcitement: vi.fn<StadiumAudio["setExcitement"]>(),
    prepareSounds: vi.fn<StadiumAudio["prepareSounds"]>(),
    playSound: vi.fn<StadiumAudio["playSound"]>().mockReturnValue(null),
    playUmpire: vi.fn<StadiumAudio["playUmpire"]>(),
    playPlayer: vi.fn<StadiumAudio["playPlayer"]>(),
    playBench: vi.fn<StadiumAudio["playBench"]>(),
    playCrowd: vi.fn<StadiumAudio["playCrowd"]>(),
    playOrgan: vi.fn<StadiumAudio["playOrgan"]>().mockReturnValue(0),
    playCommercial: vi.fn<StadiumAudio["playCommercial"]>(),
    playClapAlong: vi.fn<StadiumAudio["playClapAlong"]>(),
    fadeOrgan: vi.fn<StadiumAudio["fadeOrgan"]>(),
    onMusic: vi.fn<StadiumAudio["onMusic"]>().mockReturnValue(vi.fn()),
    boothInput: vi.fn<StadiumAudio["boothInput"]>().mockReturnValue(null),
    dispose: vi.fn<StadiumAudio["dispose"]>(),
  }) satisfies StadiumAudio;
