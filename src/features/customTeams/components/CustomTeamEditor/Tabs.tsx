import { useTabs } from "@gumlark/blipit-components/game/Tabs/index";

import { ChangedDot, PlayerTabButton, PlayerTabs } from "./playerStyles";
import { SrOnly } from "./workspaceStyles";

type Props<T extends string> = {
  label: string;
  tabs: readonly { id: T; label: string }[];
  open: T;
  /** The id of the panel that they open. */
  panelId: string;
  /** Tabs with something in them that was changed by hand. */
  changed?: ReadonlySet<string>;
  testId: string;
  onOpen: (tab: T) => void;
};

/** Tabs that the arrow keys, Home and End go through. */
export const Tabs = <T extends string>({
  label,
  tabs,
  open,
  panelId,
  changed,
  testId,
  onOpen,
}: Props<T>) => {
  const getTabProps = useTabs({ tabs, open, panelId, onOpen });
  return (
    <PlayerTabs role="tablist" aria-label={label}>
      {tabs.map((tab) => (
        <PlayerTabButton key={tab.id} {...getTabProps(tab.id)} data-testid={`${testId}-${tab.id}`}>
          {tab.label}
          {changed?.has(tab.id) && (
            <>
              <ChangedDot />
              <SrOnly>, changed</SrOnly>
            </>
          )}
        </PlayerTabButton>
      ))}
    </PlayerTabs>
  );
};
