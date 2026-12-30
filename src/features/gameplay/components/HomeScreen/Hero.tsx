import * as React from "react";

import NameStamp from "@feat/gameplay/components/NameStamp";
import type { HomeLeagues } from "@feat/leagues/utils/homeLeagues";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import Icon from "@shared/components/Icon";
import InstallButton from "@shared/components/InstallButton";
import { TitleScreen } from "@shared/components/TitleScreen";
import { stackedTitle } from "@shared/utils/mediaQueries";

import { homePicture } from "./homePicture";
import { Artwork, Play, Start, Way, Words } from "./styles";

type Props = {
  /** Undefined while they are being read. */
  leagues?: Pick<HomeLeagues, "inPlay" | "hasPastSeasons">;
  /** Opens the leagues page, which shows every league. */
  onOpenLeagues?: () => void;
  /** Opens the setup of a new league. */
  onStartLeague?: () => void;
  onNewGame: () => void;
  onPractice?: () => void;
  /** Whether something is in progress, which comes first then. */
  steppedBack?: boolean;
};

/** Everything there is to play, in one picture. What the player keeps is in `Clubhouse`. */
const Hero: React.FunctionComponent<Props> = ({
  leagues,
  onOpenLeagues,
  onStartLeague,
  onNewGame,
  onPractice,
  steppedBack,
}) => {
  const picture = homePicture();
  return (
    <TitleScreen
      presenter="Gumlark presents"
      title={<NameStamp $large />}
      name="BlipIt Baseball Legends"
      tagline="Build your roster. Call the shots. Chase the pennant."
      artwork={
        <>
          <Artwork>
            <source media={stackedTitle} srcSet={`/images/home/${picture}-phone.webp`} />
            <img
              src={`/images/home/${picture}.webp`}
              alt=""
              fetchPriority="high"
              data-testid="home-art"
            />
          </Artwork>
          <InstallButton />
        </>
      }
    >
      <Play role="group" aria-label="Play">
        {/* Undefined leagues are still being read. */}
        <div data-testid="league-play-teaser" aria-busy={!leagues}>
          <Start
            $isQuiet={steppedBack}
            type="button"
            disabled={!leagues}
            onClick={leagues?.hasPastSeasons || leagues?.inPlay ? onStartLeague : onOpenLeagues}
            data-testid="home-browse-leagues-button"
            {...SHOWN_IN_RECORDINGS}
          >
            <Icon name="trophy" size={20} /> Start a League
          </Start>
        </div>
        <Way
          type="button"
          onClick={onNewGame}
          data-testid="home-new-game-button"
          {...SHOWN_IN_RECORDINGS}
        >
          <Words>
            Exhibition <small>Play one game</small>
          </Words>
        </Way>
        {onPractice && (
          <Way
            type="button"
            $stands
            onClick={onPractice}
            data-testid="home-practice-button"
            {...SHOWN_IN_RECORDINGS}
          >
            <Words>
              Practice <small>Take some swings</small>
            </Words>
          </Way>
        )}
      </Play>
    </TitleScreen>
  );
};

export default Hero;
