import * as React from "react";

import { PageList, SelectField, SwitchField } from "@blipit/broadcast/components/panel/fields";
import PanelHeading from "@blipit/broadcast/components/panel/PanelHeading";
import { Note } from "@blipit/broadcast/components/panel/styles";
import { usePages } from "@blipit/broadcast/components/panel/usePages";
import { useBroadcastSettings } from "@blipit/broadcast/components/settings";
import { autoQuality } from "@blipit/broadcast/hooks/pictureLevel";
import type { PitchKind } from "@blipit/engine";
import styled from "styled-components";

import PictureAndSound from "../../components/PauseMenu/PictureAndSound";
import { GoOn, Leave, Sheet } from "../../components/PauseMenu/styles";
import { pitchingStatus } from "../../pitchingStatus";
import { curve, samples, start } from "../../utils/drawPitch";

const Paths = styled.ol`
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  gap: 0.5rem;
  li {
    display: flex;
    gap: 1rem;
    align-items: center;
  }
  svg {
    height: 5rem;
    width: 5rem;
    background: #0c2134;
    border-radius: 12px;
  }
  strong {
    display: block;
    text-transform: capitalize;
  }
`;
const Cover = styled.dialog`
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100%;
  max-width: none;
  max-height: none;
  border: 0;
  padding: 0;
  margin: 0;
  background: transparent;
  &::backdrop {
    background: #06121a70;
  }
`;
export const defaults = {
  buttons: false,
  zone: true,
  guide: true,
  target: true,
  coach: true,
  feedback: true,
  aim: true,
  left: false,
  tap: false,
  auto: true,
};
export type Options = typeof defaults;
const titles = {
  guide: "Pitch guide",
  help: "Pitching help",
  shared: "Picture, sound and captions",
};
type Picture = React.ComponentProps<typeof PictureAndSound>["picture"];
interface Props {
  options: Options;
  update: (patch: Partial<Options>) => void;
  kind: PitchKind;
  kinds: readonly PitchKind[];
  arm: "L" | "R";
  choose: (kind: PitchKind) => void;
  picture?: Picture;
  resume: () => void;
  leave: () => void;
  chart: () => void;
  busy: boolean;
}
export function PitchPause({
  options,
  update,
  kind,
  kinds,
  arm,
  choose,
  picture,
  resume,
  leave,
  chart,
  busy,
}: Props) {
  const [settings, onChange] = useBroadcastSettings();
  const ref = React.useRef<HTMLDialogElement>(null);
  const sheet = React.useRef<HTMLElement>(null);
  const { page, setPage, backRef } = usePages<keyof typeof titles>(sheet);
  const title = page ? titles[page] : "Paused";
  const go = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const el = ref.current!;
    el.showModal();
    go.current?.focus();
    return () => el.close();
  }, []);
  function toggle(key: keyof Options, label: string) {
    return (
      <SwitchField
        label={label}
        checked={options[key]}
        onChange={(value) => update({ [key]: value })}
      />
    );
  }
  return (
    <Cover
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        if (page && e.cancelable) setPage(null);
        else resume();
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") {
          e.preventDefault();
          e.stopPropagation();
          if (!e.repeat) {
            if (page) setPage(null);
            else resume();
          }
          return;
        }
        if (
          e.code === "KeyP" &&
          !e.repeat &&
          !e.altKey &&
          !e.ctrlKey &&
          !e.metaKey &&
          !(e.target instanceof HTMLSelectElement)
        ) {
          e.preventDefault();
          resume();
        }
      }}
    >
      <Sheet ref={sheet} data-testid="practice-pause" aria-label={title}>
        <PanelHeading
          title={title}
          back={
            page
              ? { label: "Back to the pause menu", onClick: () => setPage(null), ref: backRef }
              : null
          }
          close={{ label: "Close and play", onClick: resume }}
        />
        {page === "shared" && (
          <PictureAndSound
            settings={settings}
            onChange={onChange}
            picture={picture ?? { autoLevel: autoQuality(), size: () => null }}
          />
        )}
        {page === "guide" && (
          <>
            <Note>
              {arm === "L" ? "Left" : "Right"}-handed pitcher. Draw from the white ball up to the
              gold ring. Try the shape anywhere in the zone or press its number to lock it in. Press
              0 to draw freely.
            </Note>
            <Paths>
              {kinds.map((pitch, i) => {
                const guide = curve({ kind: pitch, left: arm === "L", at: { x: 0, y: 0 } });
                const bend = guide(0.5).x;
                return (
                  <li key={pitch}>
                    <svg aria-hidden="true" viewBox="-1.9 -.55 3.8 3.8">
                      <polyline
                        points={samples(guide)
                          .map((p) => p.x + "," + -p.y)
                          .join(" ")}
                        fill="none"
                        stroke="#7af9f5"
                        strokeWidth=".085"
                      />
                      <circle
                        cx="0"
                        cy="0"
                        r=".25"
                        fill="none"
                        stroke="#ffcb56"
                        strokeWidth=".08"
                      />
                      <circle cx="0" cy={-start.y} r=".18" fill="white" />
                    </svg>
                    <div>
                      <strong>
                        {i + 1} · {pitch}
                      </strong>
                      {bend === 0
                        ? "Straight up"
                        : (Math.abs(bend) > 0.6 ? "Wide bend " : "Slight bend ") +
                          (bend > 0 ? "right" : "left")}
                    </div>
                  </li>
                );
              })}
            </Paths>
          </>
        )}
        {page === "help" && (
          <>
            <SwitchField
              label="Show helpers"
              checked={
                options.zone ||
                options.target ||
                options.guide ||
                options.aim ||
                options.feedback ||
                options.coach
              }
              onChange={(show) =>
                update({
                  zone: show,
                  target: show,
                  guide: show,
                  aim: show,
                  feedback: show,
                  coach: show,
                })
              }
            />
            {toggle("aim", "Aim cross")}
            {toggle("zone", "Strike zone")}
            {toggle("target", "Target ring")}
            {toggle("guide", "Gesture guide and trail")}
            {toggle("feedback", "Last pitch markers")}
            {toggle("coach", "Coaching tips and results")}
            <Note as="h3">Why a pitch can miss</Note>
            <Note>
              The cyan cross marks your aim. Shape measures how closely you followed the pitch
              gesture. Shape or timing can shift the throw. The pitcher’s control adds variation,
              even with perfect input. The diamond shows where the ball crossed the plate. Only that
              crossing counts. See Drills &amp; chart for the steps.
            </Note>
            <Note as="h3">Keyboard</Note>
            <Note>
              {kinds.map((k, i) => String(i + 1) + " " + k).join(" · ")}. Press 0 for free drawing.
              Aim with the arrows, hold Space and release at the click. Enter throws without timing.
              Escape cancels a windup. P pauses or resumes.
            </Note>
            <Note>
              Draw from the ball and lift where you want the pitch to cross. Free drawing matches
              the closest pitch this pitcher throws. Choose a specific pitch to see its guide.
            </Note>
          </>
        )}
        {!page && (
          <>
            <Note>{pitchingStatus}</Note>
            <GoOn ref={go} type="button" onClick={resume}>
              Go on
            </GoOn>
            <GoOn type="button" disabled={busy} onClick={chart}>
              Drills &amp; chart
            </GoOn>
            <SelectField
              label="How you pitch"
              value={options.tap ? "tap" : options.auto ? "auto" : "draw"}
              options={[
                { value: "auto", label: "Free drawing" },
                { value: "draw", label: "Draw a chosen pitch" },
                { value: "tap", label: "Tap to throw" },
              ]}
              onChange={(mode) => update({ tap: mode === "tap", auto: mode === "auto" })}
            />
            {!options.auto && (
              <SelectField
                label="Pitch"
                value={kind}
                options={kinds.map((k) => ({ value: k, label: k }))}
                onChange={choose}
              />
            )}
            {toggle("buttons", "Pitch buttons")}
            {options.buttons && toggle("left", "Controls on left")}
            <PageList
              pages={[
                { name: "guide", title: titles.guide, now: kinds.join(" · ") },
                { name: "help", title: titles.help, now: "Helpers and keyboard controls" },
                { name: "shared", title: titles.shared, now: "Quality, sound and motion" },
              ]}
              onPage={setPage}
            />
            <Leave type="button" onClick={leave}>
              Choose another player
            </Leave>
          </>
        )}
      </Sheet>
    </Cover>
  );
}
