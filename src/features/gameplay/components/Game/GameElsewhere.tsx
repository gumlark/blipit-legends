import * as React from "react";

import { focusIfLost } from "@feat/leagues/components/Playoffs/focusIfLost";
import { pageTitle } from "@shared/utils/installation";
import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

const Panel = styled.div`
  box-sizing: border-box;
  width: min(100% - 32px, 480px);
  margin: 12dvh auto ${({ theme }) => theme.spacing.xl};
  text-align: center;
`;

const Title = styled.h1`
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.xl};
  margin: 0 0 ${({ theme }) => theme.spacing.md};
  text-wrap: balance;

  &:focus {
    outline: none;
  }
`;

const Text = styled.p`
  color: ${({ theme }) => theme.colors.textBody};
  font-size: ${({ theme }) => theme.fontSizes.md};
  line-height: 1.5;
  margin: 0 0 ${({ theme }) => theme.spacing.xl};
`;

const Actions = styled.div`
  display: flex;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.md};

  ${mq.mobile} {
    & > button {
      flex: 1;
    }
  }
`;

const Action = styled.button<{ $primary?: boolean }>`
  min-height: 44px;
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg};
  border: 1px solid
    ${({ theme, $primary }) => ($primary ? theme.colors.accentPrimary : theme.colors.borderForm)};
  border-radius: ${({ theme }) => theme.radii.md};
  background: ${({ theme, $primary }) => ($primary ? theme.colors.accentPrimary : "none")};
  color: ${({ theme, $primary }) => ($primary ? theme.colors.bgSurface : theme.colors.textBody)};
  font-family: inherit;
  font-size: ${({ theme }) => theme.fontSizes.md};
  font-weight: ${({ $primary }) => ($primary ? 700 : 400)};
  cursor: pointer;

  &[aria-disabled="true"] {
    opacity: 0.6;
    cursor: wait;
  }

  &:focus-visible {
    outline: 2px solid ${({ theme }) => theme.colors.textLink};
    outline-offset: 2px;
  }
`;

interface Props {
  title: string;
  children: React.ReactNode;
  leaveLabel: string;
  onLeave?: () => void;
  askLabel: string;
  isAsking: boolean;
  onAsk: () => void;
}

/** Stands in the game's place while another tab has it. */
const GameElsewhere: React.FunctionComponent<Props> = ({
  title,
  children,
  leaveLabel,
  onLeave,
  askLabel,
  isAsking,
  onAsk,
}) => {
  const titleRef = React.useRef<HTMLHeadingElement>(null);
  // The control that had the keyboard's place went away with the game.
  React.useEffect(() => focusIfLost(titleRef.current), []);
  // Tells this tab from the one with the game, in a row of tabs that would all be named the same.
  React.useEffect(() => {
    const before = document.title;
    const now = pageTitle(`${title} | BlipIt`);
    document.title = now;
    return () => {
      if (document.title === now) document.title = before;
    };
  }, [title]);
  return (
    <Panel data-testid="game-elsewhere">
      <div role="status">
        <Title ref={titleRef} tabIndex={-1}>
          {title}
        </Title>
        <Text>{children}</Text>
      </div>
      <Actions>
        {onLeave && (
          <Action type="button" onClick={onLeave}>
            {leaveLabel}
          </Action>
        )}
        <Action
          type="button"
          $primary
          aria-disabled={isAsking}
          onClick={isAsking ? undefined : onAsk}
        >
          {isAsking ? "Opening\u2026" : askLabel}
        </Action>
      </Actions>
    </Panel>
  );
};

export default GameElsewhere;
