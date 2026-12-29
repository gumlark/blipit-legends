import {
  parseTeamJersey,
  seasonByPlayingTeam,
  type SeasonRecord,
  withRemappedLine,
} from "@blipit/league";
import { withNameLowercase } from "@feat/customTeams/storage/customTeamNameIndex";
import {
  ENGINE_EXPORT_VERSION,
  exportEngineGame,
  findCarriedFrom,
  forgetCarriedAt,
  listEngineSaves,
  readEngineGameFile,
  removeEngineGame,
  storeEngineGameFile,
} from "@feat/engineGames/storage/engineSaves";
import { saveToPushOut } from "@feat/saves/utils/saveAge";
import { appLog } from "@shared/utils/logger";

import { type BallgameDb, getDb } from "@storage/db";
import { fnv1a } from "@storage/hash";
import { findStoredDocs, readStoredDocs, removeStoredDoc } from "@storage/storedDocs";
import type {
  EventRecord,
  RxdbExportedSave,
  SaveRecord,
  TeamRecord,
  V2BundleHeader,
} from "@storage/types";

import { canonicalJSON } from "./canonicalJSON";
import { lastPlayedFirst } from "./saveLimit";
import type { V2BundleCollections } from "./types";

const RXDB_EXPORT_VERSION = 1 as const;
const RXDB_EXPORT_KEY = "ballgame:rxdb:v1";
export const RXDB_EXPORT_VERSION_V2 = 2 as const;
export const RXDB_EXPORT_KEY_V2 = "ballgame:rxdb:v2";

/** localStorage key for the import-in-progress tombstone. */
const IMPORT_IN_PROGRESS_KEY = "ballgame:import-in-progress:v1";
/** localStorage key for the epoch ms timestamp when the interrupted import started. */
const IMPORT_STARTED_AT_KEY_PREFIX = "ballgame:import-started-at:";

type GetDb = () => Promise<BallgameDb>;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/**
 * Validate event records from an imported save bundle.
 *
 * Checks that every entry is a well-typed object whose `saveId` matches the
 * parent save, whose `id` matches the `${saveId}:${idx}` pattern, and that
 * all indices are non-negative, unique, and form a contiguous sequence starting
 * at 0. Throws a descriptive Error on the first violation.
 *
 * @returns A sorted (ascending by `idx`) array of validated EventRecord objects.
 */
const validateImportedEvents = (events: unknown, saveId: string): EventRecord[] => {
  if (!Array.isArray(events)) throw new Error("Invalid save data: events must be an array");

  const seenIdx = new Set<number>();
  const seenIds = new Set<string>();
  const eventRecords: EventRecord[] = [];

  for (const event of events) {
    if (!isRecord(event)) throw new Error("Invalid save data: event entries must be objects");
    const { id, saveId: eventSaveId, idx, at, type, payload, ts, schemaVersion } = event;
    if (
      typeof id !== "string" ||
      eventSaveId !== saveId ||
      !Number.isInteger(idx) ||
      (idx as number) < 0 ||
      typeof at !== "number" ||
      typeof type !== "string" ||
      !isRecord(payload) ||
      typeof ts !== "number" ||
      typeof schemaVersion !== "number"
    ) {
      throw new Error("Invalid save data: event log is malformed");
    }
    if (id !== `${saveId}:${idx}`) {
      throw new Error("Invalid save data: event id does not match save and index");
    }
    if (seenIdx.has(idx as number) || seenIds.has(id)) {
      throw new Error("Invalid save data: duplicate event log entry");
    }
    seenIdx.add(idx as number);
    seenIds.add(id);
    eventRecords.push(event as unknown as EventRecord);
  }

  for (let idx = 0; idx < eventRecords.length; idx++) {
    if (!seenIdx.has(idx))
      throw new Error("Invalid save data: event log indices must be contiguous");
  }

  return eventRecords.sort((a, b) => a.idx - b.idx);
};

function buildStore(getDbFn: GetDb) {
  // Making and deleting saves happens one at a time. Two at once would push out the same
  // oldest save, or fail on each other's write. A failed write doesn't hold up the next one, which
  // is why this doesn't use RxDB's incremental writes: after one failure those never run again.
  let lastWrite: Promise<unknown> = Promise.resolve();
  const inTurn = <T>(write: () => Promise<T>): Promise<T> => {
    const result = lastWrite.then(write, write);
    lastWrite = result;
    return result;
  };

  /**
   * When the combined list is full, delete the least recently played save across both formats.
   *
   * @param newId The save to make room for, if it is stored already.
   */
  const makeRoom = async (db: BallgameDb, newId?: string): Promise<void> => {
    const all = [
      ...(await findStoredDocs<SaveRecord>(db.saves, {})),
      ...(await listEngineSaves(db)),
    ];
    const oldest = saveToPushOut(all.filter(({ id }) => id !== newId));
    if (oldest) await removeSave(db, oldest.id);
  };

  const removeEvents = async (db: BallgameDb, saveId: string): Promise<void> => {
    const events = await findStoredDocs<EventRecord>(db.events, { saveId });
    await Promise.all(events.map(({ id }) => removeStoredDoc(db.events, id, { payload: {} })));
  };
  /** A list rendered before conversion may still refer to the original snapshot id. */
  const currentIdOf = async (db: BallgameDb, saveId: string): Promise<string> => {
    const isThere =
      (await readStoredDocs(db.saves, [saveId])).length > 0 ||
      (await readStoredDocs(db.engineGames, [saveId])).length > 0;
    return isThere ? saveId : ((await findCarriedFrom(db, saveId))[0]?.id ?? saveId);
  };
  const removeClassicSave = async (db: BallgameDb, saveId: string): Promise<void> => {
    // Goes by the disk: another tab may have played on or deleted it, which this one hasn't heard.
    await removeStoredDoc(db.saves, saveId, {});
    await removeEvents(db, saveId);
  };
  const removeSave = async (db: BallgameDb, saveId: string): Promise<void> => {
    await removeClassicSave(db, saveId);
    await removeEngineGame(db, saveId);
  };

  return {
    /**
     * Store the session under this id before making room in the list. A failed write on a
     * full device must leave the existing saves intact.
     *
     * @param store Returns false when it stored nothing.
     */
    storeEngineGame(id: string, store: () => Promise<boolean>): Promise<boolean> {
      return inTurn(async () => {
        const isStored = await store();
        if (!isStored) return false;
        try {
          await makeRoom(await getDbFn(), id);
        } catch (err) {
          // One save too many does no harm, and the game itself is stored.
          appLog.warn("[saveStore] could not delete the oldest save:", err);
        }
        return true;
      });
    },

    /**
     * Permanently removes a save header and all its associated event documents.
     */
    async deleteSave(saveId: string): Promise<void> {
      return inTurn(async () => {
        const db = await getDbFn();
        await removeSave(db, await currentIdOf(db, saveId));
      });
    },

    /**
     * Delete a converted snapshot only if it is still present and unchanged since the read.
     */
    deleteMovedSave({
      id,
      updatedAt,
      progressIdx,
    }: SaveRecord): Promise<"deleted" | "changed" | "gone"> {
      return inTurn(async () => {
        const db = await getDbFn();
        const look = async () => {
          const [now] = await readStoredDocs(db.saves, [id]);
          if (!now) return "gone";
          return now.updatedAt === updatedAt && now.progressIdx === progressIdx ? null : "changed";
        };
        const before = await look();
        if (before) return before;
        // The plays go first: nothing would ever delete them once the save is gone.
        await removeEvents(db, id);
        const after = await look();
        if (after) return after;
        await removeStoredDoc(db.saves, id, {});
        return "deleted";
      });
    },

    /** Returns all save headers ordered by most recently updated. */
    async listSaves(): Promise<SaveRecord[]> {
      const db = await getDbFn();
      const docs = await db.saves.find({ sort: [{ updatedAt: "desc" }] }).exec();
      const classic = docs.map((d) => d.toJSON() as unknown as SaveRecord);
      return lastPlayedFirst([...classic, ...(await listEngineSaves(db))]);
    },

    /**
     * Exports a save as a self-contained signed JSON string bundling the save
     * header and all its event documents.  The result can be shared and later
     * restored with `importRxdbSave`.
     */
    async exportRxdbSave(saveId: string): Promise<string> {
      const db = await getDbFn();
      const engineGame = await exportEngineGame(db, await currentIdOf(db, saveId));
      if (engineGame !== null) return engineGame;
      const headerDoc = await db.saves.findOne(saveId).exec();
      if (!headerDoc) throw new Error(`Save not found: ${saveId}`);
      const header = headerDoc.toJSON() as unknown as SaveRecord;
      const eventDocs = await db.events
        .find({ selector: { saveId }, sort: [{ idx: "asc" }] })
        .exec();
      const events = eventDocs.map((d) => d.toJSON() as unknown as EventRecord);
      const sig = fnv1a(RXDB_EXPORT_KEY + JSON.stringify({ header, events }));
      const payload: RxdbExportedSave = {
        version: RXDB_EXPORT_VERSION,
        appVersion: import.meta.env?.VITE_APP_VERSION,
        header,
        events,
        sig,
      };
      return JSON.stringify(payload, null, 2);
    },

    /**
     * Imports a save from a JSON string produced by `exportRxdbSave`.
     * Verifies the signature, upserts the header, and bulk-upserts the events.
     * @returns The restored SaveRecord.
     */
    async importRxdbSave(json: string): Promise<SaveRecord> {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error("Invalid JSON");
      }
      if (!parsed || typeof parsed !== "object") throw new Error("Invalid save file");
      const bundle = parsed as Record<string, unknown>;
      const version = bundle["version"];
      if (typeof version !== "number")
        throw new Error(
          "Invalid save file: missing or unrecognized format. Please export a save from the app and try again.",
        );
      // Reject v2 bundles — they must be imported via importRxdbSaveV2.
      if (version === 2)
        throw new Error(
          "This save was created with a newer version of the app. Update first to import.",
        );
      if (version === ENGINE_EXPORT_VERSION) {
        const file = readEngineGameFile(bundle);
        return inTurn(async () => {
          // Like other imported saves, it may be one more than the limit, so nothing is deleted.
          await storeEngineGameFile(await getDbFn(), file);
          return file.save;
        });
      }
      if (version !== RXDB_EXPORT_VERSION) throw new Error(`Unsupported save version: ${version}`);
      const { header, events, sig } = bundle as unknown as Extract<
        RxdbExportedSave,
        { version: 1 }
      >;
      if (!header || typeof header !== "object" || typeof header.id !== "string")
        throw new Error("Invalid save data");
      const expectedSig = fnv1a(RXDB_EXPORT_KEY + JSON.stringify({ header, events }));
      if (sig !== expectedSig)
        throw new Error(
          "Save signature mismatch. The file may be corrupted or from a different app",
        );

      // Validate team ID fields are strings.
      if (typeof header.homeTeamId !== "string" || typeof header.awayTeamId !== "string") {
        throw new Error("Invalid save data: missing or non-string team identifiers");
      }

      // Reject saves that reference teams that don't exist locally.
      const db = await getDbFn();
      const uniqueTeamIds = [...new Set([header.homeTeamId, header.awayTeamId])];
      const teamDocs = await Promise.all(uniqueTeamIds.map((id) => db.teams.findOne(id).exec()));
      const missingCount = teamDocs.filter((d) => d === null).length;
      if (missingCount > 0) {
        const teamWord = missingCount === 1 ? "custom team" : "custom teams";
        const genericWord = missingCount === 1 ? "team" : "teams";
        throw new Error(
          `Cannot import save: ${missingCount} ${teamWord} used by this save ${missingCount === 1 ? "is" : "are"} not installed on this device. Import the missing ${genericWord} first via the Teams page, then retry the save import.`,
        );
      }

      const importedEvents = validateImportedEvents(events, header.id);

      const { matchupMode: _drop, ...headerRest } = header as unknown as Record<string, unknown>;
      const cleanHeader = { ...headerRest } as unknown as SaveRecord;
      await inTurn(async () => {
        await forgetCarriedAt(db, cleanHeader.id);
        await db.saves.upsert(cleanHeader);
        const existingEvents = await db.events
          .find({ selector: { saveId: cleanHeader.id } })
          .exec();
        await Promise.all(existingEvents.map((event) => event.remove()));
        if (importedEvents.length > 0) {
          await db.events.bulkInsert(importedEvents);
        }
      });
      return cleanHeader;
    },

    /**
     * Exports all collections as a v2 signed bundle JSON string.
     * The bundle contains: saves, events, customTeams (teams), seasons,
     * seasonTeams, seasonGames, seasonPlayerState.
     *
     * Signature: fnv1a(RXDB_EXPORT_KEY_V2 + canonicalJSON(header))
     * Per-collection arrays are sorted by `id` before signing (canonicalJSON
     * handles this automatically for object arrays with `id` fields).
     */
    async exportRxdbSaveV2(): Promise<string> {
      const db = await getDbFn();

      const [
        saveDocs,
        eventDocs,
        teamDocs,
        seasonDocs,
        seasonTeamDocs,
        seasonGameDocs,
        seasonPlayerStateDocs,
      ] = await Promise.all([
        db.saves.find().exec(),
        db.events.find().exec(),
        db.teams.find().exec(),
        db.seasons.find().exec(),
        db.seasonTeams.find().exec(),
        db.seasonGames.find().exec(),
        db.seasonPlayerState.find().exec(),
      ]);

      const collections: V2BundleCollections = {
        saves: saveDocs.map((d) => d.toJSON() as unknown as SaveRecord),
        events: eventDocs.map((d) => d.toJSON() as unknown as EventRecord),
        customTeams: teamDocs.map((d) => d.toJSON() as unknown),
        seasons: seasonDocs.map((d) => d.toJSON() as unknown),
        seasonTeams: seasonTeamDocs.map((d) => d.toJSON() as unknown),
        seasonGames: seasonGameDocs.map((d) => d.toJSON() as unknown),
        seasonPlayerState: seasonPlayerStateDocs.map((d) => d.toJSON() as unknown),
        seasonTransactions: [],
        gameHistory: [],
      } as unknown as V2BundleCollections;

      const header: V2BundleHeader = {
        exportedAt: Date.now(),
        appVersion: import.meta.env?.VITE_APP_VERSION ?? "unknown",
        rulesetVersion: await (async () => {
          try {
            const { CURRENT_RULESET_VERSION } = await import("@feat/league/ruleset");
            return CURRENT_RULESET_VERSION as number;
          } catch {
            return 1;
          }
        })(),
        collections,
      };

      const sig = fnv1a(RXDB_EXPORT_KEY_V2 + canonicalJSON(header));
      const payload: RxdbExportedSave = { version: RXDB_EXPORT_VERSION_V2, header, sig };
      return JSON.stringify(payload, null, 2);
    },

    /**
     * Imports a v2 bundle produced by `exportRxdbSaveV2`.
     *
     * Import order: customTeams → seasons → seasonTeams/seasonGames/seasonPlayerState
     *
     * Active-season collision: if an imported season with status='active' already
     * exists locally with the same id, the entire import is rejected.
     *
     * Completed-season id collision: the season id is suffixed with
     * `-imported-<shortToken>` and all child docs' seasonId references are rewritten.
     *
     * @returns The parsed V2BundleHeader on success.
     */
    async importRxdbSaveV2(json: string): Promise<V2BundleHeader> {
      let parsed: unknown;
      try {
        parsed = JSON.parse(json);
      } catch {
        throw new Error("Invalid JSON");
      }
      if (!parsed || typeof parsed !== "object") throw new Error("Invalid save file");
      const bundle = parsed as Record<string, unknown>;

      if (bundle["version"] !== RXDB_EXPORT_VERSION_V2)
        throw new Error("Invalid v2 bundle: wrong version field");

      const rawHeader = bundle["header"] as V2BundleHeader | undefined;
      const sig = bundle["sig"] as string | undefined;
      if (!rawHeader || typeof sig !== "string")
        throw new Error("Invalid save file: missing header or sig");

      const expectedSig = fnv1a(RXDB_EXPORT_KEY_V2 + canonicalJSON(rawHeader));
      if (sig !== expectedSig)
        throw new Error("This save file appears corrupted. Try re-exporting from the source.");

      // Import CURRENT_RULESET_VERSION lazily to avoid circular deps.
      let currentRulesetVersion = 1;
      try {
        // Dynamic import avoids circular dependency at module load time.
        const rulesetModule = await import("@feat/league/ruleset");
        currentRulesetVersion = rulesetModule.CURRENT_RULESET_VERSION;
      } catch {
        // Fall back to 1 if the module is unavailable (e.g., test environment).
        currentRulesetVersion = 1;
      }

      if (rawHeader.rulesetVersion > currentRulesetVersion)
        throw new Error("This save was created with a newer ruleset. Update the app first.");

      const importStartedAt = Date.now();

      // Write import-in-progress tombstone to localStorage.
      try {
        localStorage.setItem(IMPORT_IN_PROGRESS_KEY, "1");
        localStorage.setItem(`${IMPORT_STARTED_AT_KEY_PREFIX}${importStartedAt}`, "1");
      } catch {
        // localStorage unavailable — continue without tombstone.
      }

      try {
        const db = await getDbFn();
        const { collections } = rawHeader;

        // ── 1. seasons — collision check FIRST (before any writes) ─────────
        // No team can play in two seasons at once, so an active season is refused when one of its
        // teams is playing here already.
        const localActiveSeasons = await db.seasons.find({ selector: { status: "active" } }).exec();
        const playing = seasonByPlayingTeam(
          localActiveSeasons.map((d) => d.toJSON() as SeasonRecord),
        );

        const incomingSeasons: Array<Record<string, unknown>> = Array.isArray(collections.seasons)
          ? (collections.seasons as unknown as Array<Record<string, unknown>>)
          : [];
        const idRemap = new Map<string, string>(); // originalId → rewrittenId

        for (const season of incomingSeasons) {
          const seasonId = season["id"] as string;
          const isActive = season["status"] === "active";

          if (isActive) {
            const { leagues } = season as unknown as SeasonRecord;
            const busyIn = leagues
              .flatMap(({ teamIds }) => teamIds)
              .map((id) => playing.get(id))
              .find((local) => local !== undefined);
            if (busyIn) {
              throw new Error(
                `Teams of the season you are importing are playing in "${busyIn.name}". Finish or ` +
                  "abandon that season first.",
              );
            }
          }

          // Any season (active or completed) whose ID already exists locally gets
          // remapped to avoid overwriting local history on repeated imports.
          const existsLocally = !!(await db.seasons.findOne(seasonId).exec());
          if (existsLocally) {
            const shortToken = Math.random().toString(36).slice(2, 8);
            idRemap.set(seasonId, `${seasonId}-imported-${shortToken}`);
          }
        }

        // ── 2. customTeams (teams) — written after collision check ──────────
        if (Array.isArray(collections.customTeams) && collections.customTeams.length > 0) {
          await db.teams.bulkUpsert(
            (collections.customTeams as unknown as TeamRecord[]).map(({ jersey, ...rest }) => {
              // A jersey this version doesn't know can't be drawn.
              const known = parseTeamJersey(jersey);
              const team: TeamRecord = { ...rest, ...(known && { jersey: known }) };
              // Bundles can carry teams stored without `nameLowercase`, which hides them from lists.
              return typeof team.name === "string" ? withNameLowercase(team) : team;
            }),
          );
        }

        // Write seasons with potential id rewrites.
        for (const season of incomingSeasons) {
          const originalId = season["id"] as string;
          const rewrittenId = idRemap.get(originalId) ?? originalId;
          await db.seasons.upsert({
            ...withRemappedLine(season as unknown as SeasonRecord, idRemap),
            id: rewrittenId,
          });
        }

        // Rewrites seasonId AND id fields for all child collections.
        // seasonTeams and seasonGames use a plain id (not composite), but must
        // still be remapped so that re-importing the same bundle twice doesn't
        // silently overwrite the first import's child rows.
        const rewriteChildDoc = (
          doc: Record<string, unknown>,
          idSuffix?: string,
        ): Record<string, unknown> => {
          const sid = doc["seasonId"] as string | undefined;
          if (!sid || !idRemap.has(sid)) return doc;
          const newSeasonId = idRemap.get(sid)!;
          const oldId = doc["id"] as string | undefined;
          // For docs whose id starts with the old seasonId prefix, rewrite it.
          // Otherwise append the remap suffix to keep uniqueness.
          let newId: string | undefined;
          if (oldId?.startsWith(sid + ":")) {
            newId = newSeasonId + oldId.slice(sid.length);
          } else if (oldId) {
            newId = `${oldId}-${idSuffix ?? newSeasonId.slice(-6)}`;
          }
          return { ...doc, id: newId, seasonId: newSeasonId };
        };

        // ── 3. seasonTeams, seasonGames, seasonPlayerState ───────────────────
        const originalTeamDocs = Array.isArray(collections.seasonTeams)
          ? (collections.seasonTeams as unknown as Array<Record<string, unknown>>)
          : [];
        const incomingTeams = originalTeamDocs.map((d) => rewriteChildDoc(d));

        // Build a seasonTeamId remap from original IDs to post-rewrite IDs.
        // This is needed to fix FK references in seasonGames and seasonPlayerState
        // that point to seasonTeam.id values which were also rewritten above.
        const seasonTeamIdRemap = new Map<string, string>();
        originalTeamDocs.forEach((orig, i) => {
          const origId = orig["id"] as string | undefined;
          const newId = incomingTeams[i]?.["id"] as string | undefined;
          if (origId && newId && origId !== newId) {
            seasonTeamIdRemap.set(origId, newId);
          }
        });

        const incomingGames = Array.isArray(collections.seasonGames)
          ? (collections.seasonGames as unknown as Array<Record<string, unknown>>).map((d) => {
              const rewritten = rewriteChildDoc(d);
              const homeId = rewritten["homeSeasonTeamId"] as string | undefined;
              const awayId = rewritten["awaySeasonTeamId"] as string | undefined;
              return {
                ...rewritten,
                homeSeasonTeamId: (homeId && seasonTeamIdRemap.get(homeId)) ?? homeId,
                awaySeasonTeamId: (awayId && seasonTeamIdRemap.get(awayId)) ?? awayId,
              };
            })
          : [];
        const incomingPlayerStates = Array.isArray(collections.seasonPlayerState)
          ? (collections.seasonPlayerState as unknown as Array<Record<string, unknown>>).map(
              (d) => {
                const rewritten = rewriteChildDoc(d);
                const stId = rewritten["seasonTeamId"] as string | undefined;
                return {
                  ...rewritten,
                  seasonTeamId: (stId && seasonTeamIdRemap.get(stId)) ?? stId,
                };
              },
            )
          : [];

        await Promise.all([
          incomingTeams.length > 0
            ? db.seasonTeams.bulkUpsert(
                incomingTeams as unknown as Parameters<typeof db.seasonTeams.bulkUpsert>[0],
              )
            : Promise.resolve(),
          incomingGames.length > 0
            ? db.seasonGames.bulkUpsert(
                incomingGames as unknown as Parameters<typeof db.seasonGames.bulkUpsert>[0],
              )
            : Promise.resolve(),
          incomingPlayerStates.length > 0
            ? db.seasonPlayerState.bulkUpsert(
                incomingPlayerStates as unknown as Parameters<
                  typeof db.seasonPlayerState.bulkUpsert
                >[0],
              )
            : Promise.resolve(),
        ]);

        // ── 4. saves + events ────────────────────────────────────────────────
        if (Array.isArray(collections.saves) && collections.saves.length > 0) {
          const saves = collections.saves as Parameters<typeof db.saves.bulkUpsert>[0];
          await inTurn(() => db.saves.bulkUpsert(saves));
        }
        if (Array.isArray(collections.events) && collections.events.length > 0) {
          await db.events.bulkUpsert(
            collections.events as Parameters<typeof db.events.bulkUpsert>[0],
          );
        }

        // Clear tombstone on success.
        try {
          localStorage.removeItem(IMPORT_IN_PROGRESS_KEY);
          localStorage.removeItem(`${IMPORT_STARTED_AT_KEY_PREFIX}${importStartedAt}`);
        } catch {
          // Non-fatal.
        }

        return rawHeader;
      } catch (err) {
        // Clear tombstone on failure so the interrupted-import check doesn't
        // surface a false positive for a cleanly-rejected import.
        try {
          localStorage.removeItem(IMPORT_IN_PROGRESS_KEY);
          localStorage.removeItem(`${IMPORT_STARTED_AT_KEY_PREFIX}${importStartedAt}`);
        } catch {
          // Non-fatal.
        }
        throw err;
      }
    },

    /**
     * Checks for an interrupted v2 import tombstone in localStorage.
     * If found, removes orphaned `teams` docs that were written during the
     * interrupted import but are not referenced by any season.
     *
     * Call this on app startup after the DB is initialized.
     */
    async checkAndCleanupInterruptedImport(): Promise<void> {
      let inProgress = false;
      let startedAt = 0;
      try {
        inProgress = localStorage.getItem(IMPORT_IN_PROGRESS_KEY) === "1";
        // Find the most recent started-at key.
        for (let i = 0; i < localStorage.length; i++) {
          const key = localStorage.key(i);
          if (key && key.startsWith(IMPORT_STARTED_AT_KEY_PREFIX)) {
            const epoch = parseInt(key.slice(IMPORT_STARTED_AT_KEY_PREFIX.length), 10);
            if (!isNaN(epoch) && epoch > startedAt) startedAt = epoch;
          }
        }
      } catch {
        return; // localStorage unavailable.
      }

      if (!inProgress) return;

      // Remove orphaned teams: written after (startedAt - 5000) ms and not
      // referenced by any season's leagues[].teamIds.
      const db = await getDbFn();
      const allSeasons = await db.seasons.find().exec();
      const referencedTeamIds = new Set<string>();
      for (const season of allSeasons) {
        const leagues = (season.toJSON() as unknown as { leagues?: Array<{ teamIds?: string[] }> })
          .leagues;
        if (Array.isArray(leagues)) {
          for (const league of leagues) {
            if (Array.isArray(league.teamIds)) {
              for (const tid of league.teamIds) referencedTeamIds.add(tid);
            }
          }
        }
      }

      if (startedAt > 0) {
        // Remove orphaned teams: created at or after the import started and not
        // referenced by any season's leagues[].teamIds.
        // Using `startedAt` (not `startedAt - 5000`) to avoid incorrectly
        // deleting teams the user created just before triggering the import.
        const allTeams = await db.teams.find().exec();
        const orphans = allTeams.filter((t) => {
          const doc = t.toJSON() as unknown as { createdAt?: string | number; id: string };
          const created =
            typeof doc.createdAt === "number"
              ? doc.createdAt
              : doc.createdAt
                ? new Date(doc.createdAt).getTime()
                : 0;
          return created >= startedAt && !referencedTeamIds.has(doc.id);
        });
        await Promise.all(orphans.map((t) => t.remove()));
      }

      // Clear tombstone.
      try {
        localStorage.removeItem(IMPORT_IN_PROGRESS_KEY);
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && key.startsWith(IMPORT_STARTED_AT_KEY_PREFIX)) {
            localStorage.removeItem(key);
          }
        }
      } catch {
        // Non-fatal.
      }
    },
  };
}

/** Default SaveStore backed by the IndexedDB singleton. */
export const SaveStore = buildStore(getDb);

/**
 * Factory for creating a SaveStore with a custom db getter — useful for tests
 * where a fresh in-memory database should be injected.
 */
export const makeSaveStore = (getDbFn: GetDb) => buildStore(getDbFn);
