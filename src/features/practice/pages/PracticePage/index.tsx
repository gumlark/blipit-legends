import * as React from "react";

import { BackBtn, PageHeader, PageTitle } from "@feat/exhibition/pages/ExhibitionSetupPage/styles";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import { Shortcut } from "@shared/components/TitleScreen";
import { useNavigate } from "react-router";

import { Kinds } from "./styles";

/** What there is to practice. */
const PracticePage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  return (
    <PageContainer data-testid="practice-page">
      <PageHeader>
        <BackBtn type="button" onClick={() => navigate("/")} aria-label="Back to Home">
          ← Back to Home
        </BackBtn>
      </PageHeader>
      <PageTitle>
        <Icon name="ball" /> Practice
      </PageTitle>
      <Kinds>
        <Shortcut
          name="Batting practice"
          icon={<Icon name="ball" size={26} />}
          detail="Take some swings in 3D"
          onClick={() => navigate("/practice/batting")}
          testId="practice-batting"
        />
        <Shortcut
          name="Pitching practice"
          icon={<Icon name="ball" size={26} />}
          detail="Coming soon"
          testId="practice-pitching"
        />
      </Kinds>
    </PageContainer>
  );
};

export default PracticePage;
