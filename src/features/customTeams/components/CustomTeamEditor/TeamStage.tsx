import * as React from "react";

import UniformModel, { type PhotoAlbum } from "@blipit/broadcast/components/UniformModel";
import { canRun3D } from "@blipit/broadcast/support";
import { throwingHand } from "@blipit/broadcast/timeline/cast";
import { catcherMaskOf, surnameOf } from "@blipit/league";
import type { UniformPlayer, UniformShot } from "@blipit/scene3d/renderer/UniformScene";
import { resolvePitcherHandedness } from "@feat/gameplay/context/handednessMatchup";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import { savesData } from "@shared/utils/savesData";
import { TEAM_COLOR_OPTIONS, teamColorsOf } from "@shared/utils/teamColors";

import type { PlayerLook } from "@storage/types";

import {
  type EditorBatterPlayer,
  type EditorPlayer,
  type EditorState,
  logoChoiceOf,
} from "./editorState";
import { positionName } from "./playerConstants";
import { hasPhoto, keepPhoto, photoOf, takePhotos } from "./playerPhotos";
import PlayerPicture from "./PlayerPicture";
import { PlayerDrawing, StillFace } from "./playerStyles";
import { GenerateBtn } from "./styles";
import UniformPreview, { lettersOf } from "./UniformPreview";
import { DrawingFrame, PictureNote, StageFrame, UniformChoices } from "./workspaceStyles";

type Props = {
  teamId: string;
  state: EditorState;
  /** Shows this player alone, instead of the team's uniforms on two of them. */
  player?: EditorPlayer;
  looks: ReadonlyMap<string, PlayerLook>;
  savedNumbers: ReadonlyMap<string, number>;
  /** The part of that player to look at. */
  shot?: UniformShot;
  /** Shows them with a bat, whatever they play. */
  withBat?: boolean;
  /** Shows a catcher in the mask that he plays in. */
  withMask?: boolean;
  tab?: string;
};

const colorName = (value: string): string =>
  TEAM_COLOR_OPTIONS.find((option) => option.value === value)?.name ?? "Custom color";

const holdsAt = (position: string): UniformPlayer["holds"] =>
  (({ DH: "bat", C: "mitt", "1B": "first" }) as const)[position] ?? "glove";

const armOf = (player: EditorPlayer): "L" | "R" => {
  if (player.role === "pitcher") return resolvePitcherHandedness(player.handedness, player.id);
  return throwingHand(player.handedness, player.throwingHand);
};

/** One player with a glove for the home uniform and one with a bat for the road. */
const pairFrom = (lineup: readonly EditorBatterPlayer[]): [EditorPlayer, EditorPlayer] | null => {
  const fielder = lineup.find(({ position }) => position === "SS") ?? lineup[0];
  const others = lineup.filter((player) => player !== fielder);
  const batter = others.find(({ position }) => position === "CF") ?? others[0];
  return batter ? [fielder, batter] : null;
};

export const TeamStage: React.FunctionComponent<Props> = ({
  teamId,
  state,
  player,
  looks,
  savedNumbers,
  shot = "waist",
  withBat = false,
  withMask = false,
  tab,
}) => {
  const isDesktop = useMediaQuery(mq.desktop);
  const [canShow3D] = React.useState(canRun3D);
  const [defer3D] = React.useState(savesData);
  const [wants3D, setWants3D] = React.useState(!defer3D);
  const [teamSite, setTeamSite] = React.useState<"both" | "home" | "road">("both");
  const [playerSite, setPlayerSite] = React.useState<"home" | "road">("home");
  const site = player ? playerSite : teamSite;
  const { name, city, jersey, abbreviation } = state;
  const colors = teamColorsOf({ id: teamId, colors: state.colors });
  const team = { id: teamId, name, city, logo: logoChoiceOf(state), jersey };

  const uniformed = (one: EditorPlayer, bats = false): UniformPlayer => {
    const holds = bats ? "bat" : holdsAt(one.position);
    const number = one.jerseyNumber ?? savedNumbers.get(one.id);
    return {
      id: `${teamId}:${one.id}`,
      lastName: surnameOf(one.name),
      number: number === undefined ? "" : `${number}`,
      look: looks.get(one.id),
      holds,
      side: holds === "bat" ? (one.handedness === "L" ? "L" : "R") : armOf(one),
    };
  };
  const pair = pairFrom(state.lineup);
  // A helmet and a catcher's mask cover what grows, so hair is always picked under a cap.
  const inCap = shot === "hair";
  const players = player
    ? [
        inCap
          ? { ...uniformed(player), holds: "glove" as const, side: armOf(player) }
          : {
              ...uniformed(player, withBat),
              ...(withMask && { mask: catcherMaskOf(player.id, looks.get(player.id)) }),
            },
      ]
    : pair && [uniformed(pair[0]), uniformed(pair[1], true)];
  const uniform = site === "both" ? "home and road uniforms" : site + " uniform";
  const label = player
    ? `${[player.name.trim() || "New player", positionName(player.position)].filter(Boolean).join(", ")}, in the ${uniform}`
    : `${site === "both" ? "Players" : "Player"} in the ${uniform}, ${colorName(colors.primary)} and ${colorName(colors.secondary)}`;
  const shows3D = canShow3D && wants3D;
  const face = player && looks.get(player.id)?.face;
  // Everybody's photo needs everybody's face, which is more than they were told 3D would load.
  const hasPhotos = shows3D && !defer3D;
  React.useEffect(() => {
    takePhotos(hasPhotos);
    return () => takePhotos(false);
  }, [hasPhotos]);
  const photoTeam = { ...team, colors, abbreviation: abbreviation.trim() };
  const everybody = [...state.lineup, ...state.bench, ...state.pitchers];
  // The list beside an open player has everybody's face, if there is one.
  const others = isDesktop ? everybody.filter(({ id }) => id !== player?.id) : [];
  const wanted = player ? [player, ...others] : everybody;
  const album: PhotoAlbum = {
    players: wanted.map((one) => uniformed(one)),
    has: (one) => hasPhoto(one.id, photoOf(one.look, photoTeam)),
    keep: (one, url) => keepPhoto(one.id, { of: photoOf(one.look, photoTeam), url }),
    fail: () => takePhotos(false),
  };
  const uniforms = (
    <UniformPreview team={team} colors={colors} abbreviation={abbreviation} selected={site} />
  );
  const drawing = (
    <DrawingFrame>
      {face ? (
        <PlayerDrawing>
          <StillFace>
            <PlayerPicture person={`${teamId}:${player.id}`} face={face} />
          </StillFace>
          {uniforms}
        </PlayerDrawing>
      ) : (
        uniforms
      )}
    </DrawingFrame>
  );

  return (
    <StageFrame data-testid="team-stage">
      <UniformChoices role="group" aria-label="Uniform" $atCorners={player !== undefined}>
        {(["home", "road", "both"] as const).map((choice) => {
          if (choice === "both" && player) return null;
          return (
            <button
              key={choice}
              type="button"
              aria-pressed={site === choice}
              onClick={() => {
                if (player && choice !== "both") setPlayerSite(choice);
                else setTeamSite(choice);
              }}
            >
              {{ home: "Home", road: "Road", both: "Both" }[choice]}
            </button>
          );
        })}
      </UniformChoices>
      {shows3D ? (
        <UniformModel
          colors={colors}
          abbreviation={lettersOf(abbreviation)}
          logo={team}
          players={players ?? undefined}
          label={label}
          shot={player && shot}
          site={site}
          focusOnLoad={defer3D}
          buttonsAtSides={player !== undefined}
          album={hasPhotos ? album : undefined}
          // Going through the players keeps the zoom and the turn, to compare them.
          viewKey={player ? `${tab}:${withBat}:${withMask}` : teamId}
          onInspectHome={() => setTeamSite("home")}
        >
          {drawing}
        </UniformModel>
      ) : (
        <>
          {drawing}
          <PictureNote>
            {canShow3D ? (
              <GenerateBtn type="button" onClick={() => setWants3D(true)}>
                Show in 3D (about 2 MB)
              </GenerateBtn>
            ) : (
              "Drawn, because this device can’t show 3D."
            )}
          </PictureNote>
        </>
      )}
    </StageFrame>
  );
};
