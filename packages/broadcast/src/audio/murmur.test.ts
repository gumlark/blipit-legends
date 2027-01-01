import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createStadiumAudio } from ".";
import { FakeAudioContext } from "./fakeAudio.testHelper";
import type { StadiumAudio } from "./types";

const settle = async () => {
  for (let i = 0; i < 30; i++) await Promise.resolve();
};

describe("the crowd behind the menu", () => {
  let audio: StadiumAudio;
  let game: FakeAudioContext;
  /** The crowd's own clock, or none if it never had to speak up. */
  const murmur = () => (FakeAudioContext.latest === game ? null : FakeAudioContext.latest);

  beforeEach(async () => {
    vi.useFakeTimers();
    vi.stubGlobal("AudioContext", FakeAudioContext);
    vi.stubGlobal("fetch", (url: string) =>
      Promise.resolve({
        ok: true,
        arrayBuffer: () => Promise.resolve({ name: /([^/]+)\.mp3$/.exec(url)![1] }),
      }),
    );
    audio = createStadiumAudio({ identity: "Mesa Foxes" });
    await audio.unlock();
    await settle();
    game = FakeAudioContext.latest!;
  });
  afterEach(() => {
    audio.dispose();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });
  const wait = () => vi.advanceTimersByTimeAsync(200);

  it("goes on with nothing but the hum, while the game's clock stands still", async () => {
    audio.playOrgan("half_inning", { maxDuration: 30 });
    audio.setPaused(true, true);
    await wait();
    expect(game.state).toBe("suspended");
    expect(murmur()!.state).toBe("running");
    expect(murmur()!.sounding().sort()).toEqual(["bed_high", "bed_low"]);
    expect(murmur()!.nodes.every(({ kind }) => ["gain", "source", "oscillator"].includes(kind)))
      .toBe(true); // prettier-ignore
  });

  it("hands over to the game when the menu closes", async () => {
    audio.setPaused(true, true);
    await wait();
    audio.setPaused(false);
    await wait();
    expect(game.state).toBe("running");
    expect(murmur()!.state).toBe("suspended");
    expect(murmur()!.sounding()).toEqual([]);
  });

  it("falls silent when the pause becomes the player's own, and comes back with the menu", async () => {
    audio.setPaused(true, true);
    await wait();
    audio.setPaused(true, false);
    await wait();
    expect(game.state).toBe("suspended");
    expect(murmur()!.state).toBe("suspended");
    audio.setPaused(true, true);
    await wait();
    expect(murmur()!.state).toBe("running");
    expect(murmur()!.sounding()).toHaveLength(2);
  });

  it("survives a menu that closes and opens again at once", async () => {
    audio.setPaused(true, true);
    await wait();
    audio.setPaused(false);
    audio.setPaused(true, true);
    await wait();
    expect(murmur()!.state).toBe("running");
    expect(murmur()!.sounding()).toHaveLength(2);
  });

  it("is not there for any other pause", async () => {
    audio.setPaused(true);
    await wait();
    expect(murmur()).toBeNull();
  });

  it("obeys the crowd's volume, from the menu too", async () => {
    audio.setVolume("crowd", 0);
    audio.setPaused(true, true);
    await wait();
    expect(murmur()).toBeNull();
    audio.setVolume("crowd", 0.5);
    await wait();
    expect(murmur()!.sounding()).toHaveLength(2);
    audio.setVolume("crowd", 0);
    await wait();
    expect(murmur()!.state).toBe("suspended");
  });

  it("comes in when its recording arrives with the menu already open", async () => {
    audio.dispose();
    let arrive = () => {};
    const arrived = new Promise<void>((resolve) => (arrive = resolve));
    vi.stubGlobal("fetch", async (url: string) => {
      await arrived;
      return {
        ok: true,
        arrayBuffer: () => Promise.resolve({ name: /([^/]+)\.mp3$/.exec(url)![1] }),
      };
    });
    audio = createStadiumAudio({ identity: "Mesa Foxes" });
    await audio.unlock();
    game = FakeAudioContext.latest!;
    audio.setPaused(true, true);
    await wait();
    expect(murmur()!.sounding()).toEqual([]);
    arrive();
    await settle();
    expect(murmur()!.sounding()).toHaveLength(2);
  });

  it("comes back with a tap after a phone call", async () => {
    audio.setPaused(true, true);
    await wait();
    murmur()!.state = "interrupted";
    await audio.unlock();
    expect(murmur()!.state).toBe("running");
    expect(murmur()!.sounding()).toHaveLength(2);
  });

  it("ends with the game", async () => {
    audio.setPaused(true, true);
    await wait();
    const crowd = murmur()!;
    audio.dispose();
    await wait();
    expect(crowd.sounding()).toEqual([]);
    audio.setPaused(true, true);
    await wait();
    expect(FakeAudioContext.latest).toBe(crowd);
  });
});
