import type { PlayEvent } from "@feat/gameplay/context/playEvents";
import { loadGameEngine } from "@feat/gameplay/engineAdapter";
import { reinitSeed } from "@shared/utils/rng";
import { existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import { playGame } from "@test/helpers/broadcast";
import { playEngineGame } from "@test/helpers/engineBroadcast";

import { CATALOG } from "./catalog";
import { pack, savedPlays } from "./savedPlays";
import type { Wanted } from "./wanted";

/** `yarn plays:save` runs this file with it, to write the plays instead of comparing them. */
const SAVE = Boolean(process.env.SAVE_PLAYS);

const fileOf = (name: string) => join(import.meta.dirname, `${name}.json`);
const listFiles = () =>
  readdirSync(import.meta.dirname)
    .filter((file) => file.endsWith(".json"))
    .map((file) => file.replace(/\.json$/, ""));

const games = new Map<string, Promise<PlayEvent[]>>();
/** Each game is played once, however many kinds of play come from it. */
const play = ({ from, weatherSeed }: Wanted, seed: number) => {
  const name = `${from} ${seed} ${weatherSeed}`;
  const cached = games.get(name);
  if (cached) return cached;
  // setTeams reads the app seed for weather, independently of the engine seed.
  if (from === "playEngineGame") reinitSeed((weatherSeed ?? seed).toString(36));
  const game = from === "playGame" ? Promise.resolve(playGame(seed).events) : playEngineGame(seed);
  games.set(name, game);
  return game;
};

const find = async (request: Wanted) => {
  const { seeds, wanted, count, leadUp = 1, followUp = 0, history } = request;
  const found: ReturnType<typeof pack>[] = [];
  for (const seed of seeds) {
    if (found.length >= count) break;
    const events = await play(request, seed);
    for (const [i, event] of events.entries()) {
      if (found.length >= count || !wanted(event, events[i - 1])) continue;
      const around = events.slice(Math.max(0, i - leadUp), i + 1 + followUp);
      found.push(pack({ seed, event, events: around }, history));
    }
  }
  return found;
};

beforeAll(async () => {
  await loadGameEngine();
});

describe("the saved plays", () => {
  it.each(Object.entries(CATALOG))("%s are what the engine plays today", async (name, wanted) => {
    const plays = await find(wanted);
    expect(plays, `the games of ${name} have too few of them: name other seeds`).toHaveLength(
      wanted.count,
    );
    const text = `[\n${plays.map((one) => JSON.stringify(one)).join(",\n")}\n]\n`;
    if (SAVE) writeFileSync(fileOf(name), text);
    // Not toEqual, which would print two whole games.
    const same = existsSync(fileOf(name)) && readFileSync(fileOf(name), "utf8") === text;
    expect(
      same,
      `${name}.json is not what the engine plays. If that is meant, run "yarn plays:save"`,
    ).toBe(true);
  });

  it("have no file that the catalog doesn't name", () => {
    const unknown = listFiles().filter((name) => !(name in CATALOG));
    if (SAVE) for (const name of unknown) rmSync(fileOf(name));
    expect(listFiles().filter((name) => !(name in CATALOG))).toEqual([]);
  });

  it("come out of their file as they went in", () => {
    const { events } = playGame(42);
    const around = events.slice(20, 24);
    const file = JSON.parse(
      JSON.stringify([pack({ seed: 42, event: around[2], events: around }, true)]),
    );
    const [saved] = savedPlays(file);
    expect(saved.events).toEqual(JSON.parse(JSON.stringify(around)));
    expect(saved.event).toBe(saved.events[2]);
  });
});
