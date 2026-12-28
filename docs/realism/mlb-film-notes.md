# MLB film source and motion notes

Checked 2026-12-27. [32 regular-season candidates](mlb-youtube-candidates.csv) include five visually sampled games, 27 listings only and zero fully reviewed games. The [prospective broadcast slots](mlb-broadcast-sample.csv) have **no game ID overlap** with these candidates. Do not silently replace randomly inaccessible games with spectacular finishes. The table links verified MLB channel listings, not permission to copy or upload recordings.

## Playlist coverage

Inspected the [verified MLB channel](https://www.youtube.com/@MLB/playlists) and matched visible video IDs to [Full Games](https://www.youtube.com/playlist?list=PLL-lmlkrmJalUXp2fcWbcyZEWfxYvzTpD). The latter displayed 318 but exposed 313 distinct indexed video IDs, including MLB Vault classics. The reason for the five-entry gap was not established.

| Season collection                                                                | Visible / listed | Also in mixed list | Regular-season candidates | Exclusions                                   |
| -------------------------------------------------------------------------------- | ---------------: | -----------------: | ------------------------: | -------------------------------------------- |
| [2026](https://www.youtube.com/playlist?list=PLBQzv4jaDkG8)                      |          26 / 28 |                 26 |                        13 | 12 postseason, one All-Star, two unavailable |
| [2025](https://www.youtube.com/playlist?list=PLL-lmlkrmJam3TSqyl_1HZ1k1QFNyLAK3) |          30 / 30 |                 27 |                        13 | 15 postseason, one All-Star, one Derby       |
| [2024](https://www.youtube.com/playlist?list=PLL-lmlkrmJam1gL_8GKJAl5w3uK9L8O0P) |          10 / 10 |                 10 |                         5 | Five postseason                              |

The three additional 2025 IDs include one World Series game and two regular games. Total union across all four lists is 316 visible video IDs. A video ID is not a unique game. No distinct 2023 Full Games list was verified in the loaded catalog through 2019. Do not count 2023 World Series or WBC entries. The mixed list adds the 2021 Field of Dreams game as a pre-timer comparison. [Full Innings](https://www.youtube.com/playlist?list=PLL-lmlkrmJamHGGrQbTMfjlPw06PsBEzT) is a separate possible context source, never full coverage. Exclude pre-2020 games.

Candidate dates are **played dates** inferred from matchup and event, checked against [schedule IDs](https://huggingface.co/datasets/gurleen/baseball/tree/8919f846cde9ea116ff2a26cf6dec7c74c948e35) and [Retrosheet results](https://www.retrosheet.org/gamelogs/index.html) for 2024–26. The last five 2026 fixtures chronologically use the schedule for identity only. The September 30, 2024 doubleheader uses game one. See [earlier ID checks](mlb-timing-evidence.md) for 2021 and the two 2024 MLB.com duplicates. The information used here was obtained free of charge from and is copyrighted by Retrosheet, www.retrosheet.org. Recheck title-derived matches against scorebugs when footage is available. Blank mixed positions mean absent from the visible mixed list. 824641 overlaps locked pitch data and must stay out of development. 824644 and 824646 are comparison only.

## Playback pilot for game 777780

Cleveland at Detroit, May 25, 2025. The [MLB upload](https://www.youtube.com/watch?v=Kh6lkGMu1aw) runs 1:45:26. This was a spot check of one plate appearance. No whole game has been reviewed.

The first attempt in the signed-out built-in browser confirmed the introduction at 0:02 and navigation from 10:32 to 10:40. Image capture failed there. A second attempt through Windows desktop controls in a dedicated Chrome window produced readable broadcast pictures and player timestamps. The player showed Normal speed. The Chrome extension was unavailable. Only desktop access was needed for this check. The window was closed afterward.

| Player clock                                                | What was visible                                                                                                                                                                            |
| ----------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [10:53](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=653s) | Bottom of the first, 0–0, one out, runner on first, 0–2 count. Tight shot of the hitter looking down with a gloved hand near his chest.                                                     |
| [11:04](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=664s) | Pitcher close-up. Head turned to the side, glove held low.                                                                                                                                  |
| [11:09](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=669s) | Center-field view. Pitcher upright with hands together near his waist. Hitter keeps his hands high beside his helmet, barrel angled above the shoulder. The score graphic shows 10 seconds. |

The views changed across seeks. The samples do not locate the cuts or establish time spent in each pose, arm speed, foot contact, release or swing mechanics. The player clock has whole-second precision here. The sequence suggests checking whether the fictional batter resets his hands between pitches and whether the pitcher looks toward the runner before coming set. It does not establish the target of his gaze.

Desktop inspection is useful for selected poses but requires foreground access. At this upload's duration, 120 complete reviews would take about 211 hours at 1× before annotation. Do not extrapolate completion from sparse samples. No media was saved in the repository. See the [access and review protocol](mlb-sampling-plan.md).

## Two first-inning comparisons

The first batch sampled two broadcasts with zero complete reviews. Both games are outside the prospective sample. These are four pitches from two plate appearances. The observations come from ordinary Chrome playback, seeks and paused frame steps. Times below are points or short windows on the upload clock. Neither continuous inning coverage nor a measured frame rate is available. Captions do not establish speaker changes, cadence or banter. No audio was assessed in this pass.

### Cleveland at Detroit · 777780 · May 25, 2025

Bottom of the first, one out and a runner on first. The center-field camera shows the same left-handed pitcher and right-handed hitter at three successive two-strike counts. P denotes the displayed pitch total before each delivery. Speeds are broadcast readings.

| Player clock                                                      | Count    | What changes                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ----------------------------------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [11:10–11:13](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=670s) | 0–2, P11 | The timer goes from 9 to 8 as the right knee rises with the hands together. The hands separate low as the knee drops. The hitter changes barrel angle beside his helmet, flexes his knees and keeps the bat back with the ball in flight. The pitcher folds forward, trailing leg high. The pitch marker is high at 90 mph. The catcher has the ball in his throwing hand by 11:13.                                                                         |
| [11:27](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=687s)       | 1–2, P12 | In successive views within this second the pitcher again leans forward over the lead leg with his back leg extended, then recovers upright. The hitter stays bent with the bat back. The catcher extends one leg sideways and reaches low to screen left. The marker reads 76 mph. [11:32](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=692s) shows 2–2 in close-up.                                                                                       |
| [11:42–11:43](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=702s) | 2–2, P13 | Again the hitter starts with bent knees and hands high. This time the hands move in front of the chest before the barrel comes back up close to the body. The catcher receives near the upper right of the displayed box at 91 mph. The pitcher's trailing leg comes through in recovery. The [11:48](https://www.youtube.com/watch?v=Kh6lkGMu1aw&t=708s) close-up shows two outs. The frames alone do not resolve the umpire's ruling on the bat movement. |

The three similar clock readings and roughly 15-second spacing on this upload cannot establish real pitch intervals across cuts. The first two pitches show similar forward finishes despite different displayed speeds. Do not scale every joint's speed by the radar reading. Test that the hitter loads even on a take, the catcher can move the lower body to reach a low target, and the pitcher regains balance before fielding. The sample cannot separate individual habits from the situation.

### New York at Los Angeles · 777698 · May 31, 2025

The [MLB broadcast](https://www.youtube.com/watch?v=bXO0-MgIJMM&t=305s) runs 2:24:35. Top of the first, no outs, runner on first, 2–1 count. A close-up at 5:05 shows the hitter looking down. At [5:15–5:16](https://www.youtube.com/watch?v=bXO0-MgIJMM&t=315s) the right-handed pitcher holds both hands together near his belt. The right-handed hitter holds his hands away from the helmet with the barrel nearly vertical.

At [5:17–5:18](https://www.youtube.com/watch?v=bXO0-MgIJMM&t=317s) the hitter lifts his front knee and draws his hands back as the throwing arm comes up. His lead shoe is still visibly above the dirt with the ball in flight. At the swing the front foot is down, rear heel up, and the pitcher's trailing leg swings across behind him. A close-up by 5:22 shows 2–2. Exact contact time and the first frame of foot plant are unresolved.

Test a fictional high-lift hitter beside one with a quieter load. Let stride timing vary relative to release. Check that the front foot can land after release and stay anchored as the hips turn, with the hands still driving the bat to the simulated ball. Different cameras, counts and opponents confound the comparison. Repeat with matched pitches before assigning a stable style or a two-strike adjustment.

## Five defensive plays from three 2026 broadcasts

These are visual spot checks at normal playback speed in Chrome, with seeks and repeated views of parts of the live action. Each range brackets sampled pictures on the upload clock, rounded to whole seconds. The three uploads total 6:07:03 in listed duration. None was watched end to end. The video tool could not inspect these player links directly and intermittent loss of desktop access prevented continuous observation. Captions helped locate plays. No audio, speaker changes or booth timing were assessed. No frame rate was measured. A cut leaves the intervening action unknown.

The linked MLB logs identify the results independently of the pictures. PA and event below mean the zero-based MLB `atBatIndex` and `playEvents[].index`. All five plays are outside the prospective discovery and holdout slots.

### Los Angeles at Atlanta · [824879](https://statsapi.mlb.com/api/v1/game/824879/playByPlay) · August 27 · 1:45:48

**Top 7, PA 44, single to right.** Atlanta leads 1–0 with one out and nobody on. At [1:07:55](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4075s) the pitcher's glove rises overhead. At [1:08:01–02](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4081s) the right-handed hitter bends his knees, raises his front heel and puts it down through rotation. The catcher stays low on one knee. The graphic reads 88 mph changeup.

At [1:08:05–06](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4085s) the right fielder runs in with the ball bouncing ahead of him to screen left. The ball is then visible by his waist in his bare left hand, glove on the right, legs still in stride. The shot changes within that displayed second to the batter-runner leaning into the turn near first. Glove contact, transfer duration and throw release are unresolved. Exclude the replay at 1:08:16. Check that a left-handed defender can carry the ball in the correct hand while running before deciding whether to plant and throw.

**Bottom 7, PA 50, line-drive double play.** One out, runners at first and second, 2–1 count. At [1:21:03–04](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4863s) the timer shows 3. The left-handed pitcher brings a knee high, separates his hands low and extends his glove arm. The left-handed hitter lifts his heel and then his front foot slightly as the throwing arm comes forward. The catcher's glove drops. The graphic reads 94 mph four-seam.

At [1:21:05](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4865s) the pitcher is already turning toward second with his feet spreading and hands together near his chest. The hitter moves out of the box still holding the bat. The catcher rises on one knee. After the camera change at 1:21:06 the ball is approaching the shortstop, knees bent, left foot over the bag and free leg wide. By 1:21:07 the shortstop is crossing off the base while the runner is upright and still well short. The [1:21:12](https://www.youtube.com/watch?v=g_dGgY3NPxc&t=4872s) graphic ends the seventh.

MLB records the pitcher catching the liner and doubling the runner off second via the shortstop. Keep this separate from pickoffs and ground-ball forces. The pictures establish a turn and a return throw, but cannot time the catch, release, precise shoe contact or any completed retouch. Check possession and base contact separately and preserve the runner's obligation to return after a catch.

### Cincinnati at Chicago · [824637](https://statsapi.mlb.com/api/v1/game/824637/playByPlay) · August 29 · 2:13:13

**Top 5, PA 43, infield single.** At [1:14:05](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=4445s) Chicago leads 7–4, bases empty and no outs. At [1:14:18](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=4458s) the hitter swings with the ball near the plate. At [1:14:20–24](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=4460s) the second baseman slides and reaches on the dirt near the grass as another infielder closes behind him. His torso rises and he throws from his knees. With the ball in flight the first baseman has moved away from first, leaving visible space to the bag. The runner continues upright into foul ground and the umpire signals safe. At [1:14:32](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=4472s) first is occupied with no outs. The scorer credited a single. Exact reception and footfall order are unresolved. Test a throw before standing and allow a receiver to leave the bag to reach it.

**Bottom 8, PA 77, fly out to center.** Chicago leads 14–5 with a runner on first and nobody out. At [2:03:04–06](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=7384s) the center fielder is settled, then widens his stance and raises his glove overhead as the ball arrives. A close view shows an upright runner with arms bent but no bag. At 2:03:08 the camera is on the retired hitter and the graphic shows one out with first occupied. Exclude this from counts of standing returns.

### New York at Philadelphia · [823447](https://statsapi.mlb.com/api/v1/game/823447/playByPlay) · June 20 · 2:08:02

**Top 5, PA 44, line out to center.** The score is 11–1 with one out and a runner on first. At [1:19:42](https://www.youtube.com/watch?v=-9chd3O7p3M&t=4782s) the pitcher has hands at belt height and head turned sideways. The right-handed hitter has high hands and a raised heel. The catcher presents the glove from one knee. At [1:19:48–49](https://www.youtube.com/watch?v=-9chd3O7p3M&t=4788s) the center fielder moves across right-center, one leg crossing in front of the other. The graphic reads 86 mph changeup. At [1:19:51–52](https://www.youtube.com/watch?v=-9chd3O7p3M&t=4791s) his shoulder turns and glove arm points infield. The picture cuts to an upright runner near first. The defender and player controls obscure the feet. Two outs, first still occupied. The graphic at 1:20:00 changes to the Cy Young race. No audible transition was verified.

Compare this moving cross-step with the settled catch in Chicago. Neither view at first establishes a head-first or standing retouch. Do not derive running speed from the pan or a hold duration from the set pose.

### First-base pickoffs

The [Chicago](https://statsapi.mlb.com/api/v1/game/824637/playByPlay), [Atlanta](https://statsapi.mlb.com/api/v1/game/824879/playByPlay) and [Philadelphia](https://statsapi.mlb.com/api/v1/game/823447/playByPlay) logs identify six attempts. The three UTC times in each row mark the MLB event starts for the preceding pitch, pickoff and next pitch, respectively. They are navigation cues within a game. They do not measure the set, release, flight, tag or timer reset. Upload clocks below are a different time base.

| Game   | Half     |  PA | Pitcher    | Batter        | Event | After pitch | Count | MLB starts (UTC)               |
| ------ | -------- | --: | ---------- | ------------- | ----: | ----------: | ----- | ------------------------------ |
| 824879 | Bottom 6 |  42 | Yamamoto R | Matt Olson    |     5 |           4 | 2–2   | 00:42:53 / 00:43:26 / 00:43:48 |
| 824879 | Top 9    |  60 | Sale L     | Miguel Rojas  |     3 |           3 | 1–2   | 01:26:45 / 01:27:19 / 01:27:40 |
| 824637 | Bottom 3 |  29 | Abbott L   | Tyrone Taylor |     3 |           3 | 1–2   | 19:11:55 / 19:12:15 / 19:12:32 |
| 824637 | Top 4    |  35 | Gausman R  | Matt McLain   |     3 |           3 | 0–2   | 19:25:57 / 19:26:19 / 19:26:41 |
| 824637 | Bottom 4 |  38 | Garcia R   | Seiya Suzuki  |     4 |           2 | 0–2   | 19:34:41 / 19:34:58 / 19:35:17 |
| 823447 | Bottom 2 |  14 | Peralta R  | J.T. Realmuto |     3 |           3 | 1–2   | 23:52:40 / 23:53:01 / 23:53:22 |

**Chicago PA 29 · standing return.** At [44:32](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=2672s) Chicago leads 6–4 with two outs. The timer reads 3. The left-hander has his right knee raised, hands together near his chest and head turned toward first. At 44:33 the side angle shows the ball in flight, the first baseman set wide several steps in front of the bag and the returning runner partly hidden behind him. The runner takes a long step past the fielder with the leading shoe extended and heel low. At [44:34](https://www.youtube.com/watch?v=xTgjSC5N5GQ&t=2674s) the shoe overlaps the near edge of the bag and the knee flexes under an upright torso. The fielder has drawn his glove back in. At 44:37 the pitch total is 51 with the same count and first occupied.

This supports a standing return with a long final stride and bent-knee stop. Keep the hand free and allow the receiver to move away from the bag. Do not force a dive on every throw. The initial lead, first step, exact tag and first instant of shoe contact are unresolved.

## Individual variation from the 2026 tracking snapshot

**Pitchers.** Restrict the 113 primary games in [the pilot](mlb-timing-evidence.md) to FF, at least 15 observed pitches across at least two games per pitcher. Group by throwing hand, then pitcher. Compare sample SD of pitcher means with the median of individual sample SDs. All values below are in feet. x0 and z0 are trajectory coordinates near y0 = 50 ft. Do not label these as measured hand release or arm angle. The [Statcast field guide](https://baseballsavant.mlb.com/csv-docs) distinguishes extension and release coordinates.

| Hand  | Pitchers / pitches | Horizontal between / within | Height between / within | Extension between / within |
| ----- | -----------------: | --------------------------: | ----------------------: | -------------------------: |
| Left  |         54 / 2,142 |               0.740 / 0.139 |           0.387 / 0.104 |              0.439 / 0.111 |
| Right |        130 / 5,176 |               0.661 / 0.143 |           0.391 / 0.107 |              0.377 / 0.119 |

The larger between-pitcher spread supports persistent geometry with smaller repeat variation. It does not identify how much comes from build or mechanics. At the reviewed revision, `packages/engine/src/physics/pitchFlight3d.ts:233–251` already combines identity, pitch kind, hand, height and pitch variation. Check that `packages/scene3d/src/motion/clips/pitching.ts:110–153` visibly preserves those differences in gathering, lift, plant and finish. Compare the ball to the throwing hand at release, never move release merely to exaggerate a pose.

**Hitters.** The July pilot lacks bat metrics. A separate March 25–July 8 subset in the same snapshot has just one row per game. Exclude broadcast-manifest and listed YouTube IDs. Filter regular games with bat_speed and swing_length present. Of 596 records from 316 batters, 39 left-side groups (145 observations) and 32 right-side groups (115) have at least three games per batter and batting side. Median group size is three. Median within-group SD of [swing length](https://www.mlb.com/glossary/statcast/swing-length) was 0.85 ft left and 0.80 ft right. SD of group means was 0.62 and 0.78 ft. Some bat speeds reach as low as 3.1 mph. Partial attempts and selection are unresolved. This convenience sample cannot establish a universal two-strike adjustment or individual stance. Do not use it for league rates or tuning.

**Next paired observation sheet.** For each side collect at least three visible repetitions per participant, multiple plate appearances and opponents, matching camera and live cadence. Separate build, inning, pitch count, runners, pitch kind/location, count, contact and power intent. Keep one player's repeated deviations separate from differences across players. Do not label late innings as measured fatigue. Record setup, windup versus stretch, leg apex, stride, plant, arm slot, release side and height, tempo and recovery. For hitters record width and open angle, hand and barrel start, kick versus toe tap, load, swing plane, contact and finish. Compare neutral versus two-strike counts within matched locations. Inspect `motion/clips/batting.ts:37–66,140–151` for loss of stance diversity when a recorded swing takes over. Validate planted soles, two-hand grip and bat/ball contact. Use original fictional styles and no player-named presets. The three Detroit pitches above are within one plate appearance. Repeated observations across plate appearances are pending.

## Booth observation sheet

| Source                                                                                                      | Clock                               | Evidence and limits                                                                                                                                                                        |
| ----------------------------------------------------------------------------------------------------------- | ----------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| [May 3, 2023 right-field throw](https://www.mlb.com/video/jake-cousins-in-play-out-s-to-ryan-mcmahon-x2555) | 0–6 s, about 6–10 s, after 13 s     | Coordinator listening report only. Gaps give way to faster linked phrases, a rising peak at home, room for the crowd and a calmer explanation. Play call only. No verified speaker change. |
| 777780                                                                                                      | 0:02, 10:40 and 10:53–11:09 samples | Built-in browser muted. Chrome visuals checked separately. No audio reviewed or booth turn identified.                                                                                     |
| [CC0 runner excerpt](mlb-timing-evidence.md)                                                                | 0–3.6 s                             | Silent. No audio evidence.                                                                                                                                                                 |

Pending lawful TV and radio samples, log separate rows for pregame, quiet count, break, pressure and endgame. Time last syllable, next onset, overlap, crowd-only interval, inflection, same voice versus reply, warmth, small reactions, dry humor, interruption on live action and return to the topic. A cut makes the gap unknown. For original Walt and Jim tests, interrupt an anecdote on the throw, let the crowd carry the result and resume only if the next pitch allows. Test whether the listener can distinguish the reply from the original speaker. These are proposed checks, not recorded banter findings. Never copy a script or imitate a real voice.
