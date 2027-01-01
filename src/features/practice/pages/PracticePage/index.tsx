import * as React from "react";

import { PrimaryBtn } from "@gumlark/blipit-components/game/Home/styles";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import { stackedTitle } from "@shared/utils/mediaQueries";
import { useNavigate } from "react-router";

import { pitchingStatus } from "../../pitchingStatus";
import { Batting, Content, Kinds, Lead, Pitching } from "./styles";

/** What there is to practice. */
const PracticePage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const id = React.useId();
  return (
    <PageContainer data-testid="practice-page">
      <Content>
        <h1>Practice</h1>
        <Lead>Take a swing or work on your pitches. Nothing here counts toward your stats.</Lead>
        <Kinds>
          <Batting aria-labelledby={`${id}-batting`}>
            <picture>
              <source media={stackedTitle} srcSet="/images/home/batter-phone.webp" />
              <img src="/images/home/batter.webp" alt="" />
            </picture>
            <div>
              <div>
                <h2 id={`${id}-batting`}>Batting practice</h2>
                <p>Pick a batter, then swing in 3D.</p>
              </div>
              <PrimaryBtn
                type="button"
                onClick={() => navigate("/practice/batting")}
                data-testid="practice-batting"
              >
                <Icon name="play" size={20} /> Start batting
              </PrimaryBtn>
            </div>
          </Batting>
          <Pitching aria-labelledby={`${id}-pitching`}>
            <div>
              <h2 id={`${id}-pitching`}>Pitching practice</h2>
              <p id={`${id}-status`}>
                <strong>{pitchingStatus}</strong>
              </p>
              <p>Draw pitches at targets in the bullpen.</p>
            </div>
            <PrimaryBtn
              type="button"
              onClick={() => navigate("/practice/pitching")}
              aria-describedby={`${id}-status`}
              data-testid="practice-pitching"
            >
              <Icon name="play" size={20} /> Start pitching
            </PrimaryBtn>
          </Pitching>
        </Kinds>
      </Content>
    </PageContainer>
  );
};

export default PracticePage;
