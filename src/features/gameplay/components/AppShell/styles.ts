import { Shell as BaseShell } from "@gumlark/blipit-components/game/AppShell/styles";
import AppHeader from "@shared/components/AppHeader";
import { mq } from "@shared/utils/mediaQueries";
import { styled } from "styled-components";

export * from "@gumlark/blipit-components/game/AppShell/styles";

/** Sideways on a phone, practice does what a 3D game does: the picture first, then the header. */
export const Shell = styled(BaseShell)`
  ${mq.phoneLandscape} {
    &:has(> [data-practice-page]) {
      display: flex;
      flex-direction: column;
      height: 100dvh;
      overflow: hidden auto;
      overflow-anchor: none;

      > header {
        position: static;
        flex: none;
      }
    }
  }
`;

// Keep the shared header's single Close button and its focus-return behavior.
// Only the settings disclosure gets the title row. More retains its two columns.
export const SettingsHeader = styled(AppHeader)`
  /* A permanently contained sticky header can leave WebKit's game layout at the
     old width after rotation. Only panels and the desktop nav labels need a query. */
  &:has(> section) {
    container-type: inline-size;
  }
  ${mq.desktop} {
    container-type: inline-size;
  }
  @container (max-width: 18rem) {
    section[aria-label="More"] {
      grid-template-columns: minmax(0, 1fr);
      > :is(button, a) {
        white-space: normal;
        overflow-wrap: anywhere;
        text-align: left;
      }
    }
  }
  @container (max-width: 60rem) {
    nav > :is(button, a) > span {
      display: none;
    }
  }
  section[aria-label="Settings"] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) auto;
    gap: ${({ theme }) => theme.spacing.sm};
    padding-bottom: ${({ theme }) => theme.spacing.md};
    > button {
      grid-column: -2;
      grid-row: 1;
      min-height: 44px;
      padding-inline: ${({ theme }) => theme.spacing.md};
    }
    > h2 {
      display: flex;
      align-items: center;
      grid-column: 1;
      grid-row: 1;
      margin: 0;
      color: ${({ theme }) => theme.colors.brandCream};
      text-transform: uppercase;
      font: 700 ${({ theme }) => theme.fontSizes.h2} / 1.1 ${({ theme }) => theme.fonts.heading};
      overflow-wrap: anywhere;
    }
    &:has(> [data-back]) {
      grid-template-columns: auto minmax(0, 1fr) auto;
      > [data-back] {
        grid-column: 1;
        padding: 0;
      }
      > h2 {
        grid-column: 2;
        @container (max-width: 28rem) {
          grid-column: 1 / -1;
          grid-row: 2;
        }
      }
    }
    > div {
      display: grid;
      gap: 0;
      background: ${({ theme }) => theme.colors.bgSurface};
      border: 1px solid ${({ theme }) => theme.colors.borderPanel};
      border-radius: ${({ theme }) => theme.radii.lg};
      container-type: inline-size;
    }
    [data-volume-row] {
      display: grid;
      grid-template-columns: 44px 7em minmax(0, 1fr);
      gap: ${({ theme }) => theme.spacing.xs};
      padding: 2px ${({ theme }) => theme.spacing.md} 2px 2px;
      min-width: 0;
      font-size: ${({ theme }) => theme.fontSizes.subLg};
      color: ${({ theme }) => theme.colors.textDialog};
      font-weight: 600;
      button {
        color: ${({ theme }) => theme.colors.accentPrimary};
        border-radius: ${({ theme }) => theme.radii.md};
        min-height: 44px;
        min-width: 44px;
      }
      button:hover {
        background: ${({ theme }) => theme.colors.bgInput};
      }
      input {
        min-width: 0;
        width: 100%;
        min-height: 44px;
        margin: 0;
      }
      @container (max-width: 17rem) {
        grid-template-columns: 44px minmax(0, 1fr);
        overflow-wrap: anywhere;
        input {
          grid-column: 1/-1;
          width: calc(100% - 12px);
          margin-left: 12px;
        }
      }
    }
    @container (max-width: 23rem) {
      &:has(> [data-back]) [data-volume-row] {
        grid-template-columns: 44px minmax(0, 1fr);
        padding-inline: ${({ theme }) => theme.spacing.md};
        input {
          grid-column: 1/-1;
          margin: 0;
          width: 100%;
        }
      }
    }
    [data-volume-row] + [data-volume-row] {
      border-top: 1px solid ${({ theme }) => theme.colors.borderPanel};
    }
    > a {
      grid-column: 1/-1;
      display: flex;
      align-items: center;
      gap: ${({ theme }) => theme.spacing.md};
      padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
      min-height: 48px;
      color: ${({ theme }) => theme.colors.brandCream};
      background: ${({ theme }) => theme.colors.bgSurface};
      border: 1px solid ${({ theme }) => theme.colors.borderPanel};
      border-radius: ${({ theme }) => theme.radii.lg};
      text-decoration: none;
      font-weight: 650;
      font-size: ${({ theme }) => theme.fontSizes.subLg};
      overflow-wrap: anywhere;
      svg {
        color: ${({ theme }) => theme.colors.accentPrimary};
        flex: none;
      }
      svg:last-child {
        margin-inline-start: auto;
        transform: rotate(180deg);
      }
      &:hover {
        background: ${({ theme }) => theme.colors.bgInput};
        border-color: ${({ theme }) => theme.colors.accentPrimary};
      }
    }
    @container (min-width: 60rem) {
      > div:has([data-volume-row]) {
        grid-template-columns: repeat(auto-fit, minmax(18rem, 1fr));
      }
      [data-volume-row] + [data-volume-row] {
        border-top: 0;
        border-left: 1px solid ${({ theme }) => theme.colors.borderPanel};
      }
      > a {
        justify-self: start;
      }
    }
  }
`;
