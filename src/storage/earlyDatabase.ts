import {
  buildPlayerSig,
  buildTeamFingerprint,
  DEFAULT_BATTING_STAMINA,
  DEFAULT_PITCHING_STAMINA,
} from "@blipit/league";
import {
  getAllCollectionDocuments,
  type InternalStoreDocType,
  type RxCollection,
  type RxStorageInstance,
  writeSingle,
} from "rxdb";

import {
  addRawRecords,
  clearRawDatabaseIfUnchanged,
  getEarlyOriginalsName,
  getRawDatabaseName,
  readRawRecords,
} from "./rawIndexedDb";

type Row = Record<string, unknown> & { id: string };
type InternalStore = RxStorageInstance<InternalStoreDocType, unknown, unknown>;
type Strategy = (row: Record<string, unknown>) => unknown;
interface CollectionConfig {
  schema: { version: number };
  migrationStrategies?: Record<number, Strategy>;
}

/**
 * The collections of blipit.net's first week, until March 17, 2026, with their versions. A later
 * layout that reaches the same number under the same name can't be told apart, and a test says so.
 */
export const EARLY_VERSIONS: Record<string, number> = {
  saves: 2,
  customTeams: 4,
  players: 4,
  games: 1,
  playerGameStats: 0,
  pitcherGameStats: 1,
};
/** No later version has this one. While it's on record, the early records are still to be added. */
const MARKER = "customTeams";
/** What today's app calls a player without a team. */
const FREE_AGENTS = "team_free_agents";

const earlyCollections = async (store: InternalStore) => {
  const stored = await getAllCollectionDocuments(store);
  const isEarly = stored.some(
    ({ data }) => data.name === MARKER && data.version === EARLY_VERSIONS[MARKER],
  );
  return isEarly
    ? stored.filter(({ data }) => EARLY_VERSIONS[data.name] === data.version)
    : undefined;
};

/**
 * Moves the records of the app from before March 17, 2026 out of the way, unchanged. It numbered
 * its layouts higher than today's, so they would pass for those of a newer app.
 *
 * The originals stay on the device for good. They are all copied before the first one is cleared,
 * so this can be cut short anywhere. Call it before the collections are added.
 */
export async function setEarlyRecordsAside({
  internalStore,
  name: database,
}: {
  internalStore: unknown;
  name: string;
}): Promise<void> {
  const store = internalStore as InternalStore;
  const early = await earlyCollections(store);
  if (!early) return;
  const sourceOf = ({ data }: (typeof early)[number]) =>
    getRawDatabaseName(data.name, data.version, database);

  const records: Record<string, unknown[]> = {};
  const copy = async (collections: typeof early) => {
    const read: Record<string, unknown[]> = {};
    for (const collection of collections)
      read[collection.data.name] = await readRawRecords(sourceOf(collection), "docs");
    await addRawRecords(getEarlyOriginalsName(database), Object.keys(EARLY_VERSIONS), read);
    Object.assign(records, read);
  };
  await copy(early);

  for (const previous of early) {
    // A tab that still runs the early app may have written in between.
    while (!(await clearRawDatabaseIfUnchanged(sourceOf(previous), records[previous.data.name])))
      await copy([previous]);
    if (previous.data.name === MARKER) continue;
    await writeSingle(
      store,
      { previous, document: { ...previous, _deleted: true } },
      "set-early-records-aside",
    );
  }
}

const text = (value: unknown): string => (typeof value === "string" ? value : "");

type Section = "lineup" | "bench" | "pitchers";
const SECTIONS: Section[] = ["lineup", "bench", "pitchers"];

/** What the early app let a player do without, as an import of its team files fills it in. */
const withDefaults = (player: Row): Row => {
  const throws = player.role === "pitcher" || player.section === "pitchers";
  const { position, handedness, pitchingRole } = player;
  // The early app counted a missing value as 0, also towards the limit for all of them.
  const rating = player[throws ? "pitching" : "batting"] ? 0 : 50;
  const missing = !text(position).trim() || (throws && position === "P");
  const pitcherPosition = pitchingRole === "SP" ? "SP" : "RP";
  return {
    ...player,
    role: throws ? "pitcher" : "batter",
    position: missing ? (throws ? pitcherPosition : "DH") : position,
    handedness: handedness ?? "R",
    ...(throws
      ? {
          pitching: {
            ...{
              velocity: rating,
              control: rating,
              movement: rating,
              stamina: DEFAULT_PITCHING_STAMINA,
            },
            ...(player.pitching as object),
          },
        }
      : {
          batting: {
            ...{ contact: rating, power: rating, speed: rating, stamina: DEFAULT_BATTING_STAMINA },
            ...(player.batting as object),
          },
        }),
  };
};

/** What is in today's collections already. */
export interface Existing {
  teams: readonly { id: string; name: string; createdAt: string; updatedAt: string }[];
  /** Each player's team. */
  players: ReadonlyMap<string, string>;
}

/** Replaces ids in texts and keys, wherever one stands on its own, also as part of a longer key. */
const renameIds = <T>(value: T, names: ReadonlyMap<string, string>): T => {
  if (names.size === 0) return value;
  const ids = [...names.keys()].map((id) => id.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
  // The longest first, for one may begin with another. No lookbehind: Safari before 16.4 has none.
  const pattern = ids.sort((a, b) => b.length - a.length).join("|");
  const id = new RegExp(`(^|[^\\w-])(${pattern})(?![\\w-])`, "g");
  const rename = (words: string) =>
    words.replace(id, (_, before: string, old: string) => before + names.get(old)!);
  const walk = (one: unknown): unknown => {
    if (typeof one === "string") return rename(one);
    if (Array.isArray(one)) return one.map(walk);
    if (!one || typeof one !== "object") return one;
    return Object.fromEntries(
      Object.entries(one).map(([key, inner]) => [rename(key), walk(inner)]),
    );
  };
  return walk(value) as T;
};

const BEFORE = "before March 17";

/**
 * Tells the early teams apart from others that a newer app has made since on the same device, such
 * as the demo teams, whose ids are always the same. One that this made itself has the same dates.
 */
const renameTeams = (early: Record<string, Row[]>, existing: Existing): Record<string, Row[]> => {
  const teams = early.customTeams ?? [];
  const isOther = (team: Row, other: Existing["teams"][number]) =>
    other.createdAt !== team.createdAt || other.updatedAt !== team.updatedAt;
  const teamById = new Map(teams.map((team) => [team.id, team]));
  // Also of teams that were deleted early on, or their games would count for the newer team.
  const names = new Map(
    existing.teams
      .filter((other) => {
        const team = teamById.get(other.id);
        return !team || isOther(team, other);
      })
      .map(({ id }) => [id, `${id}_early`]),
  );
  const renamed = renameIds(early, names);
  return {
    ...renamed,
    customTeams: (renamed.customTeams ?? []).map((team) => {
      const name = text(team.name);
      const isTaken = existing.teams.some(
        (other) => other.name.toLowerCase() === name.toLowerCase() && isOther(team, other),
      );
      return isTaken ? { ...team, name: `${name} (${BEFORE})` } : team;
    }),
  };
};

const uniqueById = (rows: Row[]): Row[] => {
  const seen = new Set<string>();
  return rows.filter(({ id }) => !seen.has(id) && seen.add(id));
};

/** The early records, in the layout of version 0 of today's collections. */
export function convertEarlyRecords(
  original: Record<string, Row[]>,
  existing: Existing = { teams: [], players: new Map() },
): Record<string, Row[]> {
  // Teams were called "custom:ct_1" outside their own record. Players made in the editor had an id
  // that starts with "ep_", which today is for players not saved yet and changes on every save.
  const plain = JSON.parse(
    JSON.stringify(original)
      .replaceAll("custom:ct_", "ct_")
      .replace(/\bep_(\d+_\d+)\b/g, "p_$1"),
  ) as typeof original;
  const early = renameTeams(plain, existing);
  const teams = early.customTeams ?? [];
  const teamById = new Map(teams.map((team) => [team.id, team]));

  // Before the first look at a team, its players were still inside its own record.
  const withPlayers = new Set((early.players ?? []).map(({ teamId }) => teamId));
  const embedded = teams
    .filter(({ id }) => !withPlayers.has(id))
    .flatMap(({ id: teamId, roster }) =>
      SECTIONS.flatMap((section) =>
        ((roster as Record<string, Row[]> | undefined)?.[section] ?? []).map(
          (player, orderIndex): Row => ({
            ...player,
            ...{ id: `${teamId}:${player.id}`, playerId: player.id, teamId, section, orderIndex },
          }),
        ),
      ),
    );

  // A player's id was only unique within the team. The first one keeps it.
  const byTeam = new Map<string, string>();
  const byIdentity = new Map<unknown, string>();
  const taken = new Set<string>();
  const players = [...(early.players ?? []), ...embedded].map((row): Row => {
    const { playerId, globalPlayerId, playerSeed: _, sig: __, ...player } = row;
    const own = text(playerId) || row.id;
    const teamId = text(row.teamId) || FREE_AGENTS;
    const isFree = (id: string) =>
      !taken.has(id) && (existing.players.get(id) ?? teamId) === teamId;
    let id = isFree(own) ? own : row.id;
    for (let n = 2; !isFree(id); n++) id = `${row.id}_${n}`;
    taken.add(id);
    byTeam.set(`${text(row.teamId)}:${own}`, id);
    if (globalPlayerId && !byIdentity.has(globalPlayerId)) byIdentity.set(globalPlayerId, id);
    const team = teamById.get(text(row.teamId));
    const now = new Date(0).toISOString();
    const complete = withDefaults({ ...player, id });
    return {
      ...complete,
      teamId,
      fingerprint: buildPlayerSig(complete as unknown as Parameters<typeof buildPlayerSig>[0]),
      createdAt: team?.createdAt ?? now,
      updatedAt: team?.updatedAt ?? now,
      schemaVersion: 1,
    };
  });

  const statLine = (row: Row, key: unknown, own: unknown): Row => {
    const { playerKey: _, pitcherKey: __, pitcherId: ___, ...line } = row;
    const playerId =
      byTeam.get(`${line.teamId as string}:${text(own)}`) ??
      // Traded since, or on a team that is gone. The key was the same on every team.
      byIdentity.get(key) ??
      (text(key) || text(own));
    return { ...line, id: `${text(line.gameId)}:${text(line.teamId)}:${playerId}`, playerId };
  };

  /** The new ids of the players in a saved game. One that both teams share can't be told apart. */
  const renamedIn = (save: Row): Map<string, string> => {
    const names = new Map<string, string>();
    const shared = new Set<string>();
    for (const [key, id] of byTeam) {
      const team = [save.homeTeamId, save.awayTeamId].find((one) => key.startsWith(`${one}:`));
      if (!team) continue;
      const own = key.slice(`${team as string}:`.length);
      if (names.has(own)) shared.add(own);
      names.set(own, id);
    }
    return new Map([...names].filter(([own, id]) => own !== id && !shared.has(own)));
  };

  return {
    players,
    saves: (early.saves ?? []).map((save) => renameIds(save, renamedIn(save))),
    completedGames: early.games ?? [],
    // The same line could be on record twice, under two keys of the same player.
    batterGameStats: uniqueById(
      (early.playerGameStats ?? []).map((row) => ({
        ...statLine(row, row.playerKey, row.playerId),
        batting: { sacFlies: 0, ...(row.batting as object) },
      })),
    ),
    pitcherGameStats: uniqueById(
      (early.pitcherGameStats ?? []).map((row) => statLine(row, row.pitcherKey, row.pitcherId)),
    ),
    teams: teams.map(({ source: _, roster: __, teamSeed: ___, ...team }) => ({
      ...team,
      nameLowercase: text(team.name).toLowerCase(),
      fingerprint: buildTeamFingerprint(
        team as unknown as Parameters<typeof buildTeamFingerprint>[0],
      ),
    })),
  };
}

const stopped = (name: string, why: unknown) =>
  Object.assign(new Error(`Could not add the early ${name} (${String(why)})`), {
    code: "UPGRADE_STOPPED",
    parameters: { collection: name },
  });

/**
 * Adds what `setEarlyRecordsAside` set aside to today's collections. A record that is there
 * already stays as it is, so this can be cut short and run again. Call it once the collections are
 * up to date, and before anything else reads them.
 */
export async function addEarlyRecords(
  db: { internalStore: unknown; name: string; collections: object },
  configs: Record<string, CollectionConfig>,
): Promise<void> {
  const store = db.internalStore as InternalStore;
  const marker = (await earlyCollections(store))?.find(({ data }) => data.name === MARKER);
  if (!marker) return;

  const early: Record<string, Row[]> = {};
  for (const name of Object.keys(EARLY_VERSIONS)) {
    const rows = await readRawRecords(getEarlyOriginalsName(db.name), name);
    early[name] = (rows as Row[])
      .filter(({ _deleted }) => _deleted !== "1")
      .map(({ _meta, _rev, _deleted, _attachments, ...row }) => row as Row);
  }
  const collections = db.collections as Record<string, RxCollection<Row>>;
  const players = await collections.players.find().exec();
  const existing: Existing = {
    teams: (await collections.teams.find().exec()) as unknown as Existing["teams"],
    players: new Map(players.map(({ id, teamId }) => [id, teamId as string])),
  };
  let converted: ReturnType<typeof convertEarlyRecords>;
  try {
    converted = convertEarlyRecords(early, existing);
  } catch (err) {
    throw stopped("records", err);
  }
  for (const [name, rows] of Object.entries(converted)) {
    const { schema, migrationStrategies } = configs[name];
    const records: Row[] = [];
    for (const old of rows) {
      let row: unknown = old;
      for (let version = 1; row && version <= schema.version; version++)
        row = await migrationStrategies![version](row as Row);
      if (row) records.push(JSON.parse(JSON.stringify(row)) as Row);
    }
    const { error } = await collections[name].bulkInsert(records);
    const failure = error.find(({ status }) => status !== 409);
    if (failure) throw stopped(name, failure.status);
  }
  await writeSingle(
    store,
    { previous: marker, document: { ...marker, _deleted: true } },
    "early-records-added",
  );
}
