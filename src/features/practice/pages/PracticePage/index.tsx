import * as React from "react";

import { PrimaryBtn } from "@gumlark/blipit-components/game/Home/styles";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import { PageHeader } from "@shared/components/PageLayout/styles";
import { stackedTitle } from "@shared/utils/mediaQueries";
import { useNavigate } from "react-router";

import { Batting, Content, HomeLink, Kinds, Lead, Pitching, Soon } from "./styles";

/** What there is to practice. */
const PracticePage: React.FunctionComponent = () => {
  const navigate = useNavigate();
  const id = React.useId();
  return (
    <PageContainer data-testid="practice-page">
      <Content>
        <PageHeader>
          <HomeLink to="/">
            <Icon name="back" size={18} /> Home
          </HomeLink>
        </PageHeader>
        <h1>Practice</h1>
        <Lead>Batting is ready. Pitching is coming soon.</Lead>
        <Kinds>
          <Batting aria-labelledby={`${id}-batting`}>
            <picture>
              <source media={stackedTitle} srcSet="/images/at-bat-phone.webp" />
              <img src="/images/at-bat.webp" alt="" />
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
              <p>Take the mound yourself.</p>
            </div>
            {/* Named with its heading, or it would be read out as "Coming soon" alone. */}
            <Soon
              type="button"
              disabled
              id={`${id}-soon`}
              aria-labelledby={`${id}-pitching ${id}-soon`}
              data-testid="practice-pitching"
            >
              <Icon name="lock" size={18} /> Coming soon
            </Soon>
          </Pitching>
        </Kinds>
      </Content>
    </PageContainer>
  );
};

export default PracticePage;
