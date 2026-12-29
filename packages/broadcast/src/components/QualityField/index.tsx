import * as React from "react";

import styled from "styled-components";

import type { PictureControls } from "../props";
import type { BroadcastSettings, QualityChoice } from "../settings";
import { QUALITY_OPTIONS, RESOLUTION_OPTIONS } from "../settings";
import { Field } from "../SettingsPanel/styles";
import { SelectBox } from "../shared.styles";
import { Note } from "../VoicePackSection/styles";

type Props = {
  settings: Pick<BroadcastSettings, "quality" | "renderScale">;
  picture: PictureControls;
  onChange: (patch: Partial<BroadcastSettings>) => void;
};

const REFRESH_MS = 1000;

const PictureField = styled(Field)`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing.sm};

  select {
    flex: 1 1 11em;
    max-width: 100%;
    min-height: ${({ theme }) => theme.sizes.btnLg};
  }
`;

/** Graphics quality, with the level Automatic is using and the size being drawn. */
const QualityField: React.FunctionComponent<Props> = ({ settings, picture, onChange }) => {
  const { quality, renderScale } = settings;
  const hint = React.useId();
  const { autoLevel, size } = picture;
  const [drawn, setDrawn] = React.useState(size);
  const latest = React.useRef(size);
  latest.current = size;
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      const next = latest.current();
      setDrawn((now) => (now?.width === next?.width && now?.height === next?.height ? now : next));
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const levelName = QUALITY_OPTIONS.find(({ value }) => value === autoLevel)?.label;
  return (
    <>
      <PictureField>
        Graphics quality
        <SelectBox
          value={quality}
          onChange={(e) => onChange({ quality: e.target.value as QualityChoice })}
        >
          {QUALITY_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {value === "auto" ? `Automatic (${levelName})` : label}
            </option>
          ))}
        </SelectBox>
      </PictureField>
      <PictureField>
        3D resolution
        <SelectBox
          value={renderScale}
          aria-describedby={hint}
          onChange={(e) => {
            const selected = RESOLUTION_OPTIONS.find(
              ({ value }) => value === Number(e.target.value),
            );
            if (selected) onChange({ renderScale: selected.value });
          }}
        >
          {RESOLUTION_OPTIONS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </SelectBox>
      </PictureField>
      <Note id={hint}>
        Scales the width and height of the selected quality. Lower values may improve performance.
        Text stays sharp.
        {renderScale === 125 &&
          " Ultra gives the sharpest picture. The boost stops at 4K or 3× pixel density and may be limited by your device."}
      </Note>
      {drawn && (
        <Note data-testid="broadcast-picture-size">
          Drawing {drawn.width} × {drawn.height} pixels.
          {quality === "auto" && " Automatic lowers this if the game starts to stutter."}
        </Note>
      )}
    </>
  );
};

export default QualityField;
