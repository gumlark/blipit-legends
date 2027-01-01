import { repositoryPath } from "@blipit/testing/paths";
import { readFileSync } from "node:fs";
import { afterEach, expect, it, vi } from "vitest";

import { makeNamedMatchup } from "../testing/transcript";
import { createCommentaryWriter } from "../writer/index";
import { COMMERCIALS, CREDITS } from "../writer/phrases/commercials";
import type { RecordedManifest } from "./library";
import { createClipLibrary, keyOf } from "./library";

afterEach(() => {
  vi.unstubAllGlobals();
});

it.each(["television", "radio"] as const)(
  "uses Walt's tower spot on %s only until the corrected pregame take is available",
  async (style) => {
    const base = "/broadcast/booth/";
    const list: RecordedManifest = JSON.parse(
      readFileSync(repositoryPath("public/broadcast/booth/manifest.json"), "utf8"),
    );
    const credit = CREDITS.pregame.verticopolis;
    const fallback = COMMERCIALS.verticopolis[0];
    const initial = { ...makeNamedMatchup(4), gameInstanceId: "fixture-1" };
    const opening = async (stem: string) => {
      list.clips.play_by_play[keyOf(credit)] = stem;
      vi.stubGlobal("fetch", async () => Response.json(list));
      const library = createClipLibrary(base);
      await library.ready();
      expect(library.find("play_by_play", CREDITS.postgame.verticopolis)).toHaveLength(1);
      const writer = createCommentaryWriter(undefined, library);
      writer.reset(initial);
      return writer
        .write({
          event: {
            kind: "session",
            seq: 0,
            before: initial,
            after: initial,
            inning: 1,
            battingTeam: 0,
          },
          presented: initial,
          beat: "welcome",
          available: 25,
          style,
          significance: 0,
        })
        .filter((line) => line.text.includes("Verticopolis"));
    };
    const current = list.clips.play_by_play[keyOf(credit)];
    expect(current).toBe("f7e3f7a21a22");
    const old = await opening("6b6e6e494786");
    expect(old).toHaveLength(1);
    expect(old[0]).toMatchObject({ text: fallback, clips: [base + "3964cfae51eb.mp3"] });
    const updated = await opening(current);
    expect(updated).toHaveLength(1);
    expect(updated[0]).toMatchObject({ text: credit, clips: [base + "f7e3f7a21a22.mp3"] });
  },
);
