import { describe, expect, it } from "vitest";

import { walkUpSong } from "./walkUps";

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
});
