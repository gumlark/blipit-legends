import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const Panel = styled.section<{ $translucent: boolean }>`
  display: flex;
  flex-direction: column;
  width: 100%;
  min-width: 0;
  min-height: 0;
  max-height: 100%;
  overflow: hidden;
  box-sizing: border-box;
  pointer-events: auto;
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textDialog};
  background: ${({ theme, $translucent }) => theme.colors.bgSurface + ($translucent ? "d8" : "")};
  backdrop-filter: ${({ $translucent }) => ($translucent ? "blur(5px)" : "none")};
  border: 1px solid ${({ theme }) => theme.colors.borderForm};
  border-radius: ${({ theme }) => theme.radii.dialog};
  font: ${({ theme }) => theme.fontSizes.body} / 1.35 ${({ theme }) => theme.fonts.sans};

  & :focus-visible {
    outline: 3px solid ${({ theme }) => theme.colors.accentBright};
    outline-offset: 2px;
  }
  & p {
    margin: 0;
  }
`;

export const Header = styled.div`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md} 0;
`;

export const Heading = styled.h2`
  flex: 1;
  min-width: 0;
  margin: 0;
  font: 700 ${({ theme }) => theme.fontSizes.heading} / 1.1 ${({ theme }) => theme.fonts.heading};
`;

export const Body = styled.div`
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md}
    ${({ theme }) => theme.spacing.md};
  scroll-padding-block: ${({ theme }) => theme.spacing.sm};
  &[hidden] {
    display: none;
  }
`;

export const Stack = styled.div`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing.sm};
  min-width: 0;
`;

export const Button = styled.button<{ $primary?: boolean }>`
  box-sizing: border-box;
  min-width: ${({ theme }) => theme.sizes.btnLg};
  min-height: ${({ theme }) => theme.sizes.btnLg};
  max-width: 100%;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
  border-radius: ${({ theme }) => theme.radii.lg};
  border: 1px solid
    ${({ theme, $primary }) => ($primary ? theme.colors.accentPrimary : theme.colors.textHint)};
  background: ${({ theme, $primary }) =>
    $primary ? theme.colors.accentPrimary : theme.colors.bgInput};
  color: ${({ theme, $primary }) =>
    $primary ? theme.colors.btnPrimaryText : theme.colors.textDialog};
  cursor: pointer;
  font: inherit;
  font-weight: 650;
  overflow-wrap: anywhere;
  white-space: normal;
  &[hidden] {
    display: none;
  }

  ${mq.canHover} {
    &:enabled:hover {
      border-color: ${({ theme }) => theme.colors.accentBright};
    }
  }
  &:disabled {
    color: ${({ theme }) => theme.colors.textMuted};
    cursor: default;
    border-style: dashed;
  }
  &[aria-pressed="true"] {
    background: ${({ theme }) => theme.colors.textLink};
    color: ${({ theme }) => theme.colors.btnPrimaryText};
    border: 3px double currentColor;
    cursor: default;
  }
`;

export const Tabs = styled.div`
  display: flex;
  flex-wrap: wrap;
  gap: ${({ theme }) => theme.spacing.sm};
  border-bottom: 1px solid ${({ theme }) => theme.colors.borderForm};
`;

export const Tab = styled(Button)`
  flex: 1 0 auto;
  padding-inline: ${({ theme }) => theme.spacing.xs};
  color: ${({ theme }) => theme.colors.textMuted};
  background: transparent;
  border-color: transparent;
  border-radius: 0;
  &[aria-selected="true"] {
    color: ${({ theme }) => theme.colors.accentBright};
    border-bottom: 3px solid currentColor;
  }
`;

export const State = styled.div`
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.sm};
  & > span {
    color: ${({ theme }) => theme.colors.textLink};
    font-size: ${({ theme }) => theme.fontSizes.sub};
    font-weight: 750;
    text-transform: uppercase;
    letter-spacing: ${({ theme }) => theme.letterSpacing.tight};
  }
`;

export const Subject = styled.h3`
  font: 700 ${({ theme }) => theme.fontSizes.bodyLg} / 1.3 ${({ theme }) => theme.fonts.sans};
  margin: 0;
`;

export const Hint = styled.p`
  font-size: ${({ theme }) => theme.fontSizes.subLg};
  color: ${({ theme }) => theme.colors.textMuted};
  font-variant-numeric: tabular-nums;
`;

export const Status = styled.p`
  font-weight: 700;
  color: ${({ theme }) => theme.colors.textLink};
  &:empty {
    margin: 0;
  }
`;

export const Choices = styled.div`
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(8.5rem, 100%), 1fr));
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const Choice = styled.div<{ $wide: boolean }>`
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: ${({ theme }) => theme.spacing.xs};
  grid-column: ${({ $wide }) => ($wide ? "1 / -1" : "auto")};
`;

export const Label = styled.span`
  display: block;
  font-weight: 800;
`;
