import * as React from "react";

import InstalledAppOffer from "@blipit/broadcast/components/InstalledAppOffer";
import NameStamp from "@feat/gameplay/components/NameStamp";
import { HELP_HOME, WHATS_NEW } from "@feat/help/helpAddress";
import RecordingQuestion from "@feat/recording/components/RecordingQuestion";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import { HomeHero, StudioFooter } from "@gumlark/blipit-components/game/Home/index";
import Icon from "@shared/components/Icon";
import { Shortcut } from "@shared/components/TitleScreen";
import { Shortcuts } from "@shared/components/TitleScreen/styles";
import UpdateButton from "@shared/components/UpdateButton";
import { sendEvent } from "@shared/utils/analytics";
import { runningVersion } from "@shared/utils/release";
import { ISSUE_FORMS_URL } from "@shared/utils/reportLinks";

import GamesInProgress, { type ResumeProps } from "./GamesInProgress";
import LeagueBox, { type LeagueBoxProps } from "./LeagueBox";
import ProgressReminder from "./ProgressReminder";
import { HomeContainer } from "./styles";

type Props = LeagueBoxProps &
  ResumeProps & {
    onNewGame: () => void;
    onLoadSaves: () => void;
    onManageTeams: () => void;
    onPractice?: () => void;
    /** When provided, shows a "How to Play" button. */
    onHelp?: () => void;
    /** When provided, shows a "Career Stats" button. */
    onCareerStats?: () => void;
    onCredits?: () => void;
    onStatsIntro?: () => void;
    /** Opens the contact page. When provided, the menu ends with a report link, which uses it offline. */
    onContact?: () => void;
  };

const HomeScreen: React.FunctionComponent<Props> = ({
  onNewGame,
  onLoadSaves,
  onManageTeams,
  onPractice,
  onResumeCurrent,
  onResumeLeagueGame,
  onLoadSave,
  onHelp,
  onCareerStats,
  onStatsIntro,
  onCredits,
  onContact,
  ...leagueBox
}) => {
  const shortcuts = React.useRef<HTMLDivElement>(null);
  const { leagues, onOpenLeagues, onStartLeague } = leagueBox;
  const leagueCount = leagues?.inPlay.length ?? 0;
  const start = leagues?.hasPastSeasons ? onStartLeague : onOpenLeagues;
  return (
    <HomeContainer id="blipit-home" data-testid="home-screen">
      <HomeHero
        title={<NameStamp $large />}
        name="BlipIt Baseball Legends"
        tagline="Build your roster. Call the shots. Chase the pennant."
        art={{ desktop: "/images/at-bat.webp", phone: "/images/at-bat-phone.webp" }}
        leagues={leagues?.inPlay}
        onLeague={leagueBox.onContinueSeason}
        onStart={start}
        onBrowse={onOpenLeagues}
        onExhibition={onNewGame}
        publicProps={SHOWN_IN_RECORDINGS}
      />
      <GamesInProgress
        leagues={leagues}
        onResumeCurrent={onResumeCurrent}
        onResumeLeagueGame={onResumeLeagueGame}
        onLoadSave={onLoadSave}
      />
      <LeagueBox {...leagueBox} />
      <ProgressReminder
        onDismiss={() =>
          shortcuts.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus()
        }
      />
      <Shortcuts id="blipit-shortcuts" ref={shortcuts} {...SHOWN_IN_RECORDINGS}>
        <Shortcut
          name="Leagues"
          icon={<Icon name="trophy" size={26} />}
          detail={leagueCount ? `${leagueCount} in play` : "Seasons & playoffs"}
          onClick={onOpenLeagues}
          testId="home-leagues-button"
        />
        {onPractice && (
          <Shortcut
            name="Practice"
            icon={<Icon name="ball" size={26} />}
            detail="Take some swings"
            onClick={onPractice}
            testId="home-practice-button"
          />
        )}
        <Shortcut
          name="Teams"
          icon={<Icon name="teams" size={26} />}
          detail="Rosters & uniforms"
          onClick={onManageTeams}
          testId="home-manage-teams-button"
        />
        <Shortcut
          name="Saves"
          icon={<Icon name="saves" size={24} />}
          detail="Load saved games"
          onClick={onLoadSaves}
          testId="home-load-saves-button"
        />
        <Shortcut
          name="Career Stats"
          icon={<Icon name="stats" size={25} />}
          detail={onCareerStats ? "Records & leaders" : "After a full game"}
          onClick={onCareerStats ?? onStatsIntro}
          testId={onCareerStats ? "home-career-stats-button" : "home-stats-intro"}
        />
      </Shortcuts>
      <InstalledAppOffer />
      <StudioFooter
        publicProps={SHOWN_IN_RECORDINGS}
        version={runningVersion()}
        news={{ href: WHATS_NEW }}
        update={<UpdateButton />}
        onStudio={() => sendEvent("link_clicked", { link: "gumlark" })}
        credits={{ href: "/credits", onPress: onCredits }}
        contact={{ href: "/contact", onPress: onContact }}
        help={onHelp ? { href: HELP_HOME, onPress: onHelp, icon: <Icon name="help" /> } : undefined}
        feedback={onContact ? { href: ISSUE_FORMS_URL, icon: <Icon name="contact" /> } : undefined}
      />
      <RecordingQuestion />
    </HomeContainer>
  );
};

export default HomeScreen;
