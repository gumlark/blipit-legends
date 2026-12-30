/** Every way onto a team must leave everybody with a saved look, and never change one. */
import { generateDefaultCustomTeamDraft, parseLook, type PlayerLook } from "@blipit/league";
import { generateSeasonTeams } from "@feat/league/autogen/generateSeasonTeams";
import { getRxStorageMemory } from "rxdb/plugins/storage-memory";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { BallgameDb } from "@storage/db";
import type { TeamPlayer, TeamWithRoster } from "@storage/types";
import { makePlayer } from "@test/helpers/customTeams";
import { createTestDb } from "@test/helpers/db";

import {
  editorReducer,
  editorStateToCreateInput,
  initEditorState,
} from "../components/CustomTeamEditor/editorState";
import { exportCustomPlayer } from "./customTeamExportImport";
import { makeCustomTeamStore } from "./customTeamStore";
import { saveGeneratedTeams } from "./generatedTeams";

let db: BallgameDb;
let store: ReturnType<typeof makeCustomTeamStore>;

beforeEach(async () => {
  db = await createTestDb(getRxStorageMemory());
  store = makeCustomTeamStore(() => Promise.resolve(db));
});

afterEach(async () => {
  await db.close();
});

const batter = (name: string, extra: Partial<TeamPlayer> = {}) =>
  makePlayer({ id: `pl_${name}`, name, ...extra } as Parameters<typeof makePlayer>[0]);
const create = (names: string[], name = "Home") =>
  store.createCustomTeam({ name, roster: { lineup: names.map((n) => batter(n)) } });
const lineupOf = async (id: string) => (await store.getCustomTeam(id))!.roster.lineup;
const looksOf = async (id: string): Promise<Record<string, PlayerLook | undefined>> =>
  Object.fromEntries((await lineupOf(id)).map((player) => [player.name, player.look]));

describe("looks of saved players", () => {
  it("are given to a new team, each with another face", async () => {
    const looks = Object.values(await looksOf(await create(["Ann", "Bo", "Cy"])));
    expect(looks.every(parseLook)).toBe(true);
    expect(new Set(looks.map((look) => look!.face)).size).toBe(3);
  });

  it("stay when teammates leave and join, and ratings and positions change", async () => {
    const id = await create(["Ann", "Bo", "Cy", "Di"]);
    const before = await looksOf(id);
    const batting = { contact: 10, power: 90, speed: 10, stamina: 90 };
    await store.updateCustomTeam(id, {
      roster: { lineup: [batter("Ed"), batter("Di", { position: "1B", batting }), batter("Bo")] },
    });
    const after = await looksOf(id);
    expect(after).toMatchObject({ Bo: before.Bo, Di: before.Di });
    expect([before.Bo!.face, before.Di!.face]).not.toContain(after.Ed!.face);
  });

  it("go along when a player is let go, and joins another team", async () => {
    const id = await create(["Ann", "Bo"]);
    const { Ann } = await looksOf(id);
    const [ann] = await lineupOf(id);
    await store.deleteCustomTeam(id, { cascade: false });
    const { look: _, ...withoutLook } = ann;
    const other = await create(["Cy"], "Other");
    await store.updateCustomTeam(other, {
      roster: { lineup: [batter("Cy"), withoutLook as TeamPlayer] },
    });
    expect((await looksOf(other)).Ann).toEqual(Ann);
  });

  it("are found by player, also for those who are on another team now", async () => {
    const id = await create(["Ann", "Bo"]);
    const { Ann, Bo } = await looksOf(id);
    await store.deleteCustomTeam(id, { cascade: false });
    expect(await store.listPlayerLooks(["pl_Ann", "pl_Bo", "pl_nobody"])).toEqual({
      pl_Ann: Ann,
      pl_Bo: Bo,
    });
  });

  it("go along in the file of one player", async () => {
    const id = await create(["Ann", "Bo"]);
    const [savedAnn, bo] = await lineupOf(id);
    const ann = {
      ...savedAnn,
      look: { ...savedAnn.look!, height: 190, heightForGame: true, weightKg: 92 },
    };
    await store.updateCustomTeam(id, { roster: { lineup: [ann, bo] } });
    const [persistedAnn] = await lineupOf(id);
    await store.deleteCustomTeam(id);
    const other = await create(["Cy"], "Other");
    await store.importPlayer(other, exportCustomPlayer(persistedAnn), "lineup");
    expect((await looksOf(other)).Ann).toEqual(ann.look);
  });

  it("go along in the file of a team", async () => {
    const id = await create(["Ann", "Bo"]);
    const [before, json] = [await looksOf(id), await store.exportCustomTeams([id])];
    await store.deleteCustomTeam(id);
    await store.importCustomTeams(json);
    const [team] = (await store.listCustomTeams()) as TeamWithRoster[];
    expect(await looksOf(team.id)).toEqual(before);
  });

  it("saves an edited look and carries its measurements through a team export", async () => {
    const id = await create(["Ann", "Bo"]);
    const [ann, bo] = await lineupOf(id);
    const features = {
      beard: "long",
      hair: "curly",
      hairLength: 0.4,
      eyeColor: "#4d7a3a",
    } as const;
    const measures = { height: 190, heightForGame: true, weightKg: 92, tint: 0.75 };
    const look = { ...ann.look!, ...measures, features, groomed: true };
    await store.updateCustomTeam(id, { roster: { lineup: [{ ...ann, look }, bo] } });
    expect((await looksOf(id)).Ann).toEqual(look);

    const json = await store.exportCustomTeams([id]);
    await store.deleteCustomTeam(id);
    await store.importCustomTeams(json);
    const [team] = (await store.listCustomTeams()) as TeamWithRoster[];
    expect((await looksOf(team.id)).Ann).toEqual(look);
  });

  /** Everybody has hair and a beard, and they aren't all alike. */
  const expectOwnHair = async (teamId: string) => {
    const { lineup, bench = [], pitchers = [] } = (await store.getCustomTeam(teamId))!.roster;
    const looks = [...lineup, ...bench, ...pitchers].map(({ look }) => look!);
    expect(looks.length).toBeGreaterThan(15);
    for (const look of looks)
      expect(look).toMatchObject({
        groomed: true,
        features: { hair: expect.any(String), beard: expect.any(String) },
      });
    const kinds = looks.map(({ features }) => `${features!.hair} ${features!.beard}`);
    expect(new Set(kinds).size).toBeGreaterThan(5);
  };

  // "Make the whole team for me" and "Fill them for me" in the team editor.
  it.each(["APPLY_DRAFT", "FILL_ROSTER"] as const)(
    "have hair and beards when the editor makes them up: %s",
    async (type) => {
      const draft = generateDefaultCustomTeamDraft("made up");
      const state = editorReducer(
        { ...initEditorState(), name: "Pickles", abbreviation: "PIC" },
        { type, draft },
      );
      await expectOwnHair(await store.createCustomTeam(editorStateToCreateInput(state)));
    },
  );

  it("have hair and beards in the teams that are made up for a league", async () => {
    const generated = generateSeasonTeams({
      ...{ count: 4, theme: "classic", parity: "balanced" },
      ...{ masterSeed: "league", autogenSubSeed: "hair" },
    });
    const ids = await saveGeneratedTeams(db, generated);
    expect(ids).toHaveLength(4);
    for (const id of ids) await expectOwnHair(id);
  });

  it("have hair and a beard when somebody adds them by hand", async () => {
    const id = await create(["Ann"]);
    const before = await looksOf(id);
    await store.updateCustomTeam(id, { roster: { lineup: [batter("Ann"), batter("New")] } });
    const { Ann, New } = await looksOf(id);
    expect(Ann).toEqual(before.Ann);
    expect(New).toMatchObject({
      groomed: true,
      features: { hair: expect.any(String), beard: expect.any(String) },
    });
  });

  it("get hair and a beard in a team from before players had them", async () => {
    const id = await create(["Ann", "Bo"]);
    const { features: _, groomed: __, ...old } = (await looksOf(id)).Ann!;
    const chosen = { ...old, features: { beard: "goatee" } as const };
    await store.deleteCustomTeam(id);
    const other = await store.createCustomTeam({
      name: "Older",
      roster: { lineup: [batter("Ann", { look: old }), batter("Bo", { look: chosen })] },
    });
    const { Ann, Bo } = await looksOf(other);
    expect(Ann).toMatchObject({ ...old, groomed: true });
    expect(Ann!.features).toMatchObject({ hair: expect.any(String), beard: expect.any(String) });
    expect(Bo).toEqual({ ...chosen, groomed: true });
  });

  it("are given to players from a file without any", async () => {
    const other = await create(["Cy"], "Other");
    await store.importPlayer(other, exportCustomPlayer(batter("Ann")), "lineup");
    const { Ann, Cy } = await looksOf(other);
    expect(parseLook(Ann)).toEqual(Ann);
    expect(Ann!.face).not.toBe(Cy!.face);
  });
});
