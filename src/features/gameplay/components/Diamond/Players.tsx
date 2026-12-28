import * as React from "react";

import { battingSide } from "@blipit/broadcast/timeline/cast";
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

import { baseKeys } from "./fieldKey";
import { bags, markerSpot, playersAt, type Role } from "./markers";

const { colors } = theme;
function Marker({
  at,
  role,
  side = 1,
  detail = role,
}: {
  at: GroundPoint;
  role: Role;
  side?: number;
  detail?: string;
}) {
  const [x, z] = at;
  const [cx, cy] = markerSpot(at, role, side);
  return (
    <g stroke={colors.bgInputSm} strokeWidth="1.25" data-marker={role} data-detail={detail}>
      {(x !== cx || z !== cy) && <line pointerEvents="none" x1={x} y1={z} x2={cx} y2={cy} />}
      {role === "runner" || role === "batter" ? (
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

export function Players() {
  const current = useGameContext();
  const { event, tick } = useClassicPlay();
  const state = event?.before ?? current;
  const play = event?.kind === "pitch" || event?.kind === "steal" ? event : undefined;
  const track = playersAt(play?.recorded?.track, tick);
  const runners = track?.slice(DEFENSIVE_POSITIONS.length);
  const batter = React.useMemo(() => {
    const id =
      play?.batterId ?? resolveBatterPlayerId(state, state.atBat, state.batterIndex[state.atBat]);
    return { id, spot: batterSpot(battingSide(state, id)) };
  }, [state, play]);
  const occupied = (index: number) => !runners && state.baseLayout[index];
  return (
    <>
      {DEFENSIVE_POSITIONS.map((role, i) => (
        <Marker
          key={role}
          role={role}
          at={track?.[i]?.at ?? state.fielderSpots?.[role] ?? FIELDER_SPOTS[role]}
        />
      ))}
      {!state.gameOver && !runners?.some(({ id }) => id === batter.id) && (
        <Marker role="batter" at={batter.spot} side={Math.sign(batter.spot[0])} />
      )}
      {runners
        ? runners.map(({ id, at }) => (
            <Marker
              key={id}
              role="runner"
              detail={id === batter.id ? "hitterRunning" : runnerDetail(state, id)}
              at={at}
              side={id === batter.id ? Math.sign(batter.spot[0]) : -Math.sign(batter.spot[0])}
            />
          ))
        : bags.map((at, i) =>
            occupied(i) ? <Marker key={i} role="runner" detail={"runner" + i} at={at} /> : null,
          )}
      <g stroke={colors.bgInputSm} strokeWidth="1" strokeLinejoin="round">
        <path
          data-detail="home"
          d={`M${HOME} m0 2.6 l2.6 -2.6 v-2.6 h-5.2 v2.6 Z`}
          fill={colors.textPrimary}
        />
        {bags.map(([x, z], i) => (
          <path
            key={i}
            d={`M${x} ${z - 3.5} l3.5 3.5 l-3.5 3.5 l-3.5 -3.5 Z`}
            data-base={i + 1}
            data-detail={baseKeys[i]}
            fill={occupied(i) ? colors.baseOccupied : colors.baseAway}
          />
        ))}
      </g>
    </>
  );
}

function runnerDetail(state: State, id: string) {
  const base = state.baseRunnerIds?.indexOf(id) ?? -1;
  return base >= 0 && state.baseLayout[base] ? "runner" + base : "runner";
}
