import * as React from "react";

import { WizardPage } from "@gumlark/blipit-components/game/Wizard/Page";
import PageFooter from "@shared/components/SiteFooter";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/** Tall enough for the steps, their buttons and the site's footer at once. */
const ROOM_FOR_FOOTER = "(min-height: 800px)";

const column = css`
  display: flex;
  flex-direction: column;
  height: ${({ theme }) => theme.sizes.page};

  /* Sixteen teams need a phone's whole first screen, so there the page scrolls on to the footer. */
  ${mq.mobile} {
    height: auto;
    min-height: ${({ theme }) => theme.sizes.page};
  }

  > section {
    flex: 0 1 auto;
    height: auto;
    min-height: 0;
    display: flex;
    flex-direction: column;
    padding-bottom: 0;

    > div {
      min-height: 0;
    }

    ${mq.mobile} {
      flex: none;
      max-height: ${({ theme }) => theme.sizes.page};
      padding-bottom: calc(
        ${({ theme }) => theme.spacing.xs} + ${({ theme }) => theme.sizes.bottomRoom}
      );
    }
  }
  > :last-child:not(section) {
    box-sizing: border-box;
    width: 100%;
    max-width: 1040px;
    margin-inline: auto;
    padding-inline: ${({ theme }) => theme.spacing.md};
    padding-bottom: calc(
      ${({ theme }) => theme.spacing.lg} + ${({ theme }) => theme.sizes.bottomRoom}
    );
  }
`;

/** Without room it isn't a box at all. It stays, so that resizing never starts the step again. */
const Column = styled.div<{ $hasRoom: boolean }>`
  ${({ $hasRoom }) => ($hasRoom ? column : "display: contents;")}
`;
/** A step of the setup, with the site's footer below it, or at the end of it in a low window. */
const SetupPage: React.FunctionComponent<React.ComponentProps<typeof WizardPage>> = ({
  children,
  ...rest
}) => {
  const hasRoom = useMediaQuery(ROOM_FOR_FOOTER);
  const footer = <PageFooter newTab />;
  return (
    <Column $hasRoom={hasRoom}>
      <WizardPage {...rest}>
        {children}
        {!hasRoom && footer}
      </WizardPage>
      {hasRoom && footer}
    </Column>
  );
};

export default SetupPage;
