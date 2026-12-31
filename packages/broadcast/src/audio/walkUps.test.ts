import type { BoothBeat } from "@blipit/scene3d/timeline/types";
import { describe, expect, it } from "vitest";

import { handPitch, handState } from "../testing/handPlays.testHelper";
import { walkingUp, walkUpSong } from "./walkUps";

const PLACES = Array.from({ length: 9 }, (_, place) => place);

describe("walk-up songs", () => {
  it.each(["Mesa Foxes", "Harbor Kites", "Dune Owls", "Lakeview Larks"])(
    "never return within three hitters at %s, and all of them are heard",
    (park) => {
      const songs = PLACES.map((place) => walkUpSong(park, place));
      songs.forEach((song, place) => {
        expect(song).not.toBe(songs[(place + 1) % 9]);
        expect(song).not.toBe(songs[(place + 2) % 9]);
      });
      expect(new Set(songs).size).toBe(4);
    },
  );

  it("go to the home hitter who comes up, and never to a visitor", () => {
    const place = (atBat: 0 | 1, ...beats: BoothBeat[]) =>
      walkingUp({
        event: handPitch({ before: handState({ atBat, batterIndex: [2, 6] }) }),
        cues: beats.map((beat, t) => ({ t, kind: "booth", beat })),
      });
    expect(place(1, "matchup", "windup", "result")).toBe(6);
    expect(place(1, "between_pitches", "windup", "result")).toBeNull();
    expect(place(0, "matchup", "windup", "result")).toBeNull();
  });
});
