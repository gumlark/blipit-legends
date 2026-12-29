import { parseLook, parseTeamJersey, parseTeamLogo } from "@blipit/league";
import { withSeasonLock } from "@feat/league/utils/seasonLock";
import { appLog } from "@shared/utils/logger";

import { type BallgameDb, getDb } from "@storage/db";
import { generateTeamId } from "@storage/generateId";
import { SANCTIONED_WRITE_CTX, type SanctionedWriteContext } from "@storage/sanctionedWrite";
import {
  findStoredDocs,
  readStoredDocs,
  removeStoredDoc,
  withoutMeta,
  writeStoredDoc,
} from "@storage/storedDocs";
import type {
  CreateCustomTeamInput,
  CustomTeamMetadata,
  PlayerLook,
  PlayerRecord,
  TeamPlayer,
  TeamRecord,
  TeamRoster,
  TeamWithRoster,
  UpdateCustomTeamInput,
} from "@storage/types";

import { buildNewTeamDoc } from "./customTeamDocBuilder";
import {
  buildTeamFingerprint,
  exportCustomPlayer as exportCustomPlayerJson,
  exportCustomTeams as exportCustomTeamsJson,
  importCustomTeams as importCustomTeamsParser,
  type ImportCustomTeamsOptions,
  type ImportCustomTeamsResult,
  type ImportPlayerResult,
  parseExportedCustomPlayer as parseExportedCustomPlayerJson,
} from "./customTeamExportImport";
import { importPlayerIntoTeam, orchestrateTeamImport } from "./customTeamImportOrchestrator";
import {
  assembleRoster,
  removeTeamPlayerRecords,
  toTeamPlayer,
  writePlayerRecords,
} from "./customTeamPlayerDocs";
import { populateRoster } from "./customTeamRosterPersistence";
import {
  buildRoster,
  requireNonEmpty,
  requireTeamColors,
  sanitizeAbbreviation,
} from "./customTeamSanitizers";
import { CustomTeamGoneError, CustomTeamHasHistoryError, CustomTeamLockedError } from "./errors";
import { FREE_AGENT_TEAM_ID } from "./schemaV1";
import { findTeamsWithHistory } from "./teamHistory";

type GetDb = () => Promise<BallgameDb>;

const nameTakenReason = ({ name, metadata }: Pick<TeamRecord, "name" | "metadata">): string =>
  metadata?.archived
    ? `A hidden team is named "${name}". Bring it back in Manage Teams, or pick another name.`
    : `A team named "${name}" already exists. Team names must be unique.`;

/**
 * Module-level lock cache: a macrotask-scoped Set of team IDs currently enrolled
 * in active seasons. The cache is invalidated after one macrotask tick (setTimeout 0)
 * so repeated writes within the same async batch reuse the same DB query
 * result, while writes in subsequent event-loop turns always re-validate.
 */
let lockCache: Set<string> | null = null;
let lockCacheInvalidation: ReturnType<typeof setTimeout> | null = null;

/** From the disk, because this tab doesn't hear of a season that another one started. */
async function readLockedTeamIds(db: BallgameDb): Promise<Set<string>> {
  const seasons = await findStoredDocs(db.seasons, { status: "active" });
  return new Set(seasons.flatMap(({ leagues = [] }) => leagues.flatMap((l) => l.teamIds ?? [])));
}

export async function getLockedTeamIds(db: BallgameDb): Promise<Set<string>> {
  if (lockCache !== null) return lockCache;
  const lockedIds = await readLockedTeamIds(db);
  lockCache = lockedIds;
  // Invalidate after one macrotask tick so the cache is still reusable within
  // the current async batch (e.g. bulk writes), but never carries over to a
  // later event-loop turn.
  if (lockCacheInvalidation === null) {
    lockCacheInvalidation = setTimeout(() => {
      lockCache = null;
      lockCacheInvalidation = null;
    }, 0);
  }
  return lockedIds;
}

/** What can change during a season, since no game depends on it. */
const LOOKS: readonly string[] = [
  "colors",
  "logo",
  "jersey",
] satisfies (keyof UpdateCustomTeamInput)[];

/** Checks whether a team is locked (enrolled in an active season). Throws CustomTeamLockedError if so. */
async function assertTeamNotLocked(
  db: BallgameDb,
  teamId: string,
  ctx?: SanctionedWriteContext,
): Promise<void> {
  // If the caller holds the sanctioned-write capability, bypass the lock.
  // Explicitly check for the Symbol identity — any other non-undefined value
  // does NOT grant bypass (prevents accidental truthy-bypass bugs).
  if (ctx === SANCTIONED_WRITE_CTX) return;
  const lockedIds = await getLockedTeamIds(db);
  if (lockedIds.has(teamId)) {
    appLog.warn(`[customTeamStore] Write blocked: team ${teamId} is in an active season.`);
    throw new CustomTeamLockedError(teamId);
  }
}

/**
 * Resets the module-level lock cache for test isolation.
 *
 * The cache is shared across all `buildStore()` instances. Tests that use
 * multiple in-memory DBs (via `_createTestDb`) must call this between DB
 * instances to prevent stale lock data from one DB contaminating another.
 *
 * @internal — test use only. Follow the `_resetDbSingletonForTests` precedent.
 */
export function _resetLockCacheForTests(): void {
  lockCache = null;
  if (lockCacheInvalidation !== null) {
    clearTimeout(lockCacheInvalidation);
    lockCacheInvalidation = null;
  }
}

/** Who is on the team, but was not there yet when the caller read it: another tab added them. */
const joinedSince = (
  { lineup, bench = [], pitchers }: TeamRoster,
  update: NonNullable<UpdateCustomTeamInput["roster"]>,
): TeamPlayer[] => {
  if (!update.seenIds) return [];
  const listed = [update.lineup, update.bench, update.pitchers].flatMap((list) => list ?? []);
  const known = new Set([...update.seenIds, ...listed.map(({ id }) => id)]);
  return [...lineup, ...bench, ...pitchers].filter(({ id }) => !known.has(id));
};

function buildStore(getDbFn: GetDb) {
  return {
    /**
     * Returns all custom teams ordered by most recently updated.
     * Archived teams are excluded unless `includeArchived` is true.
     * Pass `withRoster: false` to skip roster hydration (populateRoster) for
     * callers that only need metadata such as name-uniqueness or fingerprint checks.
     */
    async listCustomTeams(filter?: {
      includeArchived?: boolean;
      withRoster?: boolean;
    }): Promise<TeamWithRoster[]> {
      const db = await getDbFn();
      // By what is on the disk, because another tab may have changed or deleted some.
      const docs = await findStoredDocs(db.teams, {}, { sort: [{ updatedAt: "desc" }] });
      const teams = docs.map((team) => withoutMeta(team) as unknown as TeamWithRoster);
      const filtered = filter?.includeArchived ? teams : teams.filter((t) => !t.metadata?.archived);
      if (filter?.withRoster === false) return filtered;
      return Promise.all(filtered.map((t) => populateRoster(db, t as unknown as TeamRecord)));
    },

    /** Returns a single custom team by id, or null if not found. */
    async getCustomTeam(id: string): Promise<TeamWithRoster | null> {
      const db = await getDbFn();
      const [team] = await readStoredDocs(db.teams, [id]);
      return team ? populateRoster(db, withoutMeta(team)) : null;
    },

    /**
     * Creates a new custom team.
     * Throws if a team with the same name (case-insensitive) already exists
     * to ensure team names remain unique within the local install. A generated team
     * may share its name with a team from another city.
     * @returns The generated team id.
     */
    async createCustomTeam(input: CreateCustomTeamInput, meta?: { id?: string }): Promise<string> {
      const name = requireNonEmpty(input.name, "name");
      const db = await getDbFn();

      // Enforce unique team names using the indexed `nameLowercase` field — O(log n)
      // instead of loading the full collection and scanning in JS.
      const sameName = await findStoredDocs(db.teams, { nameLowercase: name.toLowerCase() });
      // Generated teams are known by city and name, so there can be Boise and Toledo Marlins.
      const dup = sameName.find(
        (team) => !input.autogen || (team.city ?? "") === (input.city ?? ""),
      );
      if (dup) {
        throw new Error(nameTakenReason(dup));
      }
      const roster = buildRoster(input.roster);
      const id = meta?.id ?? generateTeamId();
      const doc = buildNewTeamDoc({ ...input, name }, id);
      await db.teams.insert(doc);
      // Write player docs into the dedicated players collection.
      // On failure, roll back the team doc so the state remains consistent.
      try {
        await writePlayerRecords(db, id, roster);
      } catch (err) {
        await db.teams
          .findOne(id)
          .exec()
          .then((d) => d?.remove())
          .catch(() => undefined);
        throw err;
      }
      return id;
    },

    /**
     * Updates an existing custom team.
     * Only provided fields are changed; omitted fields keep their current values.
     * Throws `CustomTeamLockedError` if the team is enrolled in an active season
     * unless a valid `SanctionedWriteContext` is provided. Changing only the team's looks
     * is always allowed, because they have no effect on the season.
     */
    async updateCustomTeam(
      id: string,
      updates: UpdateCustomTeamInput,
      ctx?: SanctionedWriteContext,
    ): Promise<void> {
      const db = await getDbFn();
      // What is on the disk, because another tab may have changed or deleted the team.
      const [saved] = await readStoredDocs(db.teams, [id]);
      if (!saved) throw new CustomTeamGoneError(id);

      // Enforce the roster-edit lock for teams in active seasons.
      const changed = Object.entries(updates).flatMap(([field, value]) =>
        value === undefined ? [] : [field],
      );
      const onlyLooks = changed.length > 0 && changed.every((field) => LOOKS.includes(field));
      if (!onlyLooks) await assertTeamNotLocked(db, id, ctx);

      const patch: Partial<TeamRecord> = {
        updatedAt: new Date().toISOString(),
      };

      if (updates.name !== undefined) {
        const newName = requireNonEmpty(updates.name, "name");
        // Enforce unique team names using the indexed `nameLowercase` field — O(log n)
        // instead of loading the full collection and scanning in JS.
        const nameLower = newName.toLowerCase();
        const sameName = await findStoredDocs(db.teams, { nameLowercase: nameLower });
        const dup = sameName.find((team) => team.id !== id);
        if (dup) {
          throw new Error(nameTakenReason(dup));
        }
        patch.name = newName;
        // Keep nameLowercase in sync for the indexed dedup field.
        patch.nameLowercase = newName.toLowerCase();
      }
      if (updates.abbreviation !== undefined)
        patch.abbreviation = sanitizeAbbreviation(updates.abbreviation);
      if (updates.nickname !== undefined) patch.nickname = updates.nickname;
      if (updates.city !== undefined) patch.city = updates.city;
      if (updates.slug !== undefined) patch.slug = updates.slug;
      if (updates.colors !== undefined) patch.colors = requireTeamColors(updates.colors);
      if (updates.logo !== undefined) patch.logo = parseTeamLogo(updates.logo);
      if (updates.jersey !== undefined) patch.jersey = parseTeamJersey(updates.jersey);
      if (updates.statsProfile !== undefined) patch.statsProfile = updates.statsProfile;
      if (updates.autogen !== undefined) patch.autogen = updates.autogen;

      if (updates.roster !== undefined) {
        const current = await populateRoster(db, saved);
        const late = joinedSince(current.roster, updates.roster);
        const bench = updates.roster.bench ?? current.roster.bench ?? [];
        const pitchers = updates.roster.pitchers ?? current.roster.pitchers;
        const newRoster = buildRoster({
          lineup: updates.roster.lineup ?? current.roster.lineup,
          bench: [...bench, ...late.filter(({ role }) => role !== "pitcher")],
          pitchers: [...pitchers, ...late.filter(({ role }) => role === "pitcher")],
        });
        // Replace player docs: upsert new docs first (safe), then remove any stale
        // docs whose composite IDs no longer appear in the new roster.
        const newDocIds = await writePlayerRecords(db, id, newRoster);
        await removeTeamPlayerRecords(db, id, newDocIds);
      }

      // Recompute fingerprint only when identity fields (name or abbreviation) change.
      // roster changes do not affect the fingerprint.
      if (updates.name !== undefined || updates.abbreviation !== undefined) {
        const merged: TeamWithRoster = {
          ...(saved as unknown as TeamWithRoster),
          ...(patch.name !== undefined && { name: patch.name }),
          ...(patch.abbreviation !== undefined && { abbreviation: patch.abbreviation }),
        };
        patch.fingerprint = buildTeamFingerprint(merged);
      }

      const isThere = await writeStoredDoc(db.teams, id, (now) =>
        now
          ? {
              ...now,
              ...patch,
              // Onto what is there now: another tab may have hidden the team.
              metadata: { ...now.metadata, ...updates.metadata } as CustomTeamMetadata,
            }
          : null,
      );
      if (!isThere) {
        // Another tab deleted it in the meantime, and the players just written belong to nobody.
        if (updates.roster !== undefined) await removeTeamPlayerRecords(db, id);
        throw new CustomTeamGoneError(id);
      }
    },

    /**
     * Deletes a custom team.
     * @param id  The team id to delete.
     * @param options.cascade  When `true` (default), also deletes all player docs belonging to this
     *   team. When `false`, player docs are detached (their `teamId` is set to `null`) so they
     *   become free agents and can be re-assigned or listed via `listFreePlayers()`.
     * @throws `CustomTeamLockedError` if the team is enrolled in an active season.
     * @throws `CustomTeamHasHistoryError` if the team has played: `setTeamHidden` is for those.
     */
    async deleteCustomTeam(id: string, options?: { cascade?: boolean }): Promise<void> {
      const cascade = options?.cascade ?? true;
      const db = await getDbFn();
      // No season can start with the team between the checks and the end.
      await withSeasonLock(async () => {
        if ((await readStoredDocs(db.teams, [id])).length === 0) return;
        if ((await readLockedTeamIds(db)).has(id)) throw new CustomTeamLockedError(id);
        if ((await findTeamsWithHistory(db, [id])).has(id)) throw new CustomTeamHasHistoryError(id);
        // The team first: if that fails, it still has its players.
        await removeStoredDoc(db.teams, id, {});
        if (cascade) {
          await removeTeamPlayerRecords(db, id);
        } else {
          const existing = await findStoredDocs(db.players, { teamId: id });
          await Promise.all(
            existing.map((player) =>
              writeStoredDoc(db.players, player.id, (now) =>
                now ? { ...now, teamId: FREE_AGENT_TEAM_ID } : null,
              ),
            ),
          );
        }
      });
    },

    /**
     * Takes a team off the lists it can be picked from, or puts it back. Its players, results and
     * stats stay. It is no edit, so `updatedAt` stays as well.
     * @throws `CustomTeamLockedError` when hiding a team that is enrolled in an active season.
     * @throws `CustomTeamGoneError` when it isn't there any more.
     */
    async setTeamHidden(id: string, isHidden: boolean): Promise<void> {
      const db = await getDbFn();
      await withSeasonLock(async () => {
        if (isHidden && (await readLockedTeamIds(db)).has(id)) throw new CustomTeamLockedError(id);
        let isThere = false;
        await writeStoredDoc(db.teams, id, (team) => {
          isThere = team !== undefined;
          return !team || (team.metadata?.archived ?? false) === isHidden
            ? null
            : { ...team, metadata: { ...team.metadata, archived: isHidden } };
        });
        if (!isThere) throw new CustomTeamGoneError(id);
      });
    },

    /** Those of these teams that have played, so that they can be hidden but not deleted. */
    async listTeamsWithHistory(ids: readonly string[]): Promise<Set<string>> {
      return findTeamsWithHistory(await getDbFn(), ids);
    },

    /**
     * Returns all player docs that are not assigned to any team (free agents).
     * These are players whose `teamId` is `FREE_AGENT_TEAM_ID` — created when a team is deleted
     * with `{ cascade: false }`.
     */
    async listFreePlayers(): Promise<PlayerRecord[]> {
      const db = await getDbFn();
      const docs = await db.players.find({ selector: { teamId: FREE_AGENT_TEAM_ID } }).exec();
      return docs.map((d) => d.toJSON() as PlayerRecord);
    },

    /** Whether the team is in a season now, so that only its colors, logo and jersey can change. */
    async isTeamLocked(id: string): Promise<boolean> {
      return (await getLockedTeamIds(await getDbFn())).has(id);
    },

    /** The teams that are in a season now. */
    async listLockedTeamIds(): Promise<Set<string>> {
      return getLockedTeamIds(await getDbFn());
    },

    /** The saved looks of these players, by player id, whatever team they are on now. */
    async listPlayerLooks(ids: readonly string[]): Promise<Record<string, PlayerLook>> {
      const db = await getDbFn();
      const players = await db.players.findByIds([...ids]).exec();
      return Object.fromEntries(
        [...players].flatMap(([id, player]) => {
          const look = parseLook(player.toJSON().look);
          return look ? [[id, look]] : [];
        }),
      );
    },

    /**
     * Exports the specified teams (by id) as a portable JSON string.
     * If `ids` is omitted, all non-archived teams are exported.
     */
    async exportCustomTeams(ids?: string[]): Promise<string> {
      if (ids) {
        // Use findByIds for O(1)-per-team PK lookups instead of loading all teams
        // then filtering in JS with ids.includes() which is O(n×m).
        const db = await getDbFn();
        const docsMap = await db.teams.findByIds(ids).exec();
        const teams = await Promise.all(
          Array.from(docsMap.values()).map((d) =>
            populateRoster(db, d.toJSON() as unknown as TeamRecord),
          ),
        );
        return exportCustomTeamsJson(teams);
      }
      const all = await this.listCustomTeams();
      return exportCustomTeamsJson(all);
    },

    /**
     * Exports a single player from a team as a portable signed JSON string.
     * @param teamId  The team the player belongs to.
     * @param playerId  The player's id within that team.
     * @throws If the team or player is not found.
     */
    async exportPlayer(teamId: string, playerId: string): Promise<string> {
      const db = await getDbFn();
      // Direct PK lookup — O(1) instead of loading the full team roster and
      // scanning the array with allPlayers.find().
      const [teamDoc, playerDoc] = await Promise.all([
        db.teams.findOne(teamId).exec(),
        db.players.findOne(playerId).exec(),
      ]);
      if (!teamDoc) throw new Error(`Team not found: ${teamId}`);
      const playerRecord = playerDoc?.toJSON() as PlayerRecord | undefined;
      if (!playerRecord || playerRecord.teamId !== teamId) {
        throw new Error(`Player not found: ${playerId} in team ${teamId}`);
      }
      return exportCustomPlayerJson(toTeamPlayer(playerRecord));
    },

    /**
     * Imports teams from a JSON string produced by `exportCustomTeams`.
     * Remaps IDs on collision and upserts all resulting teams into the DB.
     * When duplicate players are detected and `options.allowDuplicatePlayers` is
     * not true, returns `requiresDuplicateConfirmation: true` without importing
     * anything — the caller should prompt the user and retry with the flag set.
     * @returns A summary of created/remapped counts and duplicate warnings.
     * @note Name-uniqueness is NOT enforced on import. A team imported with the
     * same name as an existing team (but a different `id`) will be upserted
     * as a separate team. This is a known limitation of the fingerprint-based
     * deduplication strategy: fingerprints are id-scoped, so only the exact
     * same team (same id) is detected as a duplicate.
     */
    async importCustomTeams(
      json: string,
      options?: ImportCustomTeamsOptions,
    ): Promise<ImportCustomTeamsResult> {
      // Query team docs and player docs directly from the DB without calling
      // listCustomTeams() / populateRoster().  populateRoster() can write to
      // db.players and patch team docs (legacy backfill) as a side effect, so
      // even a blocked import (requiresDuplicateConfirmation: true) would mutate
      // the DB.  By reading collections directly we get the same roster data
      // without any writes.
      const db = await getDbFn();
      const rawTeamDocs = (await db.teams.find().exec()).map((d) => d.toJSON() as TeamRecord);
      // Query only the player docs that belong to our known teams using a $in
      // selector, then group them by teamId into a Map for O(1) lookup per team.
      // This avoids fetching free-agent / archived-team player docs and replaces
      // the previous O(teamCount × playerCount) filter loop.
      const teamIds = rawTeamDocs.map((t) => t.id);
      const playersByTeamId = new Map<string, PlayerRecord[]>();
      if (teamIds.length > 0) {
        const relevantPlayerDocs = (
          await db.players.find({ selector: { teamId: { $in: teamIds } } }).exec()
        ).map((d) => d.toJSON() as PlayerRecord);
        for (const doc of relevantPlayerDocs) {
          if (!doc.teamId) continue;
          const bucket = playersByTeamId.get(doc.teamId) ?? [];
          bucket.push(doc);
          playersByTeamId.set(doc.teamId, bucket);
        }
      }
      // Assemble rosters read-only from player records.
      const existing = rawTeamDocs.map((team) => {
        const teamPlayerRecords = playersByTeamId.get(team.id) ?? [];
        return { ...team, roster: assembleRoster(teamPlayerRecords) } as unknown as TeamWithRoster;
      });
      const result = importCustomTeamsParser(json, existing, undefined, options);
      if (!result.requiresDuplicateConfirmation) {
        for (const team of result.teams) {
          await orchestrateTeamImport(db, team);
        }
      }
      return result;
    },

    /**
     * Imports a single player from a signed player export bundle into a target team's roster.
     */
    async importPlayer(
      targetTeamId: string,
      playerJson: string,
      section: "lineup" | "bench" | "pitchers",
    ): Promise<ImportPlayerResult> {
      const player = parseExportedCustomPlayerJson(playerJson);

      // In v1, player.id IS the globalPlayerId.
      if (!player.id) {
        throw new Error("Imported player bundle must include a player id.");
      }

      const db = await getDbFn();
      const [saved] = await readStoredDocs(db.teams, [targetTeamId]);
      if (!saved) throw new Error(`Custom team not found: ${targetTeamId}`);
      const targetTeam = await populateRoster(db, withoutMeta(saved));

      return importPlayerIntoTeam(db, {
        player,
        targetTeamId,
        targetTeam,
        section,
        updateFn: (id, updates) => this.updateCustomTeam(id, updates),
      }).then((result) => {
        if (result.status === "sectionMismatch") {
          throw new Error(result.message);
        }
        return result;
      });
    },
  };
}

/** Default CustomTeamStore backed by the IndexedDB singleton. */
export const CustomTeamStore = buildStore(getDb);

/**
 * Factory for creating a CustomTeamStore with a custom db getter —
 * useful for tests where a fresh in-memory database should be injected.
 */
export const makeCustomTeamStore = (getDbFn: GetDb) => buildStore(getDbFn);
