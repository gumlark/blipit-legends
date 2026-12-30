import * as React from "react";

import InstalledAppOffer from "@blipit/broadcast/components/InstalledAppOffer";
import type { UnfinishedExhibition } from "@feat/gameplay/utils/unfinishedExhibitions";
import type { HomeLeagues } from "@feat/leagues/utils/homeLeagues";
import RecordingQuestion from "@feat/recording/components/RecordingQuestion";
import { SiteFooter } from "@shared/components/SiteFooter";
import UpdateButton from "@shared/components/UpdateButton";

import Clubhouse from "./Clubhouse";
import Hero from "./Hero";
import OldAddressNotice from "./OldAddressNotice";
import PickUp, { type PickUpProps } from "./PickUp";
import ProgressReminder from "./ProgressReminder";
import { HomeContainer } from "./styles";

export type HomeProgress = Pick<HomeLeagues, "inPlay" | "hasPastSeasons"> & {
  /** Undefined while the games are read again, so that no old score shows. */
  unfinished?: readonly UnfinishedExhibition[];
  /** Whether there was something to go on with the last time. */
  hadUnfinished?: boolean;
};

type Props = PickUpProps & {
  /** Undefined while they are being read. */
  leagues?: HomeProgress;
  /** Opens the setup of a new league. */
  onStartLeague?: () => void;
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
  onHelp,
  onCareerStats,
  onStatsIntro,
  onCredits,
  onContact,
  leagues,
  onStartLeague,
  onOpenLeagues,
  ...pickUp
}) => {
  const clubhouse = React.useRef<HTMLElement>(null);
  const focusClubhouse = () =>
    clubhouse.current?.querySelector<HTMLButtonElement>("button:not([disabled])")?.focus();
  const items = leagues?.unfinished ?? [];
  const steppedBack = leagues?.unfinished ? items.length > 0 : leagues?.hadUnfinished;
  return (
    <HomeContainer id="blipit-home" data-testid="home-screen">
      <Hero
        leagues={leagues}
        steppedBack={steppedBack}
        onStartLeague={onStartLeague}
        onOpenLeagues={onOpenLeagues}
        onNewGame={onNewGame}
        onPractice={onPractice}
      />
      <PickUp {...pickUp} items={items} onOpenLeagues={onOpenLeagues} onLoadSaves={onLoadSaves} />
      <ProgressReminder onDismiss={focusClubhouse} />
      <OldAddressNotice onDismiss={focusClubhouse} />
      <Clubhouse
        ref={clubhouse}
        leagueCount={leagues?.inPlay ?? 0}
        onOpenLeagues={onOpenLeagues}
        onManageTeams={onManageTeams}
        onLoadSaves={onLoadSaves}
        onCareerStats={onCareerStats}
        onStatsIntro={onStatsIntro}
      />
      <InstalledAppOffer />
      <SiteFooter
        update={<UpdateButton />}
        onCredits={onCredits}
        onContact={onContact}
        onHelp={onHelp}
      />
      <RecordingQuestion />
    </HomeContainer>
  );
};

export default HomeScreen;
