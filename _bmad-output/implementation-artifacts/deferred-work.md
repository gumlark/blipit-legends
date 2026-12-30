# Deferred Work

Small leftovers from reviews and testing. Bigger items are stories in [epics.md](../planning-artifacts/epics.md). When you fix one, delete its line in the same pull request. "Not confirmed" means it was reported and nobody has checked it in the code yet.

## Accessibility

- **Contrast, tier 3.** The less important low-contrast text was never listed in `docs/style-guide.md` (story 9.1).
- On small screens and at high zoom, the fixed volume bar covers most of a focused button. `scroll-padding-bottom` with the bar's height would help.
- Starting a season disables its button, which loses the keyboard focus (`NextSeasonButton`, `NextChampionBanner`).
- Season setup: the groups of radio buttons and checkboxes have no names for screen readers.
- League pages have no `main` landmark, every page has the same title, and a champion banner's label leaves out its record and date.

- "Both" covers "Turn left" in the team editor's Look picture at 640x360 and 740x360.

## Saves

- Importing a bundle with an active season checks for teams that are taken outside the season lock (`saveStore.ts`). No screen uses this import yet; fix it before one does.

## 3D Broadcast

File names are relative to `packages/broadcast/src/`.

### Fix first

- **A 3D download that stalls never times out** (`offline/fetchCode.ts`, `renderer/characters/assets.ts`, `renderer/ballpark/crowd/library.ts`).
- Corner infielders move less on home runs than on other fly balls, which hints at the result. Not confirmed.

### Players

- Feet: ANIM-6 (no foot skating) is still open in `docs/broadcast/requirements.md`. Measure it over full games, now that batches 377 and 384 are in.
- The pitcher can take the toss 3.3 m from first base and never touch it for the out (seed 201, play 229).
- Runner and third baseman stand inside each other for 0.7 s after a tag (seed 204, play 164). Left and center fielder do for over 5 s after a double (seed 18, play 94).
- A pitch that hits a batter who swung is played as a live strike. It should be dead (about once in 150 games).
- A held foul tip is drawn as a clear miss, and a checked swing as a full one or none (story 18.21).
- Umpires, catchers and batters have few habits.
- The hitter's front foot snaps on the turn into the box in a few plays. Not confirmed.
- On a walk-off home run, infielders stay 0.5 to 0.6 m from the batter's way ([#392](https://github.com/maniator/blipit-legends/pull/392)). Check after story 12.16.
- A pitcher who breaks for first out of the delivery twists the feet for a few frames (`BROADCAST_SEED=3000`). Not confirmed.
- A left-handed hitter's wrist turns too fast as the bat drops. Not confirmed.
- A left-handed batter's own body is cut too deeply at three moments. `ownBody.test.ts` only tries 60 moments and misses them, found while testing [#449](https://github.com/maniator/blipit-legends/pull/449).
- Shirt numbers aren't shown on the 3D lineup card (after story 19.21).
- Heavy builds have hips and thighs that are too wide and swollen bent arms. Check after story 12.3. Not confirmed.
- Two opponents can share a face, and teams of more than 20 can have twins. Not confirmed.
- White flecks on the catcher's leg guards, a gray road uniform that is too light by day, and "Jr." and very long names on backs. Not confirmed.
- A team imported without an abbreviation shows "BL" on its jersey in the team editor, but its initials in 3D (`scene/teamLooks.ts`), so the automatic stripes can differ too (story 21.15).
- Long hair, after 13.38: a catcher's middle curls dip under the shirt and come out over the name; a strip of the collar shows through long hair on somebody who stands; hair bunches up under a batting helmet by the ear
- Swinging hair costs the same for people far away. If a phone struggles, leave the shirt out for them

### Park and picture

- No test keeps the light level of night games on Low quality (story 13.5).
- A sunset game gets dark in 3D (13.25), but the engine's sun glare stays as it was at the first pitch, so a fielder can lose a ball in the sun in the ninth. Fits 18.30, which changes the weather during a game.
- A sunset park takes three photographs of its light while loading, and again after a lost graphics context. In software that took almost twice as long on High. Not timed on a real graphics card or phone.
- On Low, players have no shadow around the fourth and fifth inning of a sunset game (13.28).
- Wish: a faint streak behind the ball in wide shots.
- A home run to straight center lands in front of the black batter's eye. Not confirmed.
- A pitching change opens on a nearly empty mound for about 8 seconds. Not filmed.

### Sound and announcers

- After some walk-offs Walt says twice that they win it. Scores of eleven or more are not spoken. Not confirmed.

### Graphics, controls and loading

- The "Now batting" card appears when you replace one of your batters while your team is in the field (`components/graphics/buildGraphics.ts`).
- A tab left open through an update can load a newer media file, because the file names carry no version.
- When the player files fail to load, simple figures appear and usage reports count it as a normal start.
- The opening leaves out the starters' ERA on phones, its dugout shot doesn't match the lineup shown, and skipping it also skips the first pitch. Not confirmed.
- At Brisk speed the next play can cut "Due up" short. Not confirmed.
- On a very small phone held sideways (568x320), "What are the risks?" opens its text just below the visible part of the question, so nothing seems to happen until you scroll. Scroll the text into view when it opens. From 640x360 up it shows without scrolling.
- At that same size the second answer for 3-0 and 0-2 is also out of view until you scroll.
- The seat picker needs scrolling on phones. Not confirmed.
- On a computer without a graphics card, the page freezes on return from a hidden tab with Picture-in-Picture open. Not confirmed.
- Two BlipIt windows side by side on an iPad share one crash mark (`pageDeaths.ts`)

## Regular game

Only crashes, lost data and wrong scores are still fixed in today's engine. Everything else goes on the list "Fixes that must carry over" in the [new engine PRD](../planning-artifacts/new-engine/prd.md), which is the only copy.

Idea, not decided: allow another manager decision in the same at-bat after a successful steal.

From the review of [#437](https://github.com/maniator/blipit-legends/pull/437): after a league game ends, `/game` opens no save in its place, on purpose. So an exhibition game that was left earlier isn't offered by "Resume Current Game" after a reload, only by "Load Saved Game". Now that league games have their own page, that rule could go.

In a Mixed season, a generated team can get the same nickname or abbreviation as one of the player's own teams, which look alike on a phone's schedule. Let the next version of the team generator (19.15) skip the words those teams use.

From the review of [#448](https://github.com/maniator/blipit-legends/pull/448):

- The choices of a substitute, a pinch hitter and a starting pitcher don't show shirt numbers yet.
- A second tab that still has an old roster can leave two teammates in the same number until the app loads again.

From the review of [#441](https://github.com/maniator/blipit-legends/pull/441), for the new engine: nobody leaps in vain for a ball out of reach, and the play-by-play doesn't tell about a leap that misses.

- Vitest sometimes hangs between files after every test has passed. `npx vitest run --maxWorkers=1 RecordingQuestion masking` repeats it. Each file alone exits. Use `timeout`.
- The two `broadcast` cases in `e2e/tests/reload-game.spec.ts` run in Radio, since the standard projects store the Classic view first and `openIn` keeps a stored view. 3D is not tested there.

## Usage reports

- Decided: the privacy note doesn't ask for consent to analytics cookies. Look at this again before advertising in Europe; see the risks in [#314](https://github.com/maniator/blipit-legends/pull/314).

## Highlights after a 3D game

From the game review of [#400](https://github.com/maniator/blipit-legends/pull/400):

- Highlights can't be paused.
- Sound and full screen can't be reached while highlights run, except by leaving them.

## Team logos

From the code review of story 21.10:

- Once a team is deleted, its finished seasons draw it in automatic colors with the mascot from its name, and career stats and saved games show no logo for it. Saving the colors and mascot when a season ends would fix the seasons.

## Home page and leagues

From the reviews of story 19.39, all older than that change:

- The leagues page lists the leagues in play by when they were started, and home by when they were played last. The same order on both would be easier to follow.
- After a change of page the keyboard focus is on nothing, and the tab's title is the same on every page, so a screen reader doesn't say that the page changed.

## Leagues in two tabs

From the code review of story 19.28, older than that change. Not confirmed:

- In a browser without Web Locks, a tab can write older standings over those another tab has just stored. The next game of those teams, or opening the season again, puts it right, but a season that has just ended keeps them. `settleSeason` could compare with the stored team records instead of the ones the tab knows.

## A full device

From the game review of story 16.18:

- When the database can't be opened, the notice says so, but the teams and setup pages behind it still say "No custom teams yet", and a season page stays on "Loading…". Built at `4c6176976`, not merged yet: the pages say that the data can't be read and offer "Try again".
- A league's card on the Leagues page shows no results when only its games can't be read, instead of saying so.
- From the review of `4c6176976`: Manage Teams hides the teams it already read if a later refresh fails, and a team's season page shows no numbers, without saying why, when only the players' records can't be read.
- On a 360 by 640 phone the notice covers part of Play Ball on the setup page until it is dismissed.

## Heads and dyed hair (review of PR 668, 2026-12-29)

- Shaved under the catcher's mask, two of the 30 faces (the 15th and the 18th by name) show angular darker patches on the back of the head.
- A photograph's own hair in another color has a bright rim along the neckline.
- The team editor's 3D picture can flash green for a moment when its size changes. Older than PR 668.

## Grounds crew (review of PR 671, 2026-12-29)

- Planning a way round everybody takes 70 to 155 ms more in an ordinary break, all at once, on a fast machine. Time it on a real phone before a release.

## Batting practice (PR 694, 2026-12-29)

- A screen reader hears the kind of pitch twice after a hit.
- On a very small phone held sideways, the panel with the result comes about 20 px closer to the Swing button.
- The engine's answer to a swing takes 0.15 to 0.19 s on a slow computer, all of it at the crack since PR 705. Time it on the owner's phone (27.20).

## The check before each commit (review of PR 668, 2026-12-29)

- It leaves out about 20 test files that take under 20 seconds, because they are in `long-unit-tests.json`. GitHub runs them.
- A slow test isn't run even when that test file itself is in the commit.

## Play of the game

- If the winners take the lead for good on a wild pitch, which isn't remembered as a play, an earlier lead that was lost can count as the deciding play (`decider` in `packages/broadcast/src/highlights/bestPlays.ts`).

## Ideas not picked yet

Nobody has approved these:

- A "Previously" card when resuming a save
- A bat boy and fresh baseballs
- Season stakes in the opening (needs story 19.2)
- Day turning to night during a game (rebuilds the whole park, so it could freeze)
- Win probability (needs the new engine's odds)
- A home run derby

## Batches 4 and 5 for next (reviews of 2026-12-30)

- The numbers of the pitcher's throws, about 250 KB ([#814](https://github.com/gumlark/blipit-legends/pull/814)), load with the engine. Only practice needs them so far, so load them there.
- `steps/play.ts` and `referee/play.ts` in the engine keep players inside the wall only for a park with `park.fence`. Use `ownPark(park)` ([#828](https://github.com/gumlark/blipit-legends/pull/828)) before a game gets a park with only its own side walls.
- About one caught ball in 270 is drawn beside the glove. It was so before [#833](https://github.com/gumlark/blipit-legends/pull/833) too.
