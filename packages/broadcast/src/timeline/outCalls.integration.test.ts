import type { BoothBeat } from "@blipit/scene3d/timeline/types";
import { repositoryPath } from "@blipit/testing/paths";
import type { PitchEvent, PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { readFileSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

import { playGame } from "@test/helpers/broadcast";
import { playEngineGame } from "@test/helpers/engineBroadcast";

import type { ClipLibrary } from "../booth/recorded/library";
import { createClipLibrary } from "../booth/recorded/library";
import { airGame } from "../booth/testing/transcript";
import { buildPlayScript } from "./buildScript";
import type { PlayScript } from "./playScript";
import { TICKS } from "./recordedBall";

const SAVED = ["ground-ball-double-plays", "ground-ball-single-outs"];
/** Games without recorded positions, whose plays the picture works out by itself. */
const EARLIER = 3;
const GROUNDERS = /grounder/;
/** Games to look through for a double play as the engine turns it now. */
const LIVE = 10;

interface Play {
  name: string;
  event: PitchEvent;
  script: PlayScript;
  at: Partial<Record<BoothBeat, number>>;
}

interface Saved {
  shared: object;
  plays: { game: number; gone: string[]; event: PitchEvent }[];
}

/** The plays of a file, with the whole state before and after each put together again. */
const saved = (file: string): { name: string; event: PitchEvent }[] => {
  const path = `${repositoryPath("src/test/plays")}/${file}.json`;
  const { shared, plays: kept } = JSON.parse(readFileSync(path, "utf8")) as Saved;
  return kept.map(({ game, gone, event }) => {
    const before = { ...shared, ...event.before };
    const after = { ...before, ...event.after };
    for (const key of gone) delete (after as unknown as Record<string, unknown>)[key];
    return { name: `game ${game}`, event: { ...event, before, after } };
  });
};

const plays: Play[] = [];
const isTurned = ({ event }: Play): boolean => event.outs === 2;
let live: string[] = [];
const film = (name: string, event: PlayEvent): void => {
  if (event.kind !== "pitch" || !GROUNDERS.test(event.contact ?? "")) return;
  if (event.result !== "double_play" && event.result !== "fielders_choice") return;
  if (event.before.outs === 2 || event.outs > 2) return;
  const script = buildPlayScript(event, { stage: null, pacing: "realistic" });
  const at = Object.fromEntries(
    script.cues.flatMap((cue) => (cue.kind === "booth" ? [[cue.beat, cue.t]] : [])),
  );
  plays.push({ name: `${name}, event ${event.seq}`, event, script, at });
};
beforeAll(async () => {
  // Also loads the physics, whose movement profile the playback uses.
  await loadGameEngine();
  for (let seed = 1; seed <= LIVE && !plays.some(isTurned); seed++)
    for (const event of await playEngineGame(seed)) film(`live game ${seed}`, event);
  live = names(plays.filter(isTurned));
  for (const { name, event } of SAVED.flatMap(saved)) film(name, event);
  for (let seed = 1; seed <= EARLIER; seed++)
    playGame(seed).events.forEach((event) => film(`snapshot fixture ${seed}`, event));
}, 60_000);

/** Seconds between the two outs, where the engine recorded them. */
const apart = ({ event }: Play): number => {
  const steps = event.recorded?.steps ?? [];
  const [first, second] = steps.flatMap((s) => (s.type === "out" ? [s.out.tick / TICKS] : []));
  return second === undefined ? Infinity : second - first;
};
/** Now and then the outs are so close together that one call has to do for both. */
const isQuick = (play: Play): boolean => apart(play) < 1.25;
const doubled = () => plays.filter(isTurned);
const single = () => plays.filter(({ event }) => event.outs === 1);
const names = (some: Play[]) => some.map(({ name }) => name);

describe("the outs of a ground ball", () => {
  it("are looked at in a game played now, not only in saved plays", () => {
    expect(live.length).toBeGreaterThan(0);
  });

  it("get a cue each on a double play", () => {
    expect(doubled().length).toBeGreaterThan(15);
    const silent = doubled().filter((play) => !play.at.first_out && !isQuick(play));
    expect(names(silent)).toEqual([]);
    expect(names(doubled().filter(({ at }) => !at.second_out))).toEqual([]);
    expect(doubled().filter(isQuick).length / doubled().length).toBeLessThan(0.15);
  });

  it("start with the same cue when there is no second out, or silence would tell", () => {
    expect(single().length).toBeGreaterThan(8);
    expect(names(single().filter(({ at }) => at.second_out))).toEqual([]);
    // Now and then the play is over as soon as the runner is out.
    const quiet = single().filter(({ at }) => !at.first_out);
    expect(quiet.length / single().length).toBeLessThan(0.15);
  });

  it("are never called before they are made, and hardly after", () => {
    const wrong = plays.flatMap(({ name, event, at }) => {
      const outs = (event.recorded?.steps ?? []).flatMap((step) =>
        step.type === "out" ? [at.contact! + step.out.tick / TICKS] : [],
      );
      const cues = [at.first_out, at.second_out];
      return outs.flatMap((t, i) => {
        const cue = cues[i];
        if (cue === undefined) return [];
        return cue < t || cue > t + 0.15 ? [`${name}: out at ${t}, called at ${cue}`] : [];
      });
    });
    expect(wrong).toEqual([]);
  });

  it("are both called before the end of the play is public", () => {
    const late = doubled().filter(
      ({ at, script }) =>
        !((at.first_out ?? 0) < at.second_out! && at.second_out! < script.revealAt),
    );
    expect(names(late)).toEqual([]);
  });

  it("are told in one go at the fastest speed", () => {
    const [{ event }] = doubled();
    const { cues } = buildPlayScript(event, { stage: null, pacing: "fast" });
    const beats = cues.flatMap((cue) => (cue.kind === "booth" ? [cue.beat] : []));
    expect(beats).not.toContain("first_out");
    expect(beats).toContain("result");
  });
});

/** Reported by Gumlark: "make the double play call happen as the action happens". */
describe.each(["television", "radio"] as const)("a double play on %s", (style) => {
  let library: ClipLibrary;
  beforeAll(async () => {
    const list = readFileSync(`${repositoryPath("public/broadcast/booth")}/manifest.json`);
    vi.stubGlobal("fetch", async () => new Response(list));
    library = createClipLibrary("/");
    await library.ready();
  });
  afterAll(() => void vi.unstubAllGlobals());

  it.each(["recorded", "studio"])("is heard while it happens, in the %s voice", (voice) => {
    const recordings = voice === "recorded" ? library : undefined;
    const late = doubled().flatMap(({ name, event, at }) => {
      const aired = airGame([event], event.before, { style, library: recordings });
      const heardAt = (beat: BoothBeat) =>
        aired
          .filter((one) => one.beat === beat)
          .flatMap(({ heard }) => heard.map(({ text }) => text))
          .join(" ");
      const [first, second, after] = [
        heardAt("first_out"),
        heardAt("second_out"),
        heardAt("result"),
      ];
      const retold = /there's one|that's one|to second for one|for the price of one/i.test(after);
      return (first || !at.first_out) && second && !retold
        ? []
        : [`${name}: "${first}", "${second}", "${after}"`];
    });
    expect(late).toEqual([]);
  });

  it("starts the same way when the hitter is safe, and never becomes a double play", () => {
    const wrong = single()
      .filter(({ at }) => at.first_out)
      .flatMap(({ name, event }) => {
        const aired = airGame([event], event.before, { style, library });
        const said = aired.flatMap(({ lines }) => lines.map(({ text }) => text)).join(" ");
        const first = aired.find(({ beat }) => beat === "first_out")!;
        return first.heard.length && !/double play|turn two|\btwo outs\b/i.test(said)
          ? []
          : [`${name}: ${said}`];
      });
    expect(wrong).toEqual([]);
  });
});
