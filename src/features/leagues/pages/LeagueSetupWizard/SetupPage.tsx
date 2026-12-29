import * as React from "react";

import { WizardPage } from "@gumlark/blipit-components/game/Wizard/Page";
import PageFooter from "@shared/components/SiteFooter";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import styled from "styled-components";

/** Tall enough for the steps, their buttons and the site's footer at once. */
const ROOM_FOR_FOOTER = "(min-height: 800px)";

const Column = styled.div`
  display: flex;
  flex-direction: column;
  height: ${({ theme }) => theme.sizes.page};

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

/** A step of the setup, with the site's footer below it, or at the end of it in a low window. */
const SetupPage: React.FunctionComponent<React.ComponentProps<typeof WizardPage>> = ({
  children,
  ...rest
}) => {
  const hasRoom = useMediaQuery(ROOM_FOR_FOOTER);
  if (!hasRoom)
    return (
      <WizardPage {...rest}>
        {children}
        <PageFooter newTab />
      </WizardPage>
    );
  return (
    <Column>
      <WizardPage {...rest}>{children}</WizardPage>
      <PageFooter newTab />
    </Column>
  );
};

export default SetupPage;
