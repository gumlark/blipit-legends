import * as React from "react";

import type { GameView, Presentation } from "../settings";
import { choosePresentation, presentationFor, useBroadcastSettings } from "../settings";
import { SrOnly } from "../shared.styles";
import { Cancel, Choice, FieldToggle, LongLabel, Picker, Reason, Switch } from "./styles";

export type { GameView } from "../settings";

export interface ViewSwitcherProps {
  view: GameView;
  onViewChange: (view: GameView) => void;
  /** Why TV cannot be used here. Null when it can. */
  unavailableReason?: string | null;
  /** A temporary picture failure. TV can be tried again. */
  lastFailure?: string | null;
  compact?: boolean;
}

interface Playback {
  playing: boolean;
  paused: boolean;
  game?: string;
}

const names = { field: "Radio with field", audio: "Audio only", tv: "TV" };

/** The live toolbar owns the request so that closing More cannot lose it.
 * The setup page can change the picture immediately. */
export function useViewSwitcher(
  {
    view,
    onViewChange,
    unavailableReason = null,
    lastFailure = null,
    compact = false,
  }: ViewSwitcherProps,
  playback?: Playback,
) {
  const name = React.useId();
  const reasonId = React.useId();
  const [settings, setSettings] = useBroadcastSettings();
  const current = presentationFor(view, settings, unavailableReason);
  const radio = current !== "tv";
  const note = unavailableReason ?? lastFailure;
  const picker = React.useRef<HTMLDivElement>(null);
  const focus = React.useRef<{ control: HTMLElement; target: Presentation } | null>(null);
  const [request, setRequest] = React.useState<{
    target: Presentation;
    from: Presentation;
    game?: string;
  } | null>(null);
  const queued =
    request?.from === current && request.game === playback?.game ? request.target : null;
  const apply = React.useCallback(
    (target: Presentation) => {
      const control = document.activeElement;
      if (
        playback &&
        control instanceof HTMLElement &&
        (picker.current?.contains(control) || control.closest('[role="toolbar"]'))
      ) {
        focus.current = { control, target };
      }
      // Build the patch now, including any mute or voice changes made while waiting.
      const { view: nextView, patch } = choosePresentation(settings, target);
      // The current display wins over older preferences when returning from Radio.
      if (target === "tv" && current !== "tv") patch.radioDisplay = current;
      setSettings(patch);
      onViewChange(nextView);
    },
    [current, onViewChange, playback, settings, setSettings],
  );
  const choose = (target: Presentation) => {
    // Keep the current play visible through the ruling instead of swapping
    // the interactive field underneath a paused or moving selection.
    if (playback?.playing && target !== current) {
      setRequest({ target, from: current, game: playback.game });
      return;
    }
    setRequest(null);
    apply(target);
  };
  React.useLayoutEffect(() => {
    if (!request || (queued && playback?.playing)) return;
    setRequest(null);
    if (queued) apply(queued);
  }, [apply, playback?.playing, queued, request]);
  React.useLayoutEffect(() => {
    const move = focus.current;
    if (!move || move.target !== current) return;
    focus.current = null;
    // Keep the user's newer focus if they moved to the log or a manager question.
    if (move.control.isConnected || document.activeElement !== document.body) return;
    const toggle = move.control.matches('input[type="checkbox"]') && radio;
    picker.current
      ?.querySelector<HTMLInputElement>(
        toggle ? 'input[type="checkbox"]' : 'input[type="radio"]:checked',
      )
      // It stands where it was pressed, so the game above it must not scroll away.
      ?.focus({ preventScroll: true });
  }, [current, radio]);
  return (
    <Picker ref={picker} data-testid="view-switcher">
      <Switch aria-describedby={note ? reasonId : undefined}>
        <SrOnly as="legend">Game view</SrOnly>
        <Choice>
          <input
            type="radio"
            name={name}
            value="broadcast"
            aria-label="TV (3D)"
            checked={!radio}
            disabled={unavailableReason !== null}
            onChange={() => choose("tv")}
          />
          TV{!compact && <LongLabel>&nbsp;(3D)</LongLabel>}
        </Choice>
        <Choice>
          <input
            type="radio"
            name={name}
            value="radio"
            checked={radio}
            onChange={() => choose(settings.radioDisplay ?? "field")}
          />
          Radio
        </Choice>
      </Switch>
      {radio && (
        <FieldToggle>
          <input
            type="checkbox"
            checked={current === "field"}
            onChange={(e) => choose(e.currentTarget.checked ? "field" : "audio")}
          />
          Show field
        </FieldToggle>
      )}
      <Reason role="status">
        {queued && (
          <>
            {names[queued]} after this play.{playback?.paused && " Resume to finish the play."}
          </>
        )}
      </Reason>
      {queued && (
        <Cancel
          type="button"
          onClick={() => {
            setRequest(null);
            picker.current?.querySelector<HTMLInputElement>('input[type="radio"]:checked')?.focus();
          }}
        >
          Cancel switch
        </Cancel>
      )}
      <Reason id={reasonId} role="status" data-testid={note ? "broadcast-unavailable" : undefined}>
        {note && (
          <>
            {unavailableReason !== null ? "TV is unavailable. " : ""}
            {note}
          </>
        )}
      </Reason>
    </Picker>
  );
}

export const ViewSwitcher = (props: ViewSwitcherProps) => useViewSwitcher(props);
