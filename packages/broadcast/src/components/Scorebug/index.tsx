import * as React from "react";

import TeamLogo from "@feat/teamLogos/components/TeamLogo";

import { shortName } from "../gameFacts";
import type { ScorebugView } from "../scorebugView";
import { describeCount, describeSituation } from "../scorebugView";
import { SrOnly } from "../shared.styles";
import type { TeamPair } from "../teamInk";
import { inkOn } from "../teamInk";
import { useReadingArea } from "../useReadingArea";
import BaseDiamond from "./BaseDiamond";
import {
  Abbreviation,
  BasesButton,
  Bug,
  BugLogo,
  Cell,
  Count,
  FinalCell,
  HalfArrow,
  Inning,
  Matchup,
  Name,
  OutLamp,
  Outs,
  PitchCount,
  PitchLine,
  Player,
  Role,
  Runner,
  Runners,
  Score,
  Situation,
  TeamRow,
  Teams,
} from "./styles";

type Props = {
  field?: boolean;
  covered?: boolean;
  view: ScorebugView;
  teams: TeamPair;
  teamNames: readonly [string, string];
  /** "94 mph Fastball", from the moment it got to the plate. */
  pitch: string | null;
};

const BASE_LABELS = ["1st", "2nd", "3rd"] as const;

/** The persistent score graphic: always on screen in 3D Broadcast. */
const Scorebug: React.FunctionComponent<Props> = ({
  view,
  teams,
  teamNames,
  pitch,
  field,
  covered,
}) => {
  const [showRunners, setShowRunners] = React.useState(false);
  const bases = React.useRef<HTMLButtonElement>(null);
  const runners = view.bases.flatMap(({ occupied, runner }, i) =>
    occupied ? [{ base: BASE_LABELS[i], name: runner ?? "Runner" }] : [],
  );
  const hasRunners = runners.length > 0;
  const list = useReadingArea<HTMLUListElement>(
    field && showRunners && hasRunners && !view.final
      ? runners.map(({ base, name }) => base + name).join("|")
      : null,
  );

  return (
    <Bug
      aria-label="Scoreboard"
      data-testid="broadcast-scorebug"
      $field={field}
      onKeyDown={(event) => {
        if (!field || !showRunners || event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        setShowRunners(false);
        bases.current?.focus({ preventScroll: true });
      }}
    >
      <SrOnly>{describeSituation(view, teamNames)}</SrOnly>
      <SrOnly role="status">{view.final ? "Final" : describeCount(view)}</SrOnly>
      <Situation>
        <Teams aria-hidden="true" $field={field}>
          {([0, 1] as const).map((team) => (
            <TeamRow
              key={team}
              $color={teams[team].primary}
              $ink={inkOn(teams[team].primary)}
              title={teamNames[team]}
            >
              <BugLogo>
                <TeamLogo team={teams[team].logo} size={24} />
              </BugLogo>
              <Abbreviation>{teams[team].abbreviation}</Abbreviation>
              <Score data-testid={`bug-score-${team}`}>{view.score[team]}</Score>
            </TeamRow>
          ))}
        </Teams>
        {view.final ? (
          <FinalCell aria-hidden="true">
            <Count data-testid="bug-final">
              {view.inning === 9 ? "FINAL" : `FINAL/${view.inning}`}
            </Count>
          </FinalCell>
        ) : (
          <>
            <Cell aria-hidden="true">
              <Inning data-testid="bug-inning">
                <HalfArrow $down={view.half === 1} />
                {view.inning}
              </Inning>
            </Cell>
            <BasesButton
              ref={bases}
              type="button"
              onClick={() => setShowRunners((shown) => !shown)}
              disabled={!hasRunners}
              aria-expanded={hasRunners && showRunners}
              aria-label={hasRunners ? "Show runner names" : "Bases empty"}
            >
              <BaseDiamond bases={view.bases} />
            </BasesButton>
            <Cell aria-hidden="true">
              <Count data-testid="bug-count">
                {view.balls}-{view.strikes}
              </Count>
              <Outs data-testid="bug-outs" data-outs={view.outs}>
                {[0, 1, 2].map((i) => (
                  <OutLamp key={i} $on={i < view.outs} />
                ))}
              </Outs>
            </Cell>
          </>
        )}
      </Situation>
      {!view.final && (
        <Matchup aria-hidden="true">
          <Player title={view.batter}>
            <Role>AB</Role>
            <Name data-testid="bug-batter">{shortName(view.batter)}</Name>
          </Player>
          <Player title={view.pitcher}>
            <Role>P</Role>
            <Name>{shortName(view.pitcher)}</Name>
            <PitchCount data-testid="bug-pitch-count">{view.pitchCount}</PitchCount>
          </Player>
        </Matchup>
      )}
      {pitch && !view.final && (
        <PitchLine data-testid="bug-pitch">
          <SrOnly>Last pitch: </SrOnly>
          {pitch}
        </PitchLine>
      )}
      {!view.final && hasRunners && (
        <Runners
          ref={list}
          $open={showRunners}
          $field={field}
          $covered={covered}
          data-testid="bug-runners"
        >
          {runners.map(({ base, name }) => (
            <Runner key={base} title={name}>
              <Role>{base}</Role>
              <Name>{shortName(name)}</Name>
            </Runner>
          ))}
        </Runners>
      )}
    </Bug>
  );
};

export default Scorebug;
