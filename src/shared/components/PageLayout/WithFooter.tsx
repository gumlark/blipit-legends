import * as React from "react";

import PageFooter from "@shared/components/SiteFooter";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

/** Takes over the scrolling from the page inside, which would leave the footer below its own bar. */
const Frame = styled.div`
  display: flex;
  flex-direction: column;
  min-height: ${({ theme }) => theme.sizes.page};

  > :first-child {
    flex: 1 0 auto;
    min-height: 0;
    padding-bottom: 0;
  }
  > :last-child {
    width: 94%;
    max-width: ${({ theme }) => theme.sizes.frame};
    margin-inline: auto;
    padding-bottom: calc(
      ${({ theme }) => theme.spacing.lg} + ${({ theme }) => theme.sizes.bottomRoom}
    );
  }

  ${mq.mobile} {
    height: ${({ theme }) => theme.sizes.page};
    overflow-y: auto;
    scroll-padding-bottom: ${({ theme }) => theme.sizes.bottomRoom};

    > :first-child {
      height: auto;
      overflow: visible;
    }
  }
`;

/** Puts the site's footer under a page that comes ready-made from the shared components. */
const WithFooter: React.FunctionComponent<{ children: React.ReactElement }> = ({ children }) => (
  <Frame>
    {children}
    <PageFooter />
  </Frame>
);

export default WithFooter;
