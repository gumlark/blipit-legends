import * as React from "react";

import { usePanelReport } from "@blipit/broadcast/analytics/usePanelReport";
import { Channel, Field } from "@blipit/broadcast/components/panel/styles";
import { usePages } from "@blipit/broadcast/components/panel/usePages";
import type { AlertControls } from "@blipit/broadcast/components/props";
import {
  settingsForPresentation,
  settingsPatchForPresentation,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import SettingsPanel, {
  type SettingsPage,
  settingsPages,
} from "@blipit/broadcast/components/SettingsPanel";
import { IconButton } from "@blipit/broadcast/components/shared.styles";
import Icon from "@shared/components/Icon";
import styled from "styled-components";

const Card = styled.div`
  grid-column: 1 / -1;
  padding: ${({ theme }) => theme.spacing.sm} ${({ theme }) => theme.spacing.md};
  overflow-wrap: anywhere;
  color: ${({ theme }) => theme.colors.textPrimary};
  width: 100%;
  min-width: 0;
  box-sizing: border-box;

  @container (max-width: 23rem) {
    ${Channel} {
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0;
      span {
        grid-column: 1/-1;
      }
      input {
        min-width: 0;
        margin: 0;
      }
    }
    ${Field} {
      grid-template-columns: minmax(0, 1fr);
    }
  }
`;

type Props = React.PropsWithChildren<{
  field?: boolean;
  restoreAnnouncements?: () => void;
  alerts: AlertControls;
  music: AlertControls;
}>;

/** The header owns Close and Escape. Watch owns the preferences and the pages. */
export default function MenuSettings({
  alerts,
  music,
  field,
  restoreAnnouncements,
  children,
}: Props) {
  const [saved, update] = useBroadcastSettings();
  const settings = React.useMemo(
    () => (field ? settingsForPresentation(saved, "field") : saved),
    [field, saved],
  );
  const panel = React.useRef<HTMLDivElement>(null);
  const { page, setPage, backRef } = usePages<SettingsPage>(panel);
  usePanelReport("menu", settings, [alerts.volume, music.volume]);
  return (
    <>
      {page && (
        <IconButton
          data-back
          ref={backRef}
          type="button"
          aria-label="Back to Settings"
          onClick={() => setPage(null)}
        >
          <Icon name="back" size={20} />
        </IconButton>
      )}
      <h2>{page ? settingsPages(false)[page] : "Settings"}</h2>
      <Card ref={panel}>
        <SettingsPanel
          menu={music}
          radioMutes={{ announcements: restoreAnnouncements }}
          settings={settings}
          onChange={(patch) =>
            update(field ? settingsPatchForPresentation(saved, "field", patch) : patch)
          }
          picture={null}
          alerts={alerts}
          hasKeyboard={false}
          page={page}
          onPage={setPage}
        />
      </Card>
      {!page && children}
    </>
  );
}
