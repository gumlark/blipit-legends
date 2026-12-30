import { MOBILE_FIELD } from "@feat/gameplay/components/Diamond/styles";
import { Controls, DecisionArea } from "@feat/gameplay/components/GameControls/styles";
import { mq } from "@shared/utils/mediaQueries";
import styled, { css } from "styled-components";

/**
 * Height of the fixed log panel on mobile.  Must stay in sync between
 * `LogPanel` (height) and `GameDiv` (padding-bottom) so the field area
 * is never obscured by the log. Phones lower than about 760px give some of it to the field and
 * the two rows of playback controls. Keep 120px for stats on a short portrait phone.
 */
const MOBILE_LOG_HEIGHT = "clamp(min(120px, 25dvh), 66dvh - 250px, 33dvh)";

/** The notice of a new version covers the bottom, so everything in a game can move clear of it. */
const NOTICE = "var(--update-notice-height, 0px)";

/** On phones the log moves above the notice, and gives up most of the room for it. */
const MOBILE_LOG_ROOM = `max(${MOBILE_LOG_HEIGHT} - ${NOTICE}, min(${MOBILE_LOG_HEIGHT}, 120px))`;

/** TV and both radio displays share one stage, with the stats below it. */
const broadcastFrame = css`
  /* Allow for the switcher, page padding and a possible TV support message. */
  --switch-room: 84px;
  &:has([data-testid="broadcast-unavailable"]) {
    --switch-room: calc(84px + 3lh);
  }
  padding-bottom: calc(
    ${({ theme }) => theme.spacing.xxl} + ${({ theme }) => theme.sizes.bottomRoom}
  );
  scroll-padding-bottom: ${({ theme }) => theme.sizes.bottomRoom};

  > ${Controls} {
    flex: none;
  }
  [data-testid="log-panel"] {
    border-left: 0;
    padding-left: 0;
  }

  ${mq.tablet} {
    height: auto;
    min-height: ${({ theme }) => theme.sizes.page};
    overflow: visible;

    [data-testid="log-panel"] {
      flex: 1 0 auto;
    }
  }
  ${mq.mobile} {
    width: 100%;
    overflow-y: auto;
    border: 0;
    padding: 0 0 ${({ theme }) => theme.sizes.bottomRoom};
    /* Nothing covers the bottom here, so a control in sight keeps its place when it gets focus. */
    scroll-padding-bottom: ${({ theme }) => theme.sizes.bottomRoom};

    > ${Controls} {
      padding: ${({ theme }) => theme.spacing.xs}
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right))
        ${({ theme }) => theme.spacing.xs}
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left));
    }
    > [data-game-body] {
      flex: none;
      overflow: visible;
    }
    [data-testid="log-panel"] {
      position: static;
      height: auto;
      padding-inline: ${({ theme }) => theme.spacing.lg};
      padding-bottom: 0;
      box-sizing: border-box;
      box-shadow: none;
    }
    > [data-testid="page-footer"] {
      padding-inline: ${({ theme }) => theme.spacing.sm};
    }
  }
  /* AppShell uses display: contents on main here. Put safe insets on its children. */
  ${mq.phoneLandscape} {
    > ${Controls} {
      order: 1;
      padding: ${({ theme }) => theme.spacing.xs}
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right))
        ${({ theme }) => theme.spacing.xs}
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left));
    }
    > [data-testid="broadcast-matchup"] {
      padding-inline: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left))
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right));
    }
    > [data-game-body] {
      order: 2;
      padding: 0 max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right)) 0
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left));
    }
    > [data-testid="page-footer"] {
      order: 3;
      padding-inline: max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-left))
        max(${({ theme }) => theme.spacing.sm}, env(safe-area-inset-right));
      padding-bottom: ${({ theme }) => theme.sizes.bottomRoom};
    }
  }
`;

/** On phones the field comes before the controls, or a small one shows a game without its field. */
const classicFrame = css`
  ${mq.mobile} {
    /* A control that gets focus is scrolled clear of the stats over the bottom. */
    scroll-padding-bottom: calc(${MOBILE_LOG_ROOM} + ${NOTICE} + 16px);

    > ${Controls}, > ${DecisionArea} {
      order: 1;
    }
    /* In a short window (including browser zoom) the fixed stats would
       cover home plate. Let them scroll after the controls instead. */
    @media (max-height: 560px) {
      &:not([data-field-full]) {
        padding-bottom: calc(${NOTICE} + env(safe-area-inset-bottom));
        scroll-padding-bottom: ${NOTICE};
        > [data-game-body] {
          display: contents;
        }
        > [data-game-body] > :first-child {
          flex: none;
        }
        [data-testid="log-panel"] {
          order: 2;
          position: static;
          flex: none;
          height: auto;
          box-shadow: none;
        }
      }
    }
  }
`;

export const GameDiv = styled.main<{ $broadcast?: boolean }>`
  color: ${({ theme }) => theme.colors.textPrimary};
  display: flex;
  flex-direction: column;
  width: min(95vw, 1600px);
  padding: ${({ theme }) => theme.spacing.md} ${({ theme }) => theme.spacing.xxl};
  padding-bottom: calc(${({ theme }) => theme.spacing.xxl} + ${NOTICE});
  margin: 0 auto;

  &:focus {
    outline: none;
  }

  ${mq.tablet} {
    height: ${({ theme }) => theme.sizes.page};
    /* Scrolls when the controls, the field and the stats do not fit at once. */
    overflow: hidden auto;
    padding: ${({ theme }) => theme.spacing.lg};
    padding-bottom: calc(${({ theme }) => theme.spacing.lg} + ${NOTICE});
    scroll-padding-bottom: ${NOTICE};
  }

  ${mq.mobile} {
    height: ${({ theme }) => theme.sizes.page};
    overflow: hidden auto;
    overflow-anchor: none;
    padding: ${({ theme }) => theme.spacing.xs} ${({ theme }) => theme.spacing.sm};
    padding-bottom: calc(${MOBILE_LOG_ROOM} + ${NOTICE} + env(safe-area-inset-bottom));
    scroll-padding-bottom: calc(${MOBILE_LOG_ROOM} + ${NOTICE});
  }

  ${({ $broadcast }) => ($broadcast ? broadcastFrame : classicFrame)}

  /* A full-screen stage includes the interactive controls and decisions. The
     shared fullscreen hook also fills the viewport on browsers without the API. */
  &[data-field-full] {
    position: fixed;
    inset: 0;
    width: 100%;
    height: 100dvh;
    box-sizing: border-box;
    z-index: 1000;
    padding: max(6px, env(safe-area-inset-top)) max(8px, env(safe-area-inset-right))
      max(6px, env(safe-area-inset-bottom)) max(8px, env(safe-area-inset-left));
    background: ${({ theme }) => theme.colors.bgGame};
    overflow: auto;
    scroll-padding-block: 8px;
    [data-testid="log-panel"] {
      display: none;
    }
    > ${Controls}, > ${DecisionArea} {
      order: 1;
      flex: none;
    }
    > [data-game-body] {
      display: flex;
      flex: 1 0 170px;
      margin: 0;
      min-height: 170px;
    }
    [data-testid="field-view"] {
      height: 100%;
      flex: 1;
      min-height: 170px;
    }
    [data-testid="classic-caption"] {
      inset: auto 0 ${({ theme }) => theme.spacing.s6} 96px;
      max-width: min(60ch, 100% - 96px);
    }
  }

  ${mq.mobile} {
    /* Four lines at 1.25 plus the caption surface. Share this strip with
       the weather, even on older saves without weather. Never cover the count. */
    &[data-field-captions] {
      --field-caption-room: calc(
        5 * ${({ theme }) => theme.fontSizes.base} + ${({ theme }) => theme.spacing.sm}
      );
    }
    &:has([data-field-choice]) [data-testid="scoreboard"],
    &:has([data-testid="classic-caption"]) [data-testid="weather"] {
      visibility: hidden;
    }
  }
`;

export const GameBody = styled.div<{ $single?: boolean }>`
  display: flex;
  flex-direction: column;
  gap: ${({ theme }) => theme.spacing.md};
  align-items: stretch;
  margin-top: ${({ theme }) => theme.spacing.s14};

  ${mq.desktop} {
    display: grid;
    grid-template-columns: ${({ $single }) => ($single ? "minmax(0, 1fr)" : "2.2fr 1fr")};
    gap: ${({ theme }) => theme.spacing.xl};
    align-items: stretch;
  }

  ${mq.tablet} {
    flex: 1 0 auto;
    margin-top: ${({ theme }) => theme.spacing.s10};
    gap: ${({ theme }) => theme.spacing.md};
  }

  ${mq.mobile} {
    flex: 1 0 auto;
    overflow: ${({ $single }) => ($single ? "hidden" : "visible")};
    margin-top: ${({ theme }) => theme.spacing.sm};
    [data-field-captions] & {
      margin-top: 0;
    }
    gap: 0;
  }
`;

export const FieldPanel = styled.div`
  position: relative;
  min-width: 0;

  [data-field-full] & {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-height: 170px;
  }

  ${mq.mobile} {
    flex: 1;
    /* From the outfield down to home plate. */
    min-height: calc(${MOBILE_FIELD} * 1.08);
    display: flex;
    flex-direction: column;
    /* Long names and larger text can extend the strip towards the field.
       Short captions share a fixed area so the field stays still between calls. */
    [data-field-captions] & {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      grid-template-rows: minmax(var(--field-caption-room), auto) minmax(
          calc(${MOBILE_FIELD} * 1.08),
          1fr
        );
      margin-top: calc(-1 * var(--field-caption-room));
      [data-testid="field-view"] {
        grid-row: 2;
      }
      [data-testid="classic-caption"] {
        grid-row: 1;
        align-self: center;
        position: static;
        padding-block: ${({ theme }) => theme.spacing.xxs};
      }
    }
  }
`;

export const LoadingScreen = styled.div`
  display: flex;
  align-items: center;
  justify-content: center;
  flex-wrap: wrap;
  padding: 1rem;
  gap: 0.75rem;
  span {
    width: 100%;
  }
  button {
    min-width: 44px;
    min-height: 44px;
    cursor: pointer;
    padding: 0.5rem 1rem;
    font: inherit;
    background: none;
    color: ${({ theme }) => theme.colors.textPrimary};
    border: 1px solid currentColor;
    border-radius: ${({ theme }) => theme.radii.sm};
  }
  button:focus-visible {
    outline: 3px solid currentColor;
    outline-offset: 3px;
  }
  color: ${({ theme }) => theme.colors.textMuted};
  text-align: center;
  margin: ${({ theme }) => theme.spacing.s48} auto;
  font-family: monospace;
`;

/**
 * One-time dismissible banner shown when a loaded save's steal threshold is
 * silently clamped to STEAL_PCT_MIN (65%).  Rendered inside GameInner so it
 * appears within the game view rather than as a full-page overlay.
 */
export const StealClampNotice = styled.div`
  position: fixed;
  top: var(--header-height, 0px);
  left: 0;
  right: 0;
  z-index: 9998;
  background: ${({ theme }) => theme.colors.bgWarn};
  color: ${({ theme }) => theme.colors.textPrimary};
  padding: ${({ theme }) => theme.spacing.s10} ${({ theme }) => theme.spacing.lg};
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: ${({ theme }) => theme.spacing.md};
  font-size: ${({ theme }) => theme.fontSizes.subLg};

  button {
    background: none;
    border: 1px solid ${({ theme }) => theme.colors.borderWhiteAlpha};
    color: ${({ theme }) => theme.colors.textPrimary};
    cursor: pointer;
    padding: ${({ theme }) => theme.spacing.xxs} ${({ theme }) => theme.spacing.sm};
    border-radius: ${({ theme }) => theme.radii.sm};
    font-size: ${({ theme }) => theme.fontSizes.bodyLg};
  }
`;

export const LogPanel = styled.div`
  min-width: 0;
  overflow-y: auto;
  border-top: 1px solid ${({ theme }) => theme.colors.borderGameSection};
  padding-top: ${({ theme }) => theme.spacing.sm};

  ${mq.desktop} {
    border-top: none;
    border-left: 1px solid ${({ theme }) => theme.colors.borderGameSection};
    padding-left: ${({ theme }) => theme.spacing.lg};
    padding-top: 0;
  }

  ${mq.tablet} {
    /* Takes the room that is left, but always enough to read. */
    flex: 1 0 240px;
    overflow-y: auto;
  }

  /* On low windows the outer game page owns scrolling, including the last row. */
  ${mq.shortNotMobile} {
    flex: none;
    min-height: max-content;
    overflow: visible;
  }

  ${mq.mobile} {
    position: fixed;
    bottom: ${NOTICE};
    left: 0;
    width: 100%;
    height: ${MOBILE_LOG_ROOM};
    overflow-y: auto;
    background: ${({ theme }) => theme.colors.bgVoid};
    border-top: 1px solid ${({ theme }) => theme.colors.borderLog};
    border-left: none;
    padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.lg};
    padding-bottom: env(safe-area-inset-bottom);
    box-shadow: 0 -6px 12px ${({ theme }) => theme.colors.shadowDark};
    z-index: 10;
  }
`;

/** Under a notice that stands alone, at the bottom of the window. */
export const LooseFooter = styled.div`
  position: sticky;
  top: 100dvh;
  padding: 0 ${({ theme }) => theme.spacing.lg} ${({ theme }) => theme.sizes.bottomRoom};
`;

/** Two buttons beside a note: next to each other, or below each other on a phone. */
export const NoteActions = styled.div`
  display: flex;
  gap: ${({ theme }) => theme.spacing.sm};

  ${mq.mobile} {
    flex-direction: column;
  }
`;
