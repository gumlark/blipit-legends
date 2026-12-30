import * as React from "react";

import { PACING_OPTIONS, useBroadcastSettings } from "@blipit/broadcast/components/settings";
import {
  IconButton,
  type PanelName,
  SelectBox,
  TransportBar,
} from "@blipit/broadcast/components/shared.styles";
import { useClassicTransport } from "@feat/gameplay/components/Ball/Playback";
import { usePresentationGate } from "@feat/gameplay/context/presentation";
import { SHOWN_IN_RECORDINGS } from "@feat/recording/masking";
import Icon from "@shared/components/Icon";

import { SPEED_STEPS } from "./constants";
import {
  AutoPlayGroup,
  CaptionSwitch,
  ClassicBar,
  ClassicStrip,
  ManagerLabel,
  SpeedRow,
} from "./styles";

interface Props {
  paused: boolean;
  onPause: () => void;
  speed: number;
  setSpeed: (ms: number) => void;
  gameOver: boolean;
  gameStarted: boolean;
  canManage: boolean;
  views: React.ReactNode;
  settings: React.ReactNode;
  manager: React.ReactNode;
}

// Classic still accepts delays in milliseconds. Keep the labels in sync with TV and Radio.
const speeds = PACING_OPTIONS.map(({ label }, i) => ({ value: String(SPEED_STEPS[i]), label }));

const Available = React.createContext({
  views: false,
  settings: false,
  gameOver: false,
  replaying: false,
});

function Control(props: React.ComponentPropsWithoutRef<"button">) {
  const { views, settings, gameOver, replaying } = React.useContext(Available);
  const label = props["aria-label"];
  if (label === "Pause" || label === "Resume")
    return gameOver ? null : (
      <IconButton {...props} aria-label={`${label} game`} data-testid="pause-play-button" />
    );
  if (label === "More" && !views) return null;
  if (label === "Broadcast settings")
    return settings ? <IconButton {...props} aria-label="Classic settings" /> : null;
  if (label === "Replay the last play") return <IconButton {...props} aria-pressed={replaying} />;
  return <IconButton {...props} />;
}

function Speed(props: React.ComponentPropsWithoutRef<"select">) {
  // The shared toolbar offers a second select for camera angles. Classic has only one view.
  if (props["aria-label"] === "Camera") return null;
  return (
    <SpeedRow {...SHOWN_IN_RECORDINGS}>
      Speed
      <SelectBox {...props} aria-label="Game speed" data-testid="speed-select" />
    </SpeedRow>
  );
}

function Toolbar(props: React.ComponentPropsWithoutRef<"div">) {
  return (
    <ClassicBar
      {...props}
      aria-label="Classic controls"
      data-testid="classic-transport"
      onKeyDown={(event) => {
        // Let the native speed menu keep its arrow keys.
        if (
          !(event.target instanceof HTMLButtonElement) ||
          event.altKey ||
          event.ctrlKey ||
          event.metaKey
        )
          return;
        const buttons = Array.from(
          event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)"),
        );
        const at = buttons.indexOf(event.target);
        const moves: Record<string, number> = {
          ArrowRight: (at + 1) % buttons.length,
          ArrowLeft: (at + buttons.length - 1) % buttons.length,
          Home: 0,
          End: buttons.length - 1,
        };
        const next = moves[event.key];
        if (next === undefined) return;
        event.preventDefault();
        buttons[next]?.focus();
      }}
    />
  );
}

const slots = {
  Bar: Toolbar,
  Icon,
  IconButton: Control,
  SelectBox: Speed,
  ManagerLabel,
};

function CaptionControl() {
  const [{ captions }, update] = useBroadcastSettings();
  return (
    <CaptionSwitch>
      <input
        type="checkbox"
        checked={captions}
        onChange={(event) => update({ captions: event.target.checked })}
      />
      Captions
    </CaptionSwitch>
  );
}

export default function ClassicTransport({
  paused,
  onPause,
  speed,
  setSpeed,
  gameStarted,
  gameOver,
  canManage,
  views,
  settings,
  manager,
}: Props) {
  const { canSkip, canReplay, skip, replay, replaying } = useClassicTransport();
  const classic = usePresentationGate()?.classic;
  const [panel, setPanel] = React.useState<PanelName | null>(views ? "more" : null);
  const strip = React.useRef<HTMLDivElement>(null);
  const content = React.useRef<HTMLDivElement>(null);
  const opening = React.useRef(false);
  React.useLayoutEffect(() => {
    if (!opening.current) return;
    opening.current = false;
    content.current
      ?.querySelector<HTMLElement>("input:checked, input:not(:disabled), button:not(:disabled)")
      ?.focus();
  }, [panel]);

  if (!gameStarted)
    return (
      <>
        <Speed value={speed} onChange={(e) => setSpeed(Number(e.target.value))}>
          {speeds.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </Speed>
        {views}
        <AutoPlayGroup>{settings}</AutoPlayGroup>
      </>
    );

  const body =
    panel === "manager"
      ? manager
      : panel === "settings"
        ? settings
        : panel === "more"
          ? views
          : null;
  return (
    <ClassicStrip
      ref={strip}
      onKeyDown={(e) => {
        if (
          e.key !== "Escape" ||
          !panel ||
          !content.current?.contains(e.target as Node) ||
          e.defaultPrevented ||
          content.current?.querySelector('[role="dialog"], [data-testid="substitution-panel"]')
        )
          return;
        e.stopPropagation();
        strip.current?.querySelector<HTMLButtonElement>('button[aria-expanded="true"]')?.focus();
        setPanel(null);
      }}
    >
      <Available.Provider value={{ views: !!views, settings: !!settings, gameOver, replaying }}>
        <TransportBar
          slots={slots}
          playback={{
            paused,
            onPausedChange: onPause,
            onSkip: canSkip ? skip : null,
            onReplay: canReplay ? replay : null,
            pregame: null,
          }}
          settings={{ watching: "tv", camera: "", pacing: String(speed) }}
          pacingOptions={speeds}
          cameraOptions={[]}
          onSettingsChange={({ pacing }) => {
            if (pacing !== undefined) setSpeed(Number(pacing));
          }}
          canManage={canManage}
          gameOver={gameOver}
          openPanel={panel}
          onTogglePanel={(name) => {
            opening.current = name !== panel;
            setPanel(opening.current ? name : null);
          }}
        />
      </Available.Provider>
      {body && (
        <AutoPlayGroup
          ref={content}
          role="group"
          aria-label={
            panel === "manager"
              ? canManage
                ? "Manager"
                : "Simulation"
              : panel === "settings"
                ? "Sound settings"
                : "More"
          }
        >
          {body}
          {panel === "settings" && classic && <CaptionControl />}
        </AutoPlayGroup>
      )}
    </ClassicStrip>
  );
}
