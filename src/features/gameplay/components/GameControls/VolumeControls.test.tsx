import * as React from "react";

import {
  BROADCAST_SETTINGS_KEY,
  DEFAULT_BROADCAST_SETTINGS,
} from "@blipit/broadcast/components/settings";
import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import VolumeControls from "./VolumeControls";

const noop = () => {};

describe("VolumeControls", () => {
  afterEach(() => localStorage.removeItem(BROADCAST_SETTINGS_KEY));

  const defaultProps = {
    announcementVolume: 0.8,
    alertVolume: 0.5,
    musicVolume: 0.35,
    onMusicVolumeChange: noop,
    onToggleMusicMute: noop,
    onAnnouncementVolumeChange: noop,
    onAlertVolumeChange: noop,
    onToggleAnnouncementMute: noop,
    onToggleAlertMute: noop,
  };

  it("leaves alerts to the mixer when it already has a manager alert control", () => {
    render(<VolumeControls {...defaultProps} showAlerts={false} />);
    expect(screen.queryByLabelText("Alert volume")).toBeNull();
    expect(screen.getAllByRole("slider")).toHaveLength(2);
  });

  it("shows saved Radio silence on the field and restores only the requested channel", async () => {
    const saved = {
      ...DEFAULT_BROADCAST_SETTINGS,
      watching: "radio",
      muted: { ...DEFAULT_BROADCAST_SETTINGS.muted, booth: true, pa: true },
      volumes: { ...DEFAULT_BROADCAST_SETTINGS.volumes, booth: 0.55, music: 0 },
    };
    localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify(saved));
    const master = vi.fn();
    const change = vi.fn();
    render(
      <VolumeControls
        {...defaultProps}
        radio
        onToggleAnnouncementMute={master}
        onMusicVolumeChange={change}
      />,
    );
    const speech = screen.getByLabelText("Announcement volume");
    const music = screen.getByLabelText("Music volume");
    expect(speech).toHaveValue("0");
    expect(music).toHaveValue("0");
    expect(localStorage.getItem(BROADCAST_SETTINGS_KEY)).toBe(JSON.stringify(saved));
    await userEvent.click(screen.getByRole("button", { name: "Unmute announcements" }));
    expect(master).not.toHaveBeenCalled();
    expect(speech).toHaveValue("0.8");
    expect(music).toHaveValue("0");
    fireEvent.change(music, { target: { value: "0.6" } });
    expect(change).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!)).toMatchObject({
      muted: { booth: false, pa: true, music: false },
      volumes: { booth: 0.55, music: DEFAULT_BROADCAST_SETTINGS.volumes.music },
    });
  });

  it("leaves legacy controls independent of Radio and restores a muted master once", async () => {
    localStorage.setItem(BROADCAST_SETTINGS_KEY, JSON.stringify({ volumes: { booth: 0 } }));
    const toggle = vi.fn();
    const { rerender } = render(<VolumeControls {...defaultProps} />);
    expect(screen.getByLabelText("Announcement volume")).toHaveValue("0.8");
    rerender(
      <VolumeControls
        {...defaultProps}
        radio
        announcementVolume={0}
        onToggleAnnouncementMute={toggle}
      />,
    );
    await userEvent.click(screen.getByRole("button", { name: "Unmute announcements" }));
    expect(toggle).toHaveBeenCalledOnce();
    expect(JSON.parse(localStorage.getItem(BROADCAST_SETTINGS_KEY)!)).toMatchObject({
      watching: "tv",
      commentary: "television",
      volumes: { booth: 1 },
    });
  });

  it("renders distinct announcement, alert and music volume sliders", () => {
    render(<VolumeControls {...defaultProps} />);
    expect(screen.getByRole("slider", { name: /announcement volume/i })).toBeTruthy();
    expect(screen.getByRole("slider", { name: /music volume/i })).toHaveValue("0.35");
    expect(screen.getByRole("slider", { name: /alert volume/i })).toHaveValue("0.5");
  });

  it("shows the speaker when announcement volume > 0", () => {
    render(<VolumeControls {...defaultProps} announcementVolume={0.8} />);
    expect(
      screen.getByRole("button", { name: "Mute announcements" }).querySelector("[data-icon=sound]"),
    ).toBeInTheDocument();
  });

  it("shows the crossed-out speaker when announcement volume is 0", () => {
    render(<VolumeControls {...defaultProps} announcementVolume={0} />);
    expect(
      screen
        .getByRole("button", { name: "Unmute announcements" })
        .querySelector("[data-icon=mute]"),
    ).toBeInTheDocument();
  });

  it("shows the music note when music volume > 0", () => {
    render(<VolumeControls {...defaultProps} musicVolume={0.5} />);
    expect(
      screen.getByRole("button", { name: "Mute music" }).querySelector("[data-icon=music]"),
    ).toBeInTheDocument();
  });

  it("shows the crossed-out speaker when music volume is 0", () => {
    render(<VolumeControls {...defaultProps} musicVolume={0} />);
    expect(
      screen.getByRole("button", { name: "Unmute music" }).querySelector("[data-icon=mute]"),
    ).toBeInTheDocument();
  });

  it("calls onToggleAnnouncementMute when the speaker is clicked", async () => {
    const onToggle = vi.fn();
    render(<VolumeControls {...defaultProps} onToggleAnnouncementMute={onToggle} />);
    await userEvent.click(screen.getByRole("button", { name: /mute announcements/i }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("calls onToggleMusicMute when the music note is clicked", async () => {
    const onToggle = vi.fn();
    render(<VolumeControls {...defaultProps} onToggleMusicMute={onToggle} />);
    await userEvent.click(screen.getByRole("button", { name: /mute music/i }));
    expect(onToggle).toHaveBeenCalledOnce();
  });

  it("renders announcement slider with correct value", () => {
    render(<VolumeControls {...defaultProps} announcementVolume={0.6} />);
    const slider = screen.getByRole("slider", { name: /announcement volume/i }) as HTMLInputElement;
    expect(slider.value).toBe("0.6");
  });

  it("renders alert slider with correct value", () => {
    render(<VolumeControls {...defaultProps} alertVolume={0.3} />);
    const slider = screen.getByRole("slider", { name: /alert volume/i }) as HTMLInputElement;
    expect(slider.value).toBe("0.3");
  });
});
