import * as React from "react";

import UniformModel, { type PhotoAlbum } from "@blipit/broadcast/components/UniformModel";
import { canRun3D } from "@blipit/broadcast/support";
import { parseLook, surnameOf } from "@blipit/league";
import type { UniformPlayer } from "@blipit/scene3d/renderer/UniformScene";
import {
  hasPhoto,
  keepPhoto,
  photoOf,
  takePhotos,
} from "@feat/customTeams/components/CustomTeamEditor/playerPhotos";
import TeamLogo from "@feat/teamLogos/components/TeamLogo";
import PlayerStage, { type ChosenBy } from "@shared/components/PlayerStage";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import { savesData } from "@shared/utils/savesData";
import { teamColorsOf } from "@shared/utils/teamColors";
import { teamShirtNumbers } from "@shared/utils/teamShirtNumbers";

import type { TeamPlayer, TeamWithRoster } from "@storage/types";

import { factsOf } from "../../utils/batterFacts";
import { armOf } from "../../utils/picks";
import { batterGroups, pitchingFacts } from "./batterGroups";
import { Load, Still } from "./styles";

interface Props {
  pitching?: boolean;
  team: TeamWithRoster;
  batters: readonly TeamPlayer[];
  batter: TeamPlayer;
  onChoose: (id: string, by: ChosenBy) => void;
}

/** The batter in the team's uniform, to turn around, and the way to everybody else who bats. */
const BatterStage: React.FunctionComponent<Props> = ({
  team,
  batters,
  batter,
  onChoose,
  pitching = false,
}) => {
  const isDesktop = useMediaQuery(mq.desktop);
  const [canShow3D] = React.useState(canRun3D);
  const [defer3D] = React.useState(savesData);
  const [wants3D, setWants3D] = React.useState(!defer3D);
  const shows3D = canShow3D && wants3D;
  const { id, name, city = "", logo, jersey, abbreviation = "" } = team;
  const colors = teamColorsOf(team);
  const numbers = teamShirtNumbers(team);
  const { short, about } = pitching ? pitchingFacts(batter) : factsOf(batter);
  const place = batters.indexOf(batter);
  const where = `${place + 1} of ${batters.length}`;
  /** After the last one comes the first again. */
  const neighbor = (by: 1 | -1) => batters.at((place + by) % batters.length)!;

  const uniformed = (one: TeamPlayer): UniformPlayer => ({
    id: `${id}:${one.id}`,
    lastName: surnameOf(one.name),
    number: `${numbers.get(one.id) ?? ""}`,
    look: parseLook(one.look),
    holds: pitching ? "glove" : "bat",
    side: pitching ? armOf(one) : one.handedness === "L" ? "L" : "R",
  });

  // Only a desktop shows everybody's face all the time. Without a look there is no face of theirs.
  const hasPhotos = shows3D && !defer3D && isDesktop;
  React.useEffect(() => {
    takePhotos(hasPhotos);
    return () => takePhotos(false);
  }, [hasPhotos]);
  const capOf = { id, name, city, logo, jersey, colors, abbreviation: abbreviation.trim() };
  const album: PhotoAlbum = {
    players: batters.map(uniformed).filter(({ look }) => look),
    has: (one) => hasPhoto(one.id, photoOf(one.look, capOf)),
    keep: (one, url) => keepPhoto(one.id, { of: photoOf(one.look, capOf), url }),
    fail: () => takePhotos(false),
  };

  const still = (
    <Still>
      <TeamLogo team={team} size={96} />
      {canShow3D && !wants3D && (
        <Load type="button" onClick={() => setWants3D(true)}>
          Show in 3D (about 2 MB)
        </Load>
      )}
    </Still>
  );
  return (
    <PlayerStage
      aria-label={pitching ? "Pitcher" : "Batter"}
      data-testid="batter-stage"
      picture={
        shows3D ? (
          <UniformModel
            colors={colors}
            abbreviation={(abbreviation.trim() || "BL").toUpperCase()}
            logo={{ id, name, city, colors, logo, jersey }}
            players={[uniformed(batter)]}
            label={`${batter.name} with a ${pitching ? "glove" : "bat"}, in the home uniform`}
            shot="whole"
            site="home"
            focusOnLoad={defer3D}
            album={hasPhotos ? album : undefined}
            buttonsAtSides
          >
            {still}
          </UniformModel>
        ) : (
          still
        )
      }
      who={{
        id: batter.id,
        name: batter.name,
        facts: `${short}, ${where}`,
        wideFacts: `${about}, ${where}`,
        groups: batterGroups(team, pitching),
        onChoose,
        previous: neighbor(-1),
        next: neighbor(1),
      }}
    />
  );
};

export default BatterStage;
