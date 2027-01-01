import type { MotionName } from "@blipit/scene3d/motion/types";
import type { Cosmetic } from "@blipit/scene3d/timeline/cosmetic";
import { cosmeticFor } from "@blipit/scene3d/timeline/cosmetic";
import { flightSpanAt } from "@blipit/scene3d/timeline/flightSpan";
import type { Shot } from "@blipit/scene3d/timeline/types";
import type { ActorRole, CrowdReaction, OrganPiece, Pacing } from "@blipit/scene3d/timeline/types";
import type { State } from "@feat/gameplay/context/index";
import type { PitchEvent, PlayEvent, StealEvent } from "@feat/gameplay/context/playEvents";

import type { Assembly } from "./assemble";
import { everyoneWaits, isSlide } from "./baserunning";
import { showCall } from "./calls";
import { battingSide } from "./cast";
import type { Occasion, Raking } from "./coverage";
import { coverContact, coverTrot, coverWait, crowdLook, MIN_LOOK, TIRED } from "./coverage";
import { crowdWaits, looksDeep, tension } from "./crowdBefore";
import type { Bag } from "./fielding";
import { crewPlan } from "./groundsRoutes";
import { leadSlide } from "./leadSlide";
import type { Delivery } from "./pitchSequence";
import { isUntouched } from "./pregame";
import { TICKS } from "./recordedBall";
import type { ScriptDraft } from "./scriptDraft";
import { isTagUp, leadOnCatch } from "./tagUps";
import { weariness } from "./weariness";

/** How long the booth leaves to the stadium announcer, or to the music that opens a break. */
const BOOTH_WAITS: Partial<Record<Assembly["kind"], number>> = {
  first_pitch: 8,
  stretch: 6,
  new_half: 5,
};
const PA_CHANGE_SECONDS = 6;
/** Back on the pitching shot this long before the pitch, when there is time to be. */
const BACK_BEFORE = { usual: 3, hurried: 2.3 };

/** The one of the grounds crew whose mat the picture stays with: the camera by first base has a clear view. */
const RAKER: ActorRole = "crew_2";
/** Seconds until he has come from the dugout to the dirt. */
const TO_THE_DIRT = 3.5;
const raking = ({ fieldwork }: Assembly): Raking | null => {
  if (!fieldwork) return null;
  const track = crewPlan(fieldwork.kind).tracks.find(({ role }) => role === RAKER)!;
  return { role: RAKER, from: fieldwork.since + track.visible[0] + TO_THE_DIRT };
};

/** Cameras, booth, crowd and organ for the time before the pitch. */
export const directBuildUp = (
  draft: ScriptDraft,
  event: PitchEvent | StealEvent,
  { assembly, delivery, vary }: { assembly: Assembly; delivery: Delivery; vary: Cosmetic },
): void => {
  const { kind, ready } = assembly;
  const { before } = event;
  draft.shots.length = 0;
  const { release } = delivery;
  const live = Math.max(0.4, release - (release > 8 ? BACK_BEFORE.usual : BACK_BEFORE.hurried));

  const occasion: Occasion =
    kind === "stretch" || kind === "new_batter"
      ? kind
      : kind === "same_batter"
        ? "between_pitches"
        : "break";
  // The crew's own choices, so that cutting differently never changes what the players do.
  const cuts = cosmeticFor(`cuts:${vary.next()}`);
  const { edited, after } = assembly;
  const looks = coverWait(before, {
    occasion,
    seconds: live,
    vary: cuts,
    away: edited,
    crew: raking(assembly),
  });
  // From one picture to the same one, a jump would show.
  if (edited && looks[0].kind === after) looks[0] = crowdLook(cuts);
  // Between pitches give each subject time to register, then vary only the spare time.
  const hold = occasion === "between_pitches" ? Math.min(live / looks.length, MIN_LOOK) : 0;
  const spare = live - hold * looks.length;
  const shares = looks.map(() => cuts.range(0.75, 1.25));
  const whole = shares.reduce((sum, share) => sum + share, 0);
  // Stay wide for an actual throw around the horn. A batter close-up hides the exchange.
  const horn =
    kind === "new_batter" &&
    draft.ball.filter((part) => part.kind === "flight" && part.t0 < assembly.armed).length >= 3;
  if (horn) draft.shot({ t: 0, kind: "wide", subject: null });
  let t = 0;
  looks.forEach((look, i) => {
    if (!horn || t > assembly.armed + 0.2) draft.shot({ t, ...look });
    t += hold + (spare * shares[i]) / whole;
  });
  if (!horn && draft.brushed && cuts.chance(BRUSHING_SEEN)) showBrushing(draft, live);
  // There is seldom time for the longer signs that a runner on second needs, so take them.
  if (!horn && cuts.chance(before.baseLayout[1] ? 1 : 0.3))
    showSigns(draft, { live, tired: weariness(before) >= TIRED });
  playIn(draft, before, { kind, live, vary });
  // A hitter's first pitch with somebody on second starts wide enough to remind us of the runner.
  const opens = kind === "new_batter" && Boolean(before.baseLayout[1]);
  // The same picture before a steal as before any pitch, or it would give the runner away.
  draft.shot({ t: live, kind: "center_field", subject: null, opens });

  const tells = assembly.announced && occasion === "break";
  const wait = live > 16 ? (BOOTH_WAITS[kind] ?? 0) : 0;
  draft.cue({
    // The news of a change is told before the talk about the half inning.
    t: wait || (tells ? Math.min(1.6, ready / 2) : Math.min(0.4, ready / 4)),
    kind: "booth",
    // Straight from the introductions to the first hitter.
    beat: kind === "same_batter" && isUntouched(before) ? "matchup" : boothOpening(kind),
  });
  draft.cue({ t: delivery.release - 1.2, kind: "booth", beat: "windup" });
  crowdWaits(draft, before, ready);
};

/** How often the picture goes to the umpire brushing the plate, and seconds around the brushing. */
const BRUSHING_SEEN = 0.3;
const AROUND_BRUSHING = { before: 1.7, after: 1 };
/** … and at least so long for the pictures on either side. */
const BESIDE = 2;

/** Goes to the umpire while he brushes home plate, and then back to what was on. */
const showBrushing = (draft: ScriptDraft, live: number): void => {
  if (!draft.brushed) return;
  const from = Math.max(BESIDE, draft.brushed.from - AROUND_BRUSHING.before);
  const until = draft.brushed.until + AROUND_BRUSHING.after;
  if (from > draft.brushed.from || until > live - BESIDE) return;
  const { shots } = draft;
  const next = shots.findLast(({ t }) => t <= until)!;
  // Nothing is on for less than a moment on either side.
  const kept = shots.filter(({ t }) => t <= from - BESIDE || t >= until + BESIDE);
  shots.splice(0, shots.length, ...kept);
  const batter = draft.get("batter").track.playerId;
  // From the side the hitter doesn't come to, so that nobody stands in front of him.
  const kind =
    battingSide(draft.state, batter ?? "") === "R" ? "first_base_side" : "third_base_side";
  draft.shot({ t: from, kind, subject: null });
  draft.shot({ ...next, t: until });
};

/** Seconds of the signs' picture before the first finger, at the least. */
const BEFORE_SIGNS = 0.45;
/** Seconds a catcher takes to get down: before that his head is out of the picture. */
const GETS_DOWN = 0.55;

/** Goes to the catcher's signs for the end of the wait, if that costs no picture that matters. */
const showSigns = (draft: ScriptDraft, { live, tired }: { live: number; tired: boolean }): void => {
  const { segments } = draft.get("C").track;
  const signing = segments.findIndex(({ motion }) => motion === "catcher_signs");
  const signs = segments[signing];
  const crouch = segments[signing - 1];
  const [first] = signs?.params?.signs ?? [];
  if (!first || crouch?.motion !== "catcher_crouch") return;
  const from = Math.max(MIN_LOOK, live - MIN_LOOK, crouch.t0 + GETS_DOWN);
  if (from > signs.t0 + first.at - BEFORE_SIGNS) return;
  // Whatever would only be a glimpse before it gives way, but not a hitter's first picture, nor
  // that of a tired pitcher, which a manager has to see.
  const glimpse = ({ t }: Shot, i: number) => i > 0 && t > from - MIN_LOOK;
  const lost = draft.shots.filter(glimpse);
  if (lost.some(({ subject, opens }) => opens || (tired && subject === "P"))) return;
  const kept = draft.shots.filter((shot, i) => !glimpse(shot, i));
  draft.shots.splice(0, draft.shots.length, ...kept);
  draft.shot({ t: from, kind: "signs", subject: "C" });
};

/** What the organist and umpire do with the wait. */
const playIn = (
  draft: ScriptDraft,
  before: State,
  { kind, live, vary }: { kind: Assembly["kind"]; live: number; vary: Cosmetic },
): void => {
  const organ = (t: number, piece: OrganPiece, maxDuration: number) =>
    draft.cue({ t, kind: "organ", piece, maxDuration });
  const homeBats = before.atBat === 1;
  if (kind === "stretch") {
    organ(0.5, "stretch", Math.max(2, live - 2));
    draft.cue({ t: 0.8, kind: "crowd", reaction: "stretch", intensity: 1, favors: null });
  } else if (kind === "first_pitch") {
    organ(0.4, "pregame", Math.max(2, live - 3));
    draft.cue({ t: Math.max(0, live - 0.8), kind: "umpire", call: "play_ball" });
  } else if (kind === "new_half") {
    organ(0.4, "half_inning", Math.max(2, live - 4));
  } else if (kind === "new_batter" && homeBats && live > 5) {
    organ(0.6, "at_bat", live - 2.5);
  } else if (kind === "same_batter" && live > 5 && vary.chance(0.34)) {
    const tense = tension(before) > 0;
    const pieces: OrganPiece[] = tense ? ["tension", "clap"] : ["clap", "clap", "at_bat"];
    organ(0.8, homeBats && tense ? vary.pick(["charge", "clap"]) : vary.pick(pieces), live - 2);
  }
};

const boothOpening = (kind: Assembly["kind"]) => {
  if (kind === "new_half") return "half_break" as const;
  if (kind === "stretch") return "stretch" as const;
  if (kind === "opening" || kind === "first_pitch") return "welcome" as const;
  return kind === "new_batter" ? ("matchup" as const) : ("between_pitches" as const);
};

/**
 * Seconds after contact to look at the outfielder, and the least that look must last while the
 * ball is still up.
 */
const CHASE = { after: 2.4, atLeast: 1.3 };

/** When a batted ball first comes down, clears the wall or is caught, and when somebody has it. */
const flightOf = ({ ball, revealAt }: ScriptDraft, contactAt: number) => {
  const hit = flightSpanAt(ball, contactAt);
  const held = ball.find(({ kind, t0 }) => kind === "held" && t0 > contactAt);
  const lands = hit?.t1 ?? contactAt;
  return { down: Math.min(lands, revealAt), lands, gathered: held?.t0 ?? null };
};

/**
 * When to go to whoever is after a ball hit past the infield, or null to stay with the ball. It
 * goes by what everybody can see, how long the ball stays up, and never by how the play ends: a
 * cut that only came on hits would give them away.
 */
const chaseAt = (contactAt: number, down: number, caught: boolean): number | null => {
  const t = contactAt + CHASE.after;
  if (down >= t + CHASE.atLeast) return t;
  return caught ? null : Math.max(t, down + 0.3);
};

/** Seconds the picture stays on a catch before it goes to the runner who leaves on it. */
const CATCH_SEEN = 0.3;

/** Seconds that the look at the outfielder lasts even if the ball is gone before. */
const SHORTEST = 1;

/** Seconds after contact to look at a runner who waits on the bag, and for how long. */
const LOOKS = { at: 1.8, lasts: 1.5 };

/** The runner farthest along who does this. */
const leadDoing = (draft: ScriptDraft, doing: MotionName): ActorRole | null =>
  (["runner_3", "runner_2", "runner_1"] as const).find((role) =>
    draft.actors.get(role)?.track.segments.some(({ motion }) => motion === doing),
  ) ?? null;
/** A tag-up that would be visible however the play turns out. */
const waitingOnBag = (draft: ScriptDraft, contactAt: number): ActorRole | null => {
  const who = leadDoing(draft, "runner_tag");
  const hit = flightSpanAt(draft.ball, contactAt);
  if (!who || !hit) return null;
  const fly = { hang: hit.t1 - contactAt, metres: Math.hypot(hit.to[0], hit.to[2]) };
  return everyoneWaits((Number(who.at(-1)) - 1) as Bag, fly) ? who : null;
};

/** Keep the runner on screen from the start of the slide through the touch.
 * Leave a close call or a sliding double to its own camera. */
const showLeadSlide = (draft: ScriptDraft, event: PitchEvent, contactAt: number, wide: number) => {
  if (draft.call || !event.recorded?.track?.slides?.length) return;
  const slide = leadSlide(event.batterId, event.recorded.steps, event.recorded.track.slides);
  if (slide?.contact === undefined) return;
  const actor = [...draft.actors.values()].find(
    ({ track }) => track.role.startsWith("runner_") && track.playerId === slide.runner,
  );
  if (!actor || draft.get("batter").track.segments.some((s) => isSlide(s.motion))) return;
  const touch = contactAt + slide.contact / TICKS;
  const down = actor.track.segments.find(
    (s) => isSlide(s.motion) && s.t0 <= touch && s.t1 >= touch,
  );
  if (!down) return;
  const start = Math.min(down.t0, wide);
  const back = Math.max(touch + CATCH_SEEN, start + SHORTEST);
  if (back >= draft.revealAt) return;
  // The return can beat the planned outfield cut. Once the ball is
  // coming in, keep the slide and its outcome together on the infield.
  for (let i = draft.shots.length - 1; i >= 0; i--) {
    const shot = draft.shots[i];
    if (shot.kind === "outfield_high" && shot.t >= start && shot.t < back) draft.shots.splice(i, 1);
  }
  draft.shot({ t: start, kind: "infield_high", subject: actor.track.role });
  return back;
};

/** How often a home run for the home side is also seen on the park's big screen. */
const ON_SCREEN = 0.4;

/** Follow the ball once it is hit. */
export const directContact = (
  draft: ScriptDraft,
  event: PitchEvent,
  { contactAt, vary, pacing }: { contactAt: number; vary: Cosmetic; pacing: Pacing },
): void => {
  draft.cue({ t: contactAt, kind: "booth", beat: "contact" });
  const deep = draft.hit?.fielder?.endsWith("F") === true || event.result === "homerun";
  const cover = coverContact(deep);
  // Late in a fly ball the story is whoever is running under it.
  const under = draft.hit?.fielder;
  const { down, lands, gathered } = flightOf(draft, contactAt);
  // With two outs the runner is off either way. Only cut to a measured run.
  // Classic and partial recordings keep the runners and flight together from high home.
  const running =
    deep && event.before.outs === 2 && event.before.baseLayout[0] && draft.actors.has("runner_1");
  const track = event.recorded?.track;
  const first = event.before.baseRunnerIds[0];
  const measured = running && first && track?.from === 0 && track.who.includes(first);
  // Reconstructed hits may keep bouncing for several seconds in open grass.
  // Frame the runner with the ball until there is a pickup to show.
  let chase = deep ? chaseAt(contactAt, down, gathered === down) : null;
  const longHop =
    !track && chase !== null && chase > down && gathered !== null && gathered - down > CHASE.after;
  const wide = longHop || (running && !measured && down >= contactAt + CHASE.after + CHASE.atLeast);
  draft.shot({
    t: contactAt + 0.32,
    kind: cover,
    subject: "ball",
    ...(wide && { includeRunners: true }),
  });
  // A long bounce can still be several metres outside the outfielder's close-up.
  // Hold the tracking shot a little longer, leaving the pickup on the next camera.
  if (chase !== null && gathered !== null && down < gathered && chase > down) {
    chase = longHop ? gathered - 0.6 : Math.max(chase, Math.min(chase + 0.75, gathered - 0.4));
  }
  if (under && chase !== null && draft.revealAt > chase + 1) {
    // Past the infield there is only grass around the ball: show who is going after it.
    // A look at the runner must leave time to see the catch or miss.
    const runner =
      lands > contactAt + LOOKS.at + LOOKS.lasts + CHASE.atLeast
        ? measured
          ? "runner_1"
          : waitingOnBag(draft, contactAt)
        : null;
    if (runner) draft.shot({ t: contactAt + LOOKS.at, kind: "runner", subject: runner });
    const back = runner ? contactAt + LOOKS.at + LOOKS.lasts : chase;
    draft.shot({ t: back, kind: "outfield_high", subject: under });
    // Over the wall it goes: where does it land?
    if (event.result === "homerun")
      draft.shot({ t: Math.max(draft.revealAt, back + SHORTEST), kind: cover, subject: "ball" });
  }
  // A runner who tags up goes the moment the ball is caught: that is where the play is now.
  const lead = leadOnCatch(event);
  const tagging: ActorRole | null =
    lead === null ? leadDoing(draft, "runner_tag_break") : `runner_${(lead + 1) as 1 | 2 | 3}`;
  if (tagging && gathered === down) {
    draft.shot({ t: gathered + CATCH_SEEN, kind: "runner", subject: tagging });
    // Everybody is on their feet for the race, however it ends.
    draft.cue({
      t: gathered + CATCH_SEEN,
      kind: "crowd",
      reaction: "anticipate",
      intensity: 0.8,
      favors: event.battingTeam,
    });
  }
  const exchange =
    deep &&
    under &&
    draft.ball.find(
      (part, index) =>
        part.kind === "held" &&
        part.by === under &&
        part.t0 >= contactAt &&
        draft.ball[index + 1]?.kind === "flight",
    );
  // Extra-base hits end on the runner reaching the bag. A triple
  // is about whether he keeps going, so it stays with him from second base on.
  if (event.result === "double" || event.result === "triple") {
    const race = draft.revealAt - (event.result === "triple" ? 5 : 2.2);
    // Not before the ball is picked up, if that leaves time for the race to the bag.
    const picked = Math.min(draft.revealAt - 1.6, (gathered ?? race) + 0.5);
    let close = Math.max(down + 0.3, race, picked);
    // When a relay overlaps the turn into second, keep both runners and the
    // throw together, then go tight once the cutoff man has the ball.
    if (event.result === "double" && exchange) {
      const wide = exchange.t1 + 0.06;
      const caught = draft.ball.find((part) => part.kind === "held" && part.t0 >= wide);
      const back = showLeadSlide(draft, event, contactAt, wide);
      if (back !== undefined) {
        close = Math.max(close, back);
      } else if (
        caught &&
        wide <= close &&
        caught.t0 > close &&
        caught.t0 - wide >= SHORTEST &&
        caught.t0 + CATCH_SEEN <= draft.revealAt - SHORTEST
      ) {
        draft.shot({ t: wide, kind: "infield_action", subject: "ball", includeRunners: true });
        close = caught.t0 + CATCH_SEEN;
      }
    }
    draft.shot({ t: close, kind: "runner", subject: "batter" });
  }
  // Keep the pickup and arm motion, then follow the throw back to the diamond.
  // Waiting for the scorebook reveal can miss both the relay and the touch at first.
  if ((event.result === "single" || event.result === "reached_on_error") && deep && under) {
    if (exchange) {
      draft.shot({
        t: exchange.t1 + 0.06,
        kind: "infield_action",
        subject: "ball",
        includeRunners: true,
      });
    } else if (event.result === "reached_on_error" && gathered !== null) {
      draft.shot({
        t: Math.max(down + 0.3, Math.min(draft.revealAt - 1.6, gathered + 0.5)),
        kind: "runner",
        subject: "batter",
      });
    } else {
      // The fielder can keep it. Give the pickup time to register, then show the run.
      draft.shot({
        t: Math.max((gathered ?? down) + 0.55, (chase ?? contactAt) + SHORTEST),
        kind: "runner",
        subject: "batter",
      });
    }
  }
  if (looksDeep(event))
    draft.cue({
      t: contactAt + 0.5,
      kind: "crowd",
      reaction: "gasp",
      intensity: 0.7,
      favors: event.battingTeam,
    });
  if (event.result === "homerun") {
    // Its own source of chance, so that cutting differently never changes what the players do.
    const { before, seq, battingTeam } = event;
    const taste = cosmeticFor(`trot:${before.gameInstanceId ?? ""}:${seq}`);
    // At the fastest speed the play is over before the picture could come back to the hitter.
    const onScreen = battingTeam === 1 && pacing !== "fast" && taste.chance(ON_SCREEN);
    for (const { after, look } of coverTrot(vary, onScreen))
      draft.shot({ t: draft.revealAt + after, ...look });
  }
  showCall(draft);
};

/** A great play is called to the end, and the last out of an inning still has to be counted. */
const GREAT_CALL_SECONDS = { out: 4.8, lastOut: 6.8 } as const;

/** That a runner moved up on the out is told before anybody else talks. */
const MOVED_UP_SECONDS = 2.4;

/** Did a ground ball that cost an out also move a runner along? */
const isMovedUp = (event: PlayEvent): boolean =>
  event.kind === "pitch" &&
  event.result === "ground_out" &&
  event.runs === 0 &&
  !event.endsHalf &&
  !event.endsGame &&
  event.moves.some(
    ({ from, to }) => typeof from === "number" && typeof to === "number" && to > from,
  );

/** Until when the picture stays, so that the booth can finish telling an out like that. */
export const talkUntil = (draft: ScriptDraft, event: PlayEvent, pacing: Pacing): number => {
  if (pacing !== "realistic" || !isMovedUp(event)) return 0;
  const lastWord = Math.max(...draft.cues.map(({ t, kind }) => (kind === "booth" ? t : 0)));
  return Math.max(draft.revealAt + 3 + MOVED_UP_SECONDS, lastWord + 1);
};

/** Crowd, organ and booth answer the outcome, never before it is public. */
export const directResult = (draft: ScriptDraft, event: PlayEvent, pacing: Pacing): void => {
  const t = draft.revealAt;
  draft.cue({ t, kind: "reveal" });
  const announced = event.kind === "pitching_change" && pacing === "realistic";
  draft.cue({ t: t + (announced ? PA_CHANGE_SECONDS : 0.05), kind: "booth", beat: "result" });
  if (event.kind !== "pitch" && event.kind !== "steal") return;
  const big = draft.significance;
  const homer = event.kind === "pitch" && event.result === "homerun";
  const offense = event.battingTeam;
  const defense = (1 - offense) as 0 | 1;
  const good = event.kind === "steal" ? event.success : event.outs === 0 && event.result !== null;
  // Nobody claps for a hitter in pain; what the crowd does about that comes with the blow.
  const plunked = event.kind === "pitch" && event.recorded?.call === "hitBatter" && !event.runs;
  const reaction: CrowdReaction | null =
    plunked || (event.kind === "pitch" && !event.result)
      ? null
      : big > 0.65
        ? "roar"
        : big > 0.2
          ? "cheer"
          : "applause";
  // The side that gives up an out for a run, or for the next base, is the one that cheers.
  const gained = event.kind === "pitch" && event.outs === 1 && (event.runs > 0 || isTagUp(event));
  const favors = good || gained ? offense : defense;
  if (reaction)
    draft.cue({ t: t + 0.1, kind: "crowd", reaction, intensity: Math.max(0.3, big), favors });
  else if (event.kind === "pitch" && event.outcome !== "foul")
    draft.cue({ t: t + 0.1, kind: "crowd", reaction: "murmur", intensity: 0.25, favors: null });
  // The organist plays for the home side only.
  if (event.kind === "pitch" && favors === 1 && pacing !== "fast") {
    if (event.result === "homerun")
      draft.cue({ t: t + 0.8, kind: "organ", piece: "homerun", maxDuration: 14 });
    else if (event.result === "strikeout" && event.outs > 0)
      draft.cue({ t: t + 1, kind: "organ", piece: "strikeout", maxDuration: 4 });
    else if (event.runs > 0) draft.cue({ t: t + 1, kind: "organ", piece: "run", maxDuration: 6 });
  }
  // A run needs the time for who scored and what the score is. After a home run there is plenty.
  const runs = event.runs > 0;
  const last = event.endsHalf || event.endsGame;
  const great = draft.hit?.great && pacing === "realistic";
  const greatCall = GREAT_CALL_SECONDS[last ? "lastOut" : "out"];
  const isSplit = draft.cues.some(
    (cue) => cue.kind === "booth" && (cue.beat === "caught" || cue.beat === "second_out"),
  );
  const movedUp = pacing === "realistic" && isMovedUp(event);
  // The rest of a double play, and then that the inning is over.
  const splitCall = last && event.outs === 2 ? GREAT_CALL_SECONDS.out : 3;
  const call = isSplit ? splitCall : great ? greatCall : 3;
  const outOnly = call + (movedUp ? MOVED_UP_SECONDS : 0);
  const talkAt = runs && pacing !== "fast" ? 7 : outOnly;
  if (big >= 0.25 && (!runs || homer))
    draft.cue({ t: t + talkAt, kind: "booth", beat: "aftermath" });
};

/** Seconds a face is on the air. */
const FACE_SECONDS = 2.2;

/** Seconds that a caught throw stays in the picture. */
const CAUGHT_SECONDS = 0.3;

/** Seconds on the fielder who made the play. */
const HERO_SECONDS = 2;

/** Whoever made the last out, once he has finished making it. */
const showHero = (draft: ScriptDraft, { result }: PitchEvent): number => {
  const hero = draft.hit?.fielder;
  if (!hero || result === "sacrifice_fly") return 0;
  const actor = draft.get(hero);
  // The umpire's signal is seen to its end first.
  const from = Math.max(draft.revealAt + 0.9, draft.call?.until ?? 0);
  const t = Math.max(from, Math.min(actor.idleFrom, draft.revealAt + 2));
  if (actor.track.visible[1] < t + HERO_SECONDS) return 0;
  draft.shot({ t, kind: "player_close", subject: hero });
  return t + HERO_SECONDS;
};

/**
 * A look at the hitter's face after a big hit, the pitcher's after a run scores on an out, or the
 * fielder who made a play. Returns when the picture may change again.
 */
export const showFeeling = (
  draft: ScriptDraft,
  event: PitchEvent | StealEvent,
  pacing: Pacing,
): number => {
  if (event.kind !== "pitch" || event.outcome !== "in_play" || event.endsGame) return 0;
  if (event.outs > 0 && event.runs === 0)
    return pacing === "realistic" && !event.endsHalf ? showHero(draft, event) : 0;
  const long = event.result === "double" || event.result === "triple";
  if (event.result === "homerun" || (!long && event.runs === 0)) return 0;
  const subject = event.outs > 0 ? "P" : "batter";
  const actor = draft.get(subject);
  // Not while they are still running, nor before the last throw is seen to be caught.
  const calm = Math.max(draft.revealAt + 1.2, Math.min(actor.idleFrom, draft.revealAt + 2.6));
  const lastFlight = draft.ball.findLast(({ kind }) => kind === "flight");
  const t = Math.max(calm, (lastFlight?.t1 ?? 0) + CAUGHT_SECONDS);
  if (actor.track.visible[1] < t + FACE_SECONDS) return 0;
  draft.shot({ t, kind: "face_close", subject });
  return t + FACE_SECONDS;
};
