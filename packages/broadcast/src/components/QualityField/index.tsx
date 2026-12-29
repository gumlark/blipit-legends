import * as React from "react";

import styled from "styled-components";

import type { PictureSize } from "../../renderer/scene/BroadcastScene";
import type { PictureControls } from "../props";
import type { BroadcastSettings, QualityChoice } from "../settings";
import { QUALITY_OPTIONS, qualityOptions, RESOLUTION_OPTIONS } from "../settings";
import { Field } from "../SettingsPanel/styles";
import { SelectBox } from "../shared.styles";
import { Note } from "../VoicePackSection/styles";

type Props = {
  settings: Pick<BroadcastSettings, "quality" | "renderScale">;
  picture: PictureControls;
  onChange: (patch: Partial<BroadcastSettings>) => void;
};

const REFRESH_MS = 1000;

const limits = {
  device: "The device limits the picture size.",
  density: "The boost has reached the 3× pixel density limit.",
  budget: "The boost has reached the 4K pixel budget.",
};

const dimensions = ({ width, height }: PictureSize["preset"]) => `${width} × ${height}`;

const readout = (size: PictureSize | null) => {
  if (!size) return "";
  const { preset, ceiling, reduced, limit } = size;
  const parts = [`Drawing ${dimensions(size)} pixels.`];
  if (reduced) {
    parts.push(`Automatic lowered resolution from ${dimensions(ceiling)} for smoother motion.`);
  }
  if (dimensions(preset) !== dimensions(reduced ? ceiling : size)) {
    parts.push(`100% starts at ${dimensions(preset)}.`);
  }
  if (limit) parts.push(limits[limit]);
  return parts.join(" ");
};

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
  const qualityHint = React.useId();
  const hint = React.useId();
  const { autoLevel, size } = picture;
  const [drawn, setDrawn] = React.useState(() => readout(size()));
  const latest = React.useRef(size);
  latest.current = size;
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setDrawn(readout(latest.current()));
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const offered = qualityOptions();
  const levelName = QUALITY_OPTIONS.find(({ value }) => value === autoLevel)?.label;
  return (
    <>
      <PictureField>
        Graphics quality
        <SelectBox
          value={quality}
          aria-describedby={qualityHint}
          onChange={(e) => onChange({ quality: e.target.value as QualityChoice })}
        >
          {offered.map(({ value, label }) => (
            <option key={value} value={value}>
              {value === "auto" ? `Automatic (${levelName})` : label}
            </option>
          ))}
        </SelectBox>
      </PictureField>
      <Note id={qualityHint}>
        Low keeps things simple for older phones.{" "}
        {offered.length === QUALITY_OPTIONS.length && "Ultra shows the most crowd detail. "}
        Automatic picks a preset, learns from how smoothly it runs and adjusts resolution for
        smoother play.
      </Note>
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
        100% uses the selected quality preset’s starting pixel dimensions. These can differ from
        your screen’s native resolution. Lower the percentage for smoother motion or raise it for
        sharper detail. Text stays sharp.
        {renderScale === 125 &&
          " The boost stops at 8.3 million pixels (4K), 3× pixel density or your device’s limit."}
      </Note>
      {drawn && <Note data-testid="broadcast-picture-size">{drawn}</Note>}
    </>
  );
};

export default QualityField;
