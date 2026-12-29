import * as React from "react";

import {
  ChoiceField,
  PageList,
  SegmentField,
  SelectField,
  SwitchField,
} from "@blipit/broadcast/components/panel/fields";
import PanelHeading from "@blipit/broadcast/components/panel/PanelHeading";
import { Note } from "@blipit/broadcast/components/panel/styles";
import { usePages } from "@blipit/broadcast/components/panel/usePages";
import { labelOf, QUALITY_OPTIONS } from "@blipit/broadcast/components/settings";

import type { TeamWithRoster } from "@storage/types";

import type { BattingSettings } from "../../hooks/usePracticeSettings";
import { handOf, handOptions } from "../../utils/picks";
import { HEIGHTS, LEVEL_OPTIONS } from "../../utils/words";
import BattingHelp from "./BattingHelp";
import PictureAndSound from "./PictureAndSound";
import { GoOn, Leave, Sheet } from "./styles";

const WAYS = [
  { value: true, label: "Flick" },
  { value: false, label: "Tap" },
];
const TITLES = { help: "Batting help", shared: "Picture and sound" } as const;

interface Props {
  /** The picture and sound settings of the 3D game. */
  shared: React.ComponentProps<typeof PictureAndSound>;
  team: TeamWithRoster;
  settings: BattingSettings;
  update: (patch: Partial<BattingSettings>) => void;
  hasKeyboard: boolean;
  /** Not when the header's menu paused it: that closes when the focus goes elsewhere. */
  takesFocus: boolean;
  onResume: () => void;
  onLeave: () => void;
}

/** The practice's own rows, in the panel that the 3D game has for its settings. */
const PauseMenu: React.FunctionComponent<Props> = (props) => {
  const { shared, team, settings, update, hasKeyboard, takesFocus, onResume, onLeave } = props;
  const sheet = React.useRef<HTMLElement>(null);
  const { page, setPage, backRef } = usePages<keyof typeof TITLES>(sheet);
  const [focusesFirst] = React.useState(takesFocus);
  const goOn = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    if (focusesFirst) goOn.current?.focus({ preventScroll: true });
  }, [focusesFirst]);
  const { quality, renderScale } = shared.settings;
  const title = page ? TITLES[page] : "Paused";
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key !== "Escape") return;
    if (page) setPage(null);
    else onResume();
  };
  return (
    <Sheet
      ref={sheet}
      data-tool
      data-testid="practice-pause"
      aria-label={title}
      onKeyDown={onKeyDown}
    >
      <PanelHeading
        title={title}
        back={
          page
            ? { label: "Back to the pause menu", onClick: () => setPage(null), ref: backRef }
            : null
        }
        close={{ label: "Close and play", onClick: onResume }}
      />
      {page === "help" && (
        <BattingHelp settings={settings} update={update} hasKeyboard={hasKeyboard} />
      )}
      {page === "shared" && <PictureAndSound {...shared} />}
      {!page && (
        <>
          <GoOn ref={goOn} type="button" onClick={onResume}>
            Go on
          </GoOn>
          <SelectField
            label="Level"
            data-testid="practice-level"
            value={settings.level}
            options={LEVEL_OPTIONS}
            onChange={(level) => update({ level })}
          />
          <SwitchField
            label="Go up a level when you hit well"
            checked={settings.climbs}
            onChange={(climbs) => update({ climbs })}
          />
          <SelectField
            label="Pitcher throws"
            data-testid="practice-throws"
            value={handOf(team, settings.throws)}
            options={handOptions(team)}
            onChange={(throws) => update({ throws })}
          />
          <Note as="h3">How you swing</Note>
          <SegmentField
            label="How you swing"
            value={settings.flicks}
            options={WAYS}
            onChange={(flicks) => update({ flicks })}
          />
          {settings.flicks ? (
            <Note>
              Flick up as you swing for fly balls, or down for grounders. A plain tap swings
              straight.
            </Note>
          ) : (
            <ChoiceField
              label="Every tap swings"
              value={settings.height}
              options={HEIGHTS}
              onChange={(height) => update({ height })}
            />
          )}
          <PageList
            pages={[
              { name: "help", title: TITLES.help, now: "Timing, strike zone" },
              {
                name: "shared",
                title: TITLES.shared,
                now: `${labelOf(QUALITY_OPTIONS, quality)}, ${renderScale}%`,
              },
            ]}
            onPage={setPage}
          />
          <Leave type="button" onClick={onLeave}>
            Choose another player
          </Leave>
        </>
      )}
    </Sheet>
  );
};

export default PauseMenu;
