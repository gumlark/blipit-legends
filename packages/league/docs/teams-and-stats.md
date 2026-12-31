# Teams and stats

> Part of [`@blipit/league`](../README.md). The code is in `src/teams/` and `src/stats/`. `teams` never uses `stats`.

## Player measurements

The [versioned reference](../src/teams/anatomy.json) describes the player alone. Add the glove and ball separately. For a new version, repeat the mass, movement and pitch comparisons before using old motion fits.

- `measureBody` takes the locked height in cm, weight in kg, bulk and softness. Lengths are metres at 183 cm. Positions use the local parent frame with +x left, +y up and +z forward. For the support solver, local forward becomes +x and left becomes −z. Mirror a lateral axis for the opposite limb. Knee and elbow axes follow their actual bend planes. The stops in degrees are estimates from the powered swing reference. Keep the controller's own limits and neutral pose for each activity.
- The [de Leva segment model](https://pubmed.ncbi.nlm.nih.gov/8872282/) and [Table A1](https://www.mdpi.com/2076-3417/10/13/4509) give mass fractions for one side, centers from the proximal end and radii of gyration relative to segment length. The first two radii are transverse, the third is longitudinal. The support solver keeps the waist separate. The fall groups each hand with the forearm, foot with the shank and half of the waist at either end. The 2% build transfer and 7% frame adjustment come from the game's support model. See the [comparison notes](../../../_bmad-output/planning-artifacts/one-physics-world/solid-players.md) for uncertainties.
- The partial throw trial has effective hips and chest, one blade and one arm. Its effective body weights include support from omitted parts and do not form a full body. Palm and fingers are separate. Pitch strength, leg push and hand timing stay local to the pitch. The swing has two blades and a separate hand and foot on each side. Its independent controller and 40/60 waist split need revalidation when it joins the reference.
- `bodyComposition` estimates muscle, fat and other kilograms for the whole body and each part. It uses the existing lean share of 0.92 less 0.20 times softness. A build near the roster midpoint assigns 46% of this lean estimate to skeletal muscle. The same build factor as the waist-to-limb transfer varies the fraction by up to four percentage points. The estimate puts 14% of muscle in both arms together, 49% in the legs and the rest in the trunk. The model pools any head and neck muscle with the trunk's budget. Within a region, each part receives muscle in proportion to its mass. The balance after muscle determines how much of the fat budget each part receives. The residual includes bone and organs. This accounting does not assign all fat to the skin or all muscle to a motor.
- Those proportions approximate [regional MRI and DXA data](https://pmc.ncbi.nlm.nih.gov/articles/PMC9929067/). DXA lean tissue and the game's fat-free estimate differ. [An MRI comparison of athletes](https://pubmed.ncbi.nlm.nih.gov/30264974/) supports allowing for variation between builds. The four-point adjustment and the way tissue is spread within a region are game assumptions. Neither source measures individual baseball players in the roster.
- `braceTorque` limits active effort in N·m with a linear reduction in the shortening direction. Resisting capacity stays at the holding value. `braceStrength` estimates lean cross-section and moment arm. Values are modeling choices for a 95 kg athlete, informed by the swing trial. These are joint moments, separate from measured ground reactions, joint stiffness, visible muscle shape and movement under the jersey. No muscle activation has been measured.

From the root, run `python scripts/physics/test_anatomy.py` with Python 3.11 or newer and Node 24 to compare independently grouped masses, dimensions and moments. The test uses no training software.

## Checking a roster

`buildRoster` turns whatever comes in, from the editor, an import, or the generator, into a roster that can be stored. It throws with the place of the problem when something is missing.

- Each number is limited to 0 to 100 first, and then the totals are checked (`statCaps.ts`).
- **Hitters:** contact, power, and speed plus half of fielding, up to 180. A hitter whose bat stays within 150 is fine with any glove they came with.
- **Pitchers:** velocity, control, and movement, up to 160.
- Real IDs are kept. A player without one, or with a temporary ID from the editor (`ep_…`), gets a new one from `newPlayerId`.

**Fielding can be missing.** Until someone sets it, `estimatedFielding` works it out from the player's ID. Call `pinFielding` before giving a player another ID, or the glove changes with it.

For hitters, `handedness` is the batting hand; optional `throwingHand` is separately `"L"` or `"R"`. Without a throwing hand, they throw from their batting side; switch hitters default to right. Pitchers use `handedness` for their throwing hand.

## Generated teams

- `generateLeagueTeams` makes all teams of a season from its seed: city, nickname, players, and ratings. `parity` sets how far apart the teams are in strength. `FULL_ROSTER` is a team of 26: nine starters, a bench with a catcher, a shortstop, a center fielder and a first baseman, five starting pitchers and eight relievers.
- `generateDefaultCustomTeamDraft` makes one team of 26 for the editor.
- `missingPlayers` says which players a team needs to get to 26, and `fillRoster` adds them. Everybody who is there keeps their ratings, their place and their id.
- `pickClubColors` gives new teams colors that fit their names and don't look alike.

The same seed gives the same teams, as long as the word lists and the order of the random numbers stay the same. A larger season needs more names, so the lists have versions: pass `version: autogenVersionFor(count)`, or `generateLeagueTeams` uses the oldest one, for eight teams of 20. Raise the version when a seed starts giving other teams. Teams that are already saved don't change, because their players are stored.

Player names come from random numbers of their own (`playerNames.ts`), so a longer list of names changes no city, position, or rating. There are 301 last names in two lists. `RECORDED_LAST_NAMES` holds the 99 that the announcers could say when the others came in, and every version before 7 deals only those, with `EARLIER_FIRST_NAMES`. `NEWER_LAST_NAMES` holds the rest. Of every two players on a new team, one gets a name from each list. A name stays in its list when it gets its recordings. A change to the lists or to `FAMOUS_NAMES` can change what a seed gives, so it needs a new version, and `playerNames.test.ts` fails without one.

## Fingerprints

`fingerprints.ts` makes the short codes that find duplicates on import. `buildTeamFingerprint` covers a team's ID, name, and abbreviation, so a trade doesn't change it. `buildPlayerSig` covers a player's name, role, and stats without fielding, and leaves out the ID. How they are stored is in the [persistence page](../../../docs/rxdb-persistence.md).

They detect damage and duplicates. They are no protection against someone who changes a file on purpose.

## Shirt numbers and coaches

`shirtNumbers` gives everyone on a team a number of their own. Saved numbers come first, and the rest are drawn from the player's ID. If two players were saved with the same number, the earlier in the list keeps it, so put a newcomer last. `shirtNumbersAfterMoves` does the same after a trade or an edit: whoever was there keeps theirs.

`teamStaff` names the manager and coaches from the team's ID. Nothing is stored, so changing the lists of names changes the coaches of existing teams.

## Looks

`playerLooks` says how everyone on a team looks: face (`faces.ts`), height and build (`bodies.ts`), and kit. It is meant to be saved with the player. A saved look never changes, also when ratings, position, or team do. Everyone else gets one that follows from their ID, position, and ratings, with a face that no teammate has while there are any left. After that, relievers share first, so that nobody on the field looks like a teammate.

- `PLAYER_FACES` lists the faces by the names of the models in `@blipit/scene3d`. Those names are saved, so never rename or reuse one. A test in that package checks that both lists agree.
- There are enough for a roster of 26 without twins. Two faces are the same man with another beard (`double`), so a new player never gets one while a teammate has the other.
- `FIRST_FACES` are the twenty from before more were added. Players who were in games before looks were saved were drawn from them. `playerLooks` with `seenBefore`, and 3D for people without a saved look, still use those first (`facesAsBefore`), so nobody looks different.
- `parseLook` reads a saved or imported look. One that is incomplete or has an unknown face counts as none.
- `features` (`features.ts`) is optional: the hair, beard, colors and sizes that somebody chose. What is left out stays as in the picture of the face. `parseFeatures` drops only the choices it doesn't know, so a file from a newer version keeps the rest. The names are saved: never rename or reuse one. They never affect ratings.
- `groom` (`groom.ts`) gives a player hair and a beard, once. They follow from the player's ID and face, so two tabs or a stop halfway give the same result. `groomed` in the look says it was done. It is the one exception to "a saved look never changes": everyone saved before version 3.5 gets them at the next start (`fillLooks` in the app), also after a restore of an older backup, and anyone whose hair or beard somebody chose keeps those. Demo players' hair is written down with the rest of their look.
- A look can also carry a weight in kilograms. New games estimate weight from height and body shape when the complete look is available; older season snapshots retain their original weight or height-only estimate. The old `heightForGame` field is preserved when read but does not opt a player out of gameplay effects.
- Changing how a look is drawn changes only new players.

## Pitching lines, saves, and holds

`computePitcherGameStats` turns the pitchers' part of a game into one line for each, with saves, holds, and blown saves (`saveHoldBS.ts`). These count only for a reliever who came in with a lead of one to three runs, or a larger one with the tying run on base, at bat, or on deck:

- **Save:** came in from the bullpen, finished a win, and kept the lead. With the tying run that near one out is enough, otherwise it takes three. Three innings earn a save with any lead.
- **[Hold](https://www.mlb.com/glossary/standard-stats/hold)** goes to a reliever who records an out in a save situation and hands a lead to the next pitcher. The hold stands even if the next pitcher loses the game before recording an out.
- The winning pitcher gets neither, where the caller says who that is.
- **Blown save:** the other team caught up while they were pitching. The log says so (`gaveUpLead`). For games from before it did, giving up as many runs as the lead counts, which is wrong when their own team scored in the meantime. Those logs don't have the runners on base (`runnersOnEntry`) either, so only the lead and the three outs count.

`formatIP`, `computeERA`, and `computeWHIP` do what their names say. The last two give `null` for a pitcher without an out.

## Totals and leaders

- `totalBattingByPlayer` and `totalPitchingByPlayer` add up stat lines, one row for each player.
- `summarizeCareer` gives a team's record, streak, and last ten games. `summarizeGames` does the same for any list of scores.
- `rowsOfSeason` keeps only the lines of a season's finished games, in the order they were scheduled.
- `battingLeaders` and `pitchingLeaders` find the best of a list of totals. The caller says how much a player must have played to lead in average or ERA.
- `seasonLeaders` leads a season, by the major leagues' own minimums: 3.1 trips to the plate, or one inning, for each team game. For lines of several seasons, pass `LONGEST_SEASON`, so that a newcomer can lead too. The team's career page does.
- `cardFact` picks the one sentence on the back of a player's card, or none. The rarest feat comes first, and rates need a finished season with a leader's playing time.
