import type { StadiumAudio } from "@blipit/broadcast/audio/types";
import type { PracticePitch } from "@feat/gameplay/engineAdapter/practice";
import type { useDelivery } from "@feat/practice/pages/PitchingPracticePage/useDelivery";
import { vi } from "vitest";

/** A pitch down the middle, with no simulation or script building. */
export const middlePitch = (kind: PracticePitch["flight"]["kind"]): PracticePitch => ({
  flight: { kind, speed: 38, arrives: 0.4, spot: { x: 0, y: 0 }, seen: { x: 0, y: 0 } },
  answer: vi.fn<PracticePitch["answer"]>(),
});

/** Finish a delivery immediately, without loading a graphics context. */
export const instantDelivery = (cancel: () => void): typeof useDelivery => {
  const cue = vi.fn();
  return () => ({
    phase: "ready",
    pending: false,
    ratio: 1,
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
