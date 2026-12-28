import { defenseOf } from "@blipit/broadcast/timeline/cast";
import { DEFENSIVE_POSITIONS, type DefensivePosition } from "@blipit/scene3d/field/geometry";
import type { State } from "@feat/gameplay/context/index";
import { resolveBatterPlayerId } from "@feat/gameplay/context/resolveBatterPlayerId";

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
  return { labels, batters, fielders };
}
