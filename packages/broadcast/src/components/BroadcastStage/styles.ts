import { mq } from "@shared/utils/mediaQueries";
import styled from "styled-components";

export const StageFrame = styled.section<{ $fills: boolean; $radio?: boolean }>`
  /* Page already excludes the measured header. Keep the transport above any update UI. */
  --stage-room: calc(${({ theme }) => theme.sizes.page} - ${({ theme }) => theme.sizes.bottomRoom});
  position: relative;
  flex-shrink: 0;
  width: 100%;
  aspect-ratio: 16 / 9;
  max-height: min(78dvh, var(--stage-room) - var(--switch-room, 84px));
  overflow: hidden;
  background: ${({ theme }) => theme.colors.bgVoid};
  border-radius: ${({ theme }) => theme.radii.md};

  ${mq.portraitNotMobile} {
    aspect-ratio: 1;
    max-height: min(62dvh, var(--stage-room) - var(--switch-room, 84px));
  }

  ${mq.mobile} {
    /* A wrapped TV support message in the switcher can take several lines on a phone. */
    order: -1;
    aspect-ratio: 4 / 5;
    max-height: min(max(400px, 60dvh), var(--stage-room));
    border-radius: 0;
  }

  /* AppShell puts the header below the stage in landscape. Leave a strip to scroll by. */
  ${mq.phoneLandscape} {
    aspect-ratio: auto;
    height: calc(100dvh - max(24px, ${({ theme }) => theme.sizes.bottomRoom}));
    max-height: none;
    border-radius: 0;
  }

  &:fullscreen {
    width: 100%;
    height: 100%;
    max-height: none;
    border-radius: 0;
  }

  ${({ $fills }) =>
    $fills &&
    `
    && {
      position: fixed;
      inset: 0;
      z-index: 1000;
      width: 100%;
      height: 100dvh;
      max-height: none;
      aspect-ratio: auto;
      border-radius: 0;
    }
  `}
`;

export const Loading = styled.div`
  position: absolute;
  inset: 0;
  display: grid;
  place-content: center;
  gap: ${({ theme }) => theme.spacing.md};
  text-align: center;
  color: ${({ theme }) => theme.colors.textPrimary};
  background: ${({ theme }) => theme.colors.bgVoid};
`;
