import * as React from "react";

import styled from "styled-components";

import Icon from "../Icon";
import { Channel, Note } from "../panel/styles";
import type { AlertControls } from "../props";
import { type BroadcastSettings, overallVolume } from "../settings";
import { restoreSound } from "../settingsFields";
import { IconButton, QuietButton } from "../shared.styles";

const UnmuteButton = styled(QuietButton)`
  margin-bottom: ${({ theme }) => theme.spacing.md};
`;

type Props = React.PropsWithChildren<{
  settings: BroadcastSettings;
  onChange: (patch: Partial<BroadcastSettings>) => void;
}>;

/** Editing individual levels never lifts the overall mute. */
export function VolumeGroup({ settings, onChange, children }: Props) {
  const group = React.useRef<HTMLDivElement>(null);
  const notice = React.useId();
  const muted = overallVolume(settings) === 0;
  return (
    <div
      ref={group}
      role="group"
      aria-label="Volume levels"
      aria-describedby={muted ? notice : undefined}
    >
      {muted && (
        <>
          <Note id={notice}>Sound is muted. Unmute to hear your changes.</Note>
          <UnmuteButton
            type="button"
            onClick={() => {
              onChange(restoreSound(settings));
              group.current?.querySelector<HTMLInputElement>("input:enabled")?.focus();
            }}
          >
            Unmute sound
          </UnmuteButton>
        </>
      )}
      {children}
    </div>
  );
}

/** Menu music and alerts keep their own remembered volumes, on a scale from zero to one. */
export function Level({ label, controls }: { label: string; controls: AlertControls }) {
  const muted = controls.volume === 0;
  return (
    <Channel>
      <span>{label}</span>
      <input
        type="range"
        min={0}
        max={1}
        step={0.05}
        value={controls.volume}
        onChange={controls.onVolumeChange}
        aria-label={`${label} volume`}
        aria-valuetext={`${Math.round(controls.volume * 100)}%`}
      />
      <IconButton
        type="button"
        aria-pressed={muted}
        aria-label={`Mute ${label.toLowerCase()}`}
        onClick={controls.onToggleMute}
      >
        <Icon name={muted ? "mute" : "sound"} />
      </IconButton>
    </Channel>
  );
}
