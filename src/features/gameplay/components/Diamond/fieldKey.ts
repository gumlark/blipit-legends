import { defenseOf } from "@blipit/broadcast/timeline/cast";
import { DEFENSIVE_POSITIONS, type DefensivePosition } from "@blipit/scene3d/field/geometry";
import type { State } from "@feat/gameplay/context/index";
import { resolveBatterPlayerId } from "@feat/gameplay/context/resolveBatterPlayerId";

import type { Projected } from "../Ball/project";
import type { Role } from "./markers";

const positions: Record<DefensivePosition, string> = {
  P: "Pitcher",
  C: "Catcher",
  "1B": "First baseman",
  "2B": "Second baseman",
  "3B": "Third baseman",
  SS: "Shortstop",
  LF: "Left fielder",
  CF: "Center fielder",
  RF: "Right fielder",
};

export const landmarks = {
  home: "Home plate",
  first: "First base",
  second: "Second base",
  third: "Third base",
  mound: "Pitcher’s mound",
  dirt: "Infield dirt",
  grass: "Grass",
  lines: "Foul lines",
  pole: "Foul pole",
  track: "Warning track",
  fence: "Outfield fence",
  stands: "Stands",
  dugout: "Dugout",
};
export const baseKeys = ["first", "second", "third"] as const;

export type MarkerRole = Role | "fielder";

/** A player walking off no longer has a fielding role in the script. Only use
 * a position actually assigned to that player, never the next side's lineup. */
export function projectedRole(state: State, actor: Projected): MarkerRole {
  const { team, playerId, role, offense } = actor;
  if (role === "batter" || role === "on_deck") return "batter";
  if (role === "relief") return "P";
  if (isPosition(role)) return role;
  if (offense) return "runner";
  if (team !== null && playerId) {
    if (state.rosterPitchers?.[team]?.includes(playerId)) return "P";
    const slot = state.lineupOrder?.[team]?.indexOf(playerId) ?? -1;
    const position =
      state.lineupPositions?.[team]?.[slot] || state.playerOverrides?.[team]?.[playerId]?.position;
    if (position && isPosition(position)) return position;
  }
  return "fielder";
}

function isPosition(role: string): role is DefensivePosition {
  return Object.hasOwn(positions, role);
}

/** Encode only the identity and role. Resolve names on hover or contact. */
export function projectedDetail(actor: Projected, role: MarkerRole) {
  const tag = actor.role === "on_deck" || actor.role.startsWith("runner_") ? actor.role : role;
  return `actor:${actor.team}:${tag}:${actor.playerId ?? ""}`;
}

export function fieldKey(state: State) {
  const offense = state.atBat;
  const defense = offense === 0 ? 1 : 0;
  const lineup = defenseOf(state, defense);
  const name = (side: 0 | 1, id: string | null, role: string) => {
    const nickname = id && state.playerOverrides?.[side]?.[id]?.nickname?.trim();
    const label = state.teamLabels?.[side]?.trim();
    const team = label && !label.startsWith("ct_") ? label : side === 0 ? "Visitors" : "Home team";
    return [nickname === id ? null : nickname, role, team].filter(Boolean).join(" · ");
  };
  const fielders: Record<string, string> = {};
  for (const role of DEFENSIVE_POSITIONS) {
    const id = lineup[role];
    // Missing assignments on older saves are filled for drawing only. A guessed
    // defensive slot must never become a claim about a named player.
    const slot = id ? (state.lineupOrder?.[defense]?.indexOf(id) ?? -1) : -1;
    const known =
      role === "P" ||
      (id &&
        (state.lineupPositions?.[defense]?.[slot] ||
          state.playerOverrides?.[defense]?.[id]?.position) === role);
    fielders[role] = name(defense, known ? id : null, positions[role]);
  }
  const batters: Record<string, string> = {};
  let hitterRunning = "Batter running";
  if (!state.gameOver) {
    const batter = resolveBatterPlayerId(state, offense, state.batterIndex[offense]);
    batters.batter = name(offense, batter, "Batter");
    hitterRunning = name(offense, batter, "Batter running");
  }
  baseKeys.forEach((base, i) => {
    if (state.baseLayout[i]) {
      batters["runner" + i] = name(offense, state.baseRunnerIds?.[i], "Runner from " + base);
    }
  });
  const labels: Record<string, string> = {
    ...landmarks,
    ...fielders,
    ...batters,
    runner: name(offense, null, "Runner"),
    ball: "Baseball",
    hitterRunning,
  };
  const describe = (key: string) => {
    if (!key.startsWith("actor:")) return labels[key];
    const [, side, role, id] = /^actor:([^:]+):([^:]+):(.*)$/.exec(key) ?? [];
    if (!role) return "";
    const base = baseKeys[Number(role.slice("runner_".length)) - 1];
    const title = isPosition(role)
      ? positions[role]
      : role === "on_deck"
        ? "On deck"
        : role === "batter"
          ? "Batter"
          : role === "fielder"
            ? "Fielder"
            : base
              ? "Runner from " + base
              : "Runner";
    return side === "0" || side === "1" ? name(side === "0" ? 0 : 1, id, title) : title;
  };
  return { labels, batters, fielders, describe };
}
