import * as React from "react";

import type { GameView, Presentation } from "../settings";
import { choosePresentation, presentationFor, useBroadcastSettings } from "../settings";
import { SrOnly } from "../shared.styles";
import { Choice, FieldToggle, LongLabel, Picker, Reason, Switch } from "./styles";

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

export const ViewSwitcher: React.FunctionComponent<ViewSwitcherProps> = ({
  view,
  onViewChange,
  unavailableReason = null,
  lastFailure = null,
  compact = false,
}) => {
  const name = React.useId();
  const reasonId = React.useId();
  const [settings, setSettings] = useBroadcastSettings();
  const current = presentationFor(view, settings, unavailableReason);
  const radio = current !== "tv";
  const note = unavailableReason ?? lastFailure;
  const choose = (target: Presentation) => {
    const { view: nextView, patch } = choosePresentation(settings, target);
    // The current display wins over older preferences when returning from Radio.
    if (target === "tv" && current !== "tv") patch.radioDisplay = current;
    setSettings(patch);
    onViewChange(nextView);
  };
  return (
    <Picker data-testid="view-switcher">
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
      {note && (
        <Reason id={reasonId} role="status" data-testid="broadcast-unavailable">
          {unavailableReason !== null ? "TV is unavailable. " : ""}
          {note}
        </Reason>
      )}
    </Picker>
  );
};
