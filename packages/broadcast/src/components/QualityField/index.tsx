import * as React from "react";

import styled from "styled-components";

import { chooseWebGPU, offersWebGPU, useWebGPUTrial } from "../../hooks/webgpuTrial";
import { isTouch } from "../../isTouch";
import type { PictureSize } from "../../renderer/scene/BroadcastScene";
import { SwitchField } from "../panel/fields";
import { Field, Note } from "../panel/styles";
import type { PictureControls } from "../props";
import type { BroadcastSettings, QualityChoice } from "../settings";
import { QUALITY_OPTIONS, qualityOptions, RESOLUTION_OPTIONS } from "../settings";
import { SelectBox } from "../shared.styles";

type Props = {
  settings: Pick<BroadcastSettings, "quality" | "renderScale" | "showFps">;
  picture: Pick<PictureControls, "autoLevel" | "size"> | null;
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
  if (size.backend) parts.push(`Renderer in use: ${size.backend}.`);
  if (reduced) {
    parts.push(`Automatic lowered resolution from ${dimensions(ceiling)} for smoother motion.`);
  }
  if (dimensions(preset) !== dimensions(reduced ? ceiling : size)) {
    parts.push(`100% starts at ${dimensions(preset)}.`);
  }
  if (limit) parts.push(limits[limit]);
  return parts.join(" ");
};

const ULTRA_ON_A_PHONE =
  " Ultra draws the fullest crowd but uses a lot of battery and memory. If it's too much for this device, 3D goes back to a lighter picture.";

const PictureField = styled(Field)`
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  margin-bottom: ${({ theme }) => theme.spacing.sm};

  select {
    flex: 0 1 12em;
    max-width: 100%;
    min-height: ${({ theme }) => theme.sizes.btnLg};
  }
`;

/** Only a live scene has a size to poll. */
const DrawingSize: React.FunctionComponent<Pick<PictureControls, "size">> = ({ size }) => {
  const [drawn, setDrawn] = React.useState(() => readout(size()));
  const latest = React.useRef(size);
  latest.current = size;
  React.useEffect(() => {
    const timer = window.setInterval(() => {
      setDrawn(readout(latest.current()));
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  return drawn ? <Note data-testid="broadcast-picture-size">{drawn}</Note> : null;
};

function RendererTrial() {
  const enabled = useWebGPUTrial();
  const available = offersWebGPU();
  const hint = React.useId();
  return (
    <>
      <PictureField>
        Renderer
        <SelectBox
          data-renderer-choice=""
          value={enabled && available ? "webgpu" : "webgl"}
          disabled={!available}
          aria-describedby={hint}
          onChange={(event) => chooseWebGPU(event.target.value === "webgpu")}
        >
          <option value="webgl">WebGL 2</option>
          <option value="webgpu">Try WebGPU (beta)</option>
        </SelectBox>
      </PictureField>
      <Note id={hint}>
        {available
          ? "WebGPU is in beta and may stutter or fail on some devices. Try it in Exhibition TV or batting practice. WebGL 2 is the default and returns on failure or reload."
          : "WebGPU (beta) is unavailable in this browser or connection. WebGL 2 is the default."}
      </Note>
    </>
  );
}

/** Graphics quality, with the level Automatic is using and the size being drawn. */
const QualityField: React.FunctionComponent<Props> = ({ settings, picture, onChange }) => {
  const { quality, renderScale } = settings;
  const qualityHint = React.useId();
  const hint = React.useId();
  const offered = qualityOptions();
  const isUltraOffered = offered.some(({ value }) => value === "ultra");
  const ultra =
    isUltraOffered && (isTouch() ? ULTRA_ON_A_PHONE : " Ultra draws the fullest crowd.");
  const levelName = QUALITY_OPTIONS.find(({ value }) => value === picture?.autoLevel)?.label;
  const nameOf = (value: QualityChoice, label: string) => {
    if (value === "auto" && levelName) return `Automatic (${levelName})`;
    return value === "ultra" && isTouch() ? `${label} (heavy)` : label;
  };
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
              {nameOf(value, label)}
            </option>
          ))}
        </SelectBox>
      </PictureField>
      <Note id={qualityHint}>
        Automatic picks what runs smoothly on this device and adjusts as you play. Low suits older
        phones.{ultra}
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
        Lower runs smoother, higher looks sharper. Text stays sharp.
        {renderScale === 125 &&
          " The boost stops at 8.3 million pixels (4K), 3× pixel density or your device’s limit."}
      </Note>
      <RendererTrial />
      <SwitchField
        label="Show FPS"
        checked={settings.showFps}
        onChange={(showFps) => onChange({ showFps })}
      />
      <Note>
        Shows the renderer, frames per second and the longest gap between frames in milliseconds.
        Longer gaps can mean visible skips. Compare at the same quality and resolution.
      </Note>
      {picture && <DrawingSize size={picture.size} />}
    </>
  );
};

export default QualityField;
