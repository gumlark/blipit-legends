import * as React from "react";

import { usePages } from "@blipit/broadcast/components/panel/usePages";
import {
  DEFAULT_BROADCAST_SETTINGS,
  useBroadcastSettings,
} from "@blipit/broadcast/components/settings";
import SettingsPanel from "@blipit/broadcast/components/SettingsPanel";
import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import MenuSettings from "./MenuSettings";

vi.mock("@blipit/broadcast/components/panel/usePages", () => ({
  usePages: vi.fn<typeof usePages>(),
}));
vi.mock("@blipit/broadcast/analytics/usePanelReport", () => ({
  usePanelReport:
    vi.fn<typeof import("@blipit/broadcast/analytics/usePanelReport").usePanelReport>(),
}));
vi.mock("@shared/components/Icon", () => ({
  default: vi.fn<typeof import("@shared/components/Icon").default>(() => <span />),
}));
vi.mock(import("@blipit/broadcast/components/settings"), async (original) => ({
  ...(await original()),
  useBroadcastSettings: vi.fn<typeof useBroadcastSettings>(),
}));
vi.mock("@blipit/broadcast/components/SettingsPanel", () => ({
  default: vi.fn<typeof SettingsPanel>(() => null),
  settingsPages: vi.fn<typeof import("@blipit/broadcast/components/SettingsPanel").settingsPages>(
    () => ({
      volumes: "All volumes",
      captions: "Captions and voices",
      picture: "Picture quality",
      motion: "Motion",
    }),
  ),
}));

it.each([true, false])(
  "routes header edits to the active mix and returns from the submenu (field=%s)",
  (field) => {
    const update = vi.fn();
    const setPage = vi.fn();
    const controls = { volume: 0.4, onVolumeChange: vi.fn(), onToggleMute: vi.fn() };
    const restore = vi.fn();
    vi.mocked(usePages).mockReturnValue({
      page: "volumes",
      setPage,
      reset: vi.fn(),
      backRef: React.createRef<HTMLButtonElement>(),
    });
    vi.mocked(useBroadcastSettings).mockReturnValue([
      { ...DEFAULT_BROADCAST_SETTINGS, watching: "tv", radioMute: true },
      update,
    ]);
    render(
      <MenuSettings field={field} restoreAnnouncements={restore} alerts={controls} music={controls}>
        Backup
      </MenuSettings>,
    );
    expect(screen.queryByText("Backup")).toBeNull();
    const props = vi.mocked(SettingsPanel).mock.calls.at(-1)![0];
    expect(props).toMatchObject({
      menu: controls,
      alerts: controls,
      picture: null,
      hasKeyboard: false,
      radioMutes: { announcements: restore },
    });
    expect(props.settings.muted.booth).toBe(field);
    const muted = { ...props.settings.muted, booth: !field };
    props.onChange({ muted });
    expect(update).toHaveBeenCalledWith(field ? { radioMute: false } : { muted });
    fireEvent.click(screen.getByRole("button", { name: "Back to Settings" }));
    expect(setPage).toHaveBeenCalledWith(null);
  },
);
