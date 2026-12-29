import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

import { Choice, Heights } from "../BattingStage/styles";

/** Side by side where there is room, or on a phone held sideways where height is short. */
export const Panel = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing.md};
  width: min(320px, 100%);

  > section {
    display: grid;
    gap: ${({ theme }) => theme.spacing.xs};
    align-content: start;
  }

  ${mq.notMobile} {
    grid-template-columns: 1fr 1fr;
    width: 560px;
  }

  ${mq.phoneLandscape} {
    grid-template-columns: 1fr 1fr;
    width: 560px;
  }
`;

/** The broadcast's settings are written for a panel of ordinary text. */
export const SettingsBox = styled.div`
  width: min(420px, 100%);
  font: ${({ theme }) => theme.fontSizes.md} ${({ theme }) => theme.fonts.sans};
  text-align: left;
  padding: ${({ theme }) => theme.spacing.md};
  background: ${({ theme }) => theme.colors.overlayDark};
  border-radius: ${({ theme }) => theme.radii.card};
`;

export const Ways = styled(Heights)`
  grid-template-columns: 1fr 1fr;
`;

export const Aims = styled.div`
  display: grid;
  gap: ${({ theme }) => theme.spacing.sm};
`;

/** What it is called on the left, what comes of it on the right. */
export const Aim = styled(Choice)`
  display: flex;
  align-items: center;
  gap: ${({ theme }) => theme.spacing.sm};
  min-height: 48px;
  padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.s10};
  justify-content: space-between;
  text-align: left;

  span {
    color: inherit;
    font-weight: 400;
    text-align: right;
  }
`;

export const Switches = styled.div`
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: ${({ theme }) => theme.spacing.sm};
`;

export const Keys = styled.dl`
  display: grid;
  grid-template-columns: auto auto;
  gap: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.md};
  margin: 0;
  font: ${({ theme }) => theme.fontSizes.base} ${({ theme }) => theme.fonts.sans};

  dt {
    font-weight: 700;
    text-align: right;
  }

  dd {
    margin: 0;
    text-align: left;
  }
`;
