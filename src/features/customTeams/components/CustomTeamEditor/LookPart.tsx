import * as React from "react";

import { tabId, useTabs } from "@gumlark/blipit-components/game/Tabs/index";

import type { TeamColors } from "@storage/types";

import type { EditorAction, EditorState } from "./editorState";
import { Scroller } from "./Scroller";
import { TeamColorsSection } from "./TeamColorsSection";
import { TeamJerseySection } from "./TeamJerseySection";
import { TeamLogoSection } from "./TeamLogoSection";
import { LookTab, LookTabs } from "./workspaceStyles";

const TABS = [
  { id: "colors", label: "Colors" },
  { id: "jersey", label: "Jersey" },
  { id: "mascot", label: "Mascot" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const PANEL_ID = "look-panel";

type Props = {
  teamId: string;
  generatedColors?: TeamColors;
  state: EditorState;
  dispatch: React.Dispatch<EditorAction>;
  /** What stops the team from being saved, or was kept. */
  children?: React.ReactNode;
};

/** Colors, jersey and mascot, one at a time so that they fit beside the 3D players. */
export const LookPart: React.FunctionComponent<Props> = ({
  teamId,
  generatedColors,
  state,
  dispatch,
  children,
}) => {
  const [open, setOpen] = React.useState<TabId>("colors");
  const getTabProps = useTabs({ tabs: TABS, open, panelId: PANEL_ID, onOpen: setOpen });

  return (
    <>
      <LookTabs role="tablist" aria-label="Look">
        {TABS.map(({ id, label }) => (
          <LookTab key={id} {...getTabProps(id)} data-testid={`look-tab-${id}`}>
            {label}
          </LookTab>
        ))}
      </LookTabs>
      <Scroller role="tabpanel" id={PANEL_ID} aria-labelledby={tabId(PANEL_ID, open)}>
        {children}
        {open === "colors" && (
          <TeamColorsSection
            teamId={teamId}
            generatedColors={generatedColors}
            state={state}
            dispatch={dispatch}
          />
        )}
        {open === "jersey" && (
          <TeamJerseySection teamId={teamId} state={state} dispatch={dispatch} />
        )}
        {open === "mascot" && <TeamLogoSection teamId={teamId} state={state} dispatch={dispatch} />}
      </Scroller>
    </>
  );
};
