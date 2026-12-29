import * as React from "react";

import GameLinkNotice from "@feat/gameplay/components/GameLinkNotice";
import { useTellNoGame } from "@feat/gameplay/hooks/useTellGameMoment";
import { BackBtn, PageContainer, PageHeader } from "@shared/components/PageLayout/styles";
import { Link } from "react-router";

/** An incomplete address must never open a different game from this device. */
const MissingGamePage: React.FunctionComponent = () => {
  useTellNoGame();

  return (
    <PageContainer>
      <PageHeader>
        <BackBtn as={Link} to="/" aria-label="Back to home">
          ← Home
        </BackBtn>
      </PageHeader>
      <GameLinkNotice
        title="Game not found"
        body="This game link is incomplete or invalid. Look for your saved games and seasons on the device where you started them."
      >
        <BackBtn as={Link} to="/saves">
          Open saved games
        </BackBtn>
        <BackBtn as={Link} to="/exhibition/new">
          Start a new game
        </BackBtn>
      </GameLinkNotice>
    </PageContainer>
  );
};

export default MissingGamePage;
