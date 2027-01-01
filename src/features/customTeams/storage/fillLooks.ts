import { hasChosenHair, parseLook, playerLooks } from "@blipit/league";
import { getChangedDocumentsSince, type RxCollection, type RxDocumentData } from "rxdb";

import type { PlayerLook, PlayerRecord } from "@storage/types";

import { DEMO_TEAMS } from "../generation/demoTeams";

/** Demo players have the hair that is written down for them, on every device. */
const withDemoHair = (player: PlayerRecord, look: PlayerLook): PlayerLook => {
  const demo = DEMO_TEAMS.find(({ demoId }) => demoId === player.teamId)?.looks[player.name]?.look;
  const saved = parseLook(player.look);
  if (demo?.face !== look.face || (saved && hasChosenHair(saved))) return look;
  return { ...look, features: { ...saved?.features, ...demo.features } };
};

/** Adds what is new, so that whatever else is saved in a look stays, also from a newer version. */
const withHair = (player: PlayerRecord, look: PlayerLook): PlayerLook => {
  const { features, groomed } = withDemoHair(player, look);
  const base = parseLook(player.look) ? player.look! : look;
  return { ...base, features: { ...base.features, ...features }, groomed };
};

/**
 * Gives every player who has none a look, and saves it with them. Players from before looks were
 * saved get the one that 3D drew for them until then. Then everybody gets hair and a beard, once:
 * see `groom`. Demo players get those that are written down for them.
 *
 * Nothing else about a saved look or a player ever changes here, `updatedAt` included.
 *
 * It is safe to stop halfway or to run again. A player whom another tab writes to in the meantime
 * is left for the next load.
 *
 * @returns How many players got a look.
 */
export async function fillLooks(players: RxCollection<PlayerRecord>): Promise<number> {
  const { documents: stored } = await getChangedDocumentsSince(
    players.storageInstance,
    Number.MAX_SAFE_INTEGER,
  );
  const teams = new Map<string, RxDocumentData<PlayerRecord>[]>();
  for (const player of stored) {
    if (player._deleted) continue;
    const team = teams.get(player.teamId);
    if (team) team.push(player);
    else teams.set(player.teamId, [player]);
  }

  const writes = [...teams].flatMap(([teamId, team]) => {
    const without = team.filter(({ look }) => !parseLook(look)?.groomed);
    if (without.length === 0) return [];
    const ordered = [...team].sort((a, b) => a.orderIndex - b.orderIndex);
    const roster = {
      hitters: ordered.filter(({ section }) => section !== "pitchers"),
      pitchers: ordered.filter(({ section }) => section === "pitchers"),
    };
    const looks = playerLooks(teamId, roster, { seenBefore: true });
    return without.map((previous) => ({
      previous,
      document: { ...previous, look: withHair(previous, looks.get(previous.id)!) },
    }));
  });
  if (writes.length === 0) return 0;

  const { error } = await players.storageInstance.bulkWrite(writes, "fill-looks");
  const failure = error.find(({ status }) => status !== 409);
  if (failure) throw new Error(`Could not save a player's look (${failure.status})`);
  return writes.length - error.length;
}
