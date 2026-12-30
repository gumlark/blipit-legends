import * as React from "react";

import { battingSide, defenseOf } from "@blipit/broadcast/timeline/cast";
import {
  batterSpot,
  DEFENSIVE_POSITIONS,
  FIELDER_SPOTS,
  type GroundPoint,
  HOME,
} from "@blipit/scene3d/field/geometry";
import { useClassicPlay } from "@feat/gameplay/components/Ball/useClassicPlay";
import { type State, useGameContext } from "@feat/gameplay/context/index";
import { resolveBatterPlayerId } from "@feat/gameplay/context/resolveBatterPlayerId";
import { theme } from "@shared/theme";

import type { Projected } from "../Ball/project";
import { baseKeys, type MarkerRole, projectedDetail, projectedRole } from "./fieldKey";
import { bags, markerSpot, playersAt } from "./markers";
import { identity, Ring } from "./Selection";

const { colors } = theme;
function Marker({
  at,
  role,
  side = 1,
  detail = role,
  team,
  playerId,
}: {
  at: GroundPoint;
  role: MarkerRole;
  team: 0 | 1 | null;
  playerId: string | null;
  side?: number;
  detail?: string;
}) {
  const [x, z] = at;
  const [cx, cy] = role === "fielder" ? at : markerSpot(at, role, side);
  const offense = role === "runner" || role === "batter";
  const base = offense ? bags.findIndex(([bx, bz]) => Math.hypot(x - bx, z - bz) < 0.03) : -1;
  return (
    <g
      stroke={colors.bgInputSm}
      strokeWidth="1.25"
      data-marker={role}
      data-detail={detail}
      data-player-id={playerId}
      data-team={team}
      data-on-base={baseKeys[base]}
      data-x={x}
      data-z={z}
    >
      {(x !== cx || z !== cy) && <line pointerEvents="none" x1={x} y1={z} x2={cx} y2={cy} />}
      <Ring target={identity(detail, team, playerId)} x={cx} z={cy} />
      {offense ? (
        <path
          d={`M${cx} ${cy - 3.8} l3.6 6.5 h-7.2 Z`}
          fill={colors.accentBright}
          strokeLinejoin="round"
        />
      ) : (
        <circle cx={cx} cy={cy} r="3.15" fill={colors.bgInputSm} stroke={colors.baseAway} />
      )}
    </g>
  );
}

export const describeField = (state: State, playing: boolean) => {
  const runners = baseKeys.flatMap((name, i) => {
    if (!state.baseLayout[i]) return [];
    const id = state.baseRunnerIds?.[i];
    const who = id && state.playerOverrides?.[state.atBat]?.[id]?.nickname?.trim();
    return [`${who && who !== id ? who : "Runner"} on ${name}`];
  });
  return (
    "Baseball field, home plate at bottom. Circles show fielders. Triangles show hitters and runners. " +
    (playing ? "Bases at the start of the play. " : "") +
    (runners.length ? runners.join(", ") + "." : "Bases empty.")
  );
};

function projectedMarkers(actors: readonly Projected[], state: State, side: number) {
  const seen = new Set<string>();
  return actors.map((actor) => {
    const { team, playerId, at } = actor;
    const key = `${team}:${playerId ? "player:" + playerId : "role:" + actor.role}`;
    if (seen.has(key)) return null;
    seen.add(key);
    const role = projectedRole(state, actor);
    return (
      <Marker
        key={key}
        at={at}
        role={role}
        side={role === "batter" ? Math.sign(at[0]) || side : -side}
        team={team}
        playerId={playerId}
        detail={projectedDetail(actor, role)}
      />
    );
  });
}

export function Players() {
  const current = useGameContext();
  const { event, tick, actors } = useClassicPlay();
  const state = event?.before ?? current;
  const play = event?.kind === "pitch" || event?.kind === "steal" ? event : undefined;
  const track = actors === undefined ? playersAt(play?.recorded?.track, tick) : undefined;
  const runners = track?.slice(DEFENSIVE_POSITIONS.length);
  const batter = React.useMemo(() => {
    const id =
      play?.batterId ?? resolveBatterPlayerId(state, state.atBat, state.batterIndex[state.atBat]);
    return { id, spot: batterSpot(battingSide(state, id)) };
  }, [state, play]);
  const occupied = (index: number) => !runners && state.baseLayout[index];
  const defense = state.atBat === 0 ? 1 : 0;
  const legacy = actors === undefined;
  const lineup = React.useMemo(
    () => (legacy ? defenseOf(state, defense) : undefined),
    [legacy, state, defense],
  );
  return (
    <>
      <Bases />
      {actors !== undefined ? (
        projectedMarkers(actors, state, Math.sign(batter.spot[0]))
      ) : (
        <>
          {DEFENSIVE_POSITIONS.map((role, i) => (
            <Marker
              key={role}
              role={role}
              team={defense}
              playerId={track?.[i]?.id ?? lineup?.[role] ?? null}
              at={track?.[i]?.at ?? state.fielderSpots?.[role] ?? FIELDER_SPOTS[role]}
            />
          ))}
          {!state.gameOver && !runners?.some(({ id }) => id === batter.id) && (
            <Marker
              role="batter"
              at={batter.spot}
              side={Math.sign(batter.spot[0])}
              team={state.atBat}
              playerId={batter.id}
            />
          )}
          {runners
            ? runners.map(({ id, at }) => (
                <Marker
                  key={id}
                  role="runner"
                  team={state.atBat}
                  playerId={id}
                  detail={id === batter.id ? "hitterRunning" : runnerDetail(state, id)}
                  at={at}
                  side={id === batter.id ? Math.sign(batter.spot[0]) : -Math.sign(batter.spot[0])}
                />
              ))
            : bags.map((at, i) =>
                occupied(i) ? (
                  <Marker
                    key={i}
                    role="runner"
                    detail={"runner" + i}
                    at={at}
                    team={state.atBat}
                    playerId={state.baseRunnerIds?.[i] ?? null}
                  />
                ) : null,
              )}
        </>
      )}
    </>
  );
}

const Bases = React.memo(function Bases() {
  return (
    <g stroke={colors.bgInputSm} strokeWidth="1" strokeLinejoin="round">
      <path
        data-detail="home"
        d={`M${HOME} m0 2.6 l2.6 -2.6 v-2.6 h-5.2 v2.6 Z`}
        fill={colors.textPrimary}
      />
      <Ring target="home" x={HOME[0]} z={HOME[1]} />
      {bags.map(([x, z], i) => (
        <React.Fragment key={i}>
          <path
            d={`M${x} ${z - 3.5} l3.5 3.5 l-3.5 3.5 l-3.5 -3.5 Z`}
            data-base={i + 1}
            data-detail={baseKeys[i]}
            fill={colors.baseAway}
          />
          <Ring target={baseKeys[i]} x={x} z={z} />
        </React.Fragment>
      ))}
    </g>
  );
});

function runnerDetail(state: State, id: string) {
  const base = state.baseRunnerIds?.indexOf(id) ?? -1;
  return base >= 0 && state.baseLayout[base] ? "runner" + base : "runner";
}
