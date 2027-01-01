import * as React from "react";

import { useSavedLooks } from "@blipit/broadcast/components/BroadcastGate/useSavedLooks";
import { allowPicture, comeBack, comebackShown } from "@blipit/broadcast/hooks/pageDeaths";
import type { SavedLooks } from "@blipit/broadcast/renderer/scene/teamLooks";
import { broadcastSupport } from "@blipit/broadcast/support";
import {
  customTeamToDisplayName,
  validateCustomTeamForGame,
} from "@feat/customTeams/adapters/customTeamAdapter";
import { PlayBallButton, Select } from "@feat/exhibition/styles";
import { GamePlaceProvider } from "@feat/gameplay/context/gamePlace";
import { loadGamePhysics } from "@feat/gameplay/engineAdapter/physics";
import { type PracticeGame, practiceGame } from "@feat/gameplay/engineAdapter/practice";
import CouldNotRead from "@shared/components/CouldNotRead";
import Icon from "@shared/components/Icon";
import PageContainer from "@shared/components/PageLayout/PageContainer";
import type { ChosenBy } from "@shared/components/PlayerStage";
import PlayerSide from "@shared/components/PlayerStage/PlayerSide";
import { usePlayerReport } from "@shared/components/PlayerStage/usePlayerReport";
import { useCustomTeams } from "@shared/hooks/useCustomTeams";
import { useMediaQuery } from "@shared/hooks/useMediaQuery";
import { mq } from "@shared/utils/mediaQueries";
import { generateFreshSeed } from "@shared/utils/rng";
import { useNavigate } from "react-router";

import type { TeamPlayer } from "@storage/types";

import BatterStage from "../../components/BatterStage";
import { batterGroups, pitchingFacts } from "../../components/BatterStage/batterGroups";
import TeamPicker from "../../components/TeamPicker";
import { pitchingStatus } from "../../pitchingStatus";
import { factsOf } from "../../utils/batterFacts";
import { looksOfBoth, stateFor } from "../../utils/matchup";
import { battersOf, canPractice } from "../../utils/picks";
import {
  Back,
  Choices,
  Head,
  InReach,
  Ratings,
  Settings,
  Setup,
} from "../BattingPracticePage/styles";
import Bullpen from "./Bullpen";
import { Role } from "./styles";

const PLACE = { leadsTo: "home", attendance: { seed: 27, share: 0.03 } } as const;

interface Round {
  saved: SavedLooks;
  game: PracticeGame;
  pitcher: TeamPlayer;
  hitter?: TeamPlayer;
}

export default function PitchingPracticePage() {
  const navigate = useNavigate();
  const notice = React.useId();
  const { teams: saved, loading, failed } = useCustomTeams();
  const teams = React.useMemo(
    () => saved.filter((t) => canPractice(t) && validateCustomTeamForGame(t) === null),
    [saved],
  );
  const [teamId, setTeam] = React.useState("");
  const [player, setPlayer] = React.useState("");
  const [opponent, setOpponent] = React.useState("");
  const [batter, setBatter] = React.useState("");
  const [problem] = React.useState(broadcastSupport);
  const [comeback, setComeback] = React.useState(comeBack);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [round, setRound] = React.useState<Round | null>(null);
  const button = React.useRef<HTMLButtonElement>(null);
  const team = teams.find((t) => t.id === teamId) ?? teams[0];
  const pitchers = team?.roster.pitchers ?? [];
  const pitcher = pitchers.find((p) => p.id === player) ?? pitchers[0];
  const other = teams.find((t) => t.id === opponent);
  const hitters = other ? battersOf(other) : [];
  const hitter = hitters.find((p) => p.id === batter) ?? hitters[0];
  const savedLooks = useSavedLooks([other?.id ?? team?.id ?? "", team?.id ?? ""]);
  const looks = React.useMemo(
    () => savedLooks && team && { ...savedLooks, ...looksOfBoth(savedLooks, other ?? team) },
    [savedLooks, team, other],
  );
  const desktop = useMediaQuery(mq.desktop);
  const [editHitter, setEditHitter] = React.useState(false);
  const batting = Boolean(editHitter && other && hitter);
  const selected = batting ? hitter : pitcher;
  const roster = batting ? other : team;
  const report = usePlayerReport("practice");
  const choose = (id: string, by: ChosenBy) => {
    report(by);
    (batting ? setBatter : setPlayer)(id);
  };
  const repertoire = React.useMemo(() => {
    if (!team || !pitcher) return [];
    try {
      return practiceGame(
        stateFor({
          team,
          battingTeam: team,
          pitcherId: pitcher.id,
          batterId: team.roster.lineup[0]!.id,
        }),
        0,
      ).kinds;
    } catch {
      return [];
    }
  }, [team, pitcher]);
  async function start() {
    if (!team || !pitcher || !looks || problem || busy) return;
    setBusy(true);
    setError(false);
    try {
      const physics = await loadGamePhysics();
      const state = stateFor({
        team,
        battingTeam: other ?? team,
        batterId: hitter?.id ?? team.roster.lineup[0]!.id,
        pitcherId: pitcher.id,
      });
      const game = practiceGame(state, generateFreshSeed(), physics);
      if (!game.kinds.length) throw Error("No pitches");
      if (comeback) comebackShown();
      allowPicture();
      setComeback(null);
      setRound({ game, pitcher, hitter, saved: looks });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  if (round)
    return (
      <GamePlaceProvider value={PLACE}>
        <Bullpen
          {...round}
          leave={() => {
            setRound(null);
            requestAnimationFrame(() => button.current?.focus());
          }}
        />
      </GamePlaceProvider>
    );
  return (
    <PageContainer data-testid="pitching-practice-page">
      <main>
        <Head>
          <Back type="button" aria-label="Back to Practice" onClick={() => navigate("/practice")}>
            <Icon name="back" size={22} />
          </Back>
          <div>
            <h1>Pitching practice</h1>
            <strong id={notice}>{pitchingStatus}</strong>
          </div>
        </Head>
        {failed && !team && <CouldNotRead what="Your teams" />}
        {!failed && !loading && !team && (
          <p>
            Practice needs a team with nine batters and a pitcher.{" "}
            <button type="button" onClick={() => navigate("/teams")}>
              Manage teams
            </button>
          </p>
        )}
        {team && pitcher && selected && roster && (
          <Setup>
            <BatterStage
              team={roster}
              batters={batting ? hitters : pitchers}
              batter={selected}
              pitching={!batting}
              onChoose={choose}
            />
            {desktop && (
              <PlayerSide
                groups={batterGroups(roster, !batting)}
                chosen={selected.id}
                onChoose={(id) => choose(id, "list")}
              />
            )}
            <Settings>
              <Ratings>
                {(batting ? factsOf(selected) : pitchingFacts(selected)).ratings.map(
                  ([key, value]) => (
                    <li key={key}>
                      {key} <strong>{value}</strong>
                    </li>
                  ),
                )}
              </Ratings>
              {repertoire.length > 0 && (
                <p>
                  <strong>{pitcher.name}</strong> · {repertoire.join(" · ")}
                </p>
              )}
              <Choices>
                <TeamPicker
                  teams={teams}
                  team={team}
                  onTeam={(id) => {
                    setTeam(id);
                    setEditHitter(false);
                  }}
                />
                <label>
                  Hitter’s team
                  <Select
                    value={other?.id ?? ""}
                    onChange={(e) => {
                      setOpponent(e.target.value);
                      setEditHitter(Boolean(e.target.value));
                    }}
                  >
                    <option value="">No hitter</option>
                    {teams.map((t) => (
                      <option key={t.id} value={t.id}>
                        {customTeamToDisplayName(t)}
                      </option>
                    ))}
                  </Select>
                </label>
              </Choices>
              {hitter && (
                <Choices>
                  <Role type="button" aria-pressed={!batting} onClick={() => setEditHitter(false)}>
                    Pitcher · {pitcher.name}
                  </Role>
                  <Role type="button" aria-pressed={batting} onClick={() => setEditHitter(true)}>
                    Hitter · {hitter.name}
                  </Role>
                </Choices>
              )}
              <p>
                Aim for the ring. Your drawing sets the pitch, but even perfect aim can miss. Better
                control means less spread. The hitter watches. No game or stats are affected.
              </p>
              {problem && <p role="alert">Pitching practice needs 3D. {problem}</p>}
              {comeback && (
                <p role="status">
                  {comeback === "lighter"
                    ? "We’ll use lighter graphics this time."
                    : "3D stopped last time. You can try again."}
                </p>
              )}
              <InReach>
                <PlayBallButton
                  disabled={busy || !looks || !!problem}
                  type="button"
                  aria-describedby={notice}
                  ref={button}
                  onClick={start}
                >
                  {busy ? "Opening…" : "Enter bullpen"}
                </PlayBallButton>
              </InReach>
              {error && <p role="alert">Couldn’t open the bullpen. Try again.</p>}
            </Settings>
          </Setup>
        )}
      </main>
    </PageContainer>
  );
}
