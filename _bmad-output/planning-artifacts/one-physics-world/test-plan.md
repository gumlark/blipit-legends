---
title: "One physics world: test plan"
created: 2026-12-29
updated: 2026-12-29
status: in progress on the branch `next`
---

# Test plan: one physics world

Every step also gets the usual unit and browser tests, a code review, and a game review where a player can see it. Limits marked "proposed" haven't been tried. Steps are those of the [architecture](architecture.md#steps).

## Step 1: hair

- Clips: run and stop, quick turn, headfirst slide, catcher's crouch, bat stance in a helmet, dreadlocks over a collar, wind from two sides, under a dome.
- Stop (proposed): over 3 ms a picture at the 95th percentile on a real phone, any visible fold, over 1 cm inside shirt or skull. Compare with today's solver on one machine, with a shirt. Today's takes 0.14 to 0.27 ms for the usual 2 or 3 heads, measured on another machine.
- Keep: hair outside head, neck, shirt, collar, also in a crouch; cap holds the top; long beards in front; loose chains don't cross; no stretching; right after a cut, in pause, replays, fast clock, two cameras at one moment, and in the team editor.

## Step 2: worker

- Hidden test page with a hash of every event: page = worker is required now; across browsers it only reports until step 3.
- A crash, a missing file, silence and another version each end in the same game, played on the page. The day's results are saved once, in order.

## Step 3: same game on every device

- A hash of every event is kept in the repository and changes only together with `ENGINE_VERSION`.
- Chromium, Firefox and WebKit first, then one real Android and one real iPhone ([open question 2](brief.md#open-questions)). From here on, a difference blocks a release.

## Step 4: trial of the moving ball

- Speed limit (proposed): a skipped game takes at most twice as long as today.
- Pass marks (proposed): halving the step moves landing under 0.1 m, stop under 1 m. Judge hops against Pennbounce at 25 and 35 degrees (our loss was fitted to it, so that isn't independent) and Cross/Dominijanni for dirt. Our 4.2 m/s² of roll has no source; find or film measured rolls, or report "unknown".
- 1,500 paired games per arm. Unlabeled clips next to a table. Clips judge looks, not truth.
- A kickball and a bowling ball fly, bounce and roll with only their definitions changed.
- With the switch off, our own build gives the same bytes as the published package.
- The owner sees both versions side by side before anything is swapped.

## Steps 5 to 7: contacts

- In 3 whole games the drawn ball is at every recorded contact within 2 cm (proposed).
- Each new play has a rate that is compared with sourced figures.

## Step 8: nets, flags, cloth

- The event hash is the same with soft bodies on and off.

## One stadium world

- Hash of ball, bodies and events over whole games: with and without hair, flags and nets, the same bytes.
- Force a crash in a soft part in the middle of a play. The world is set up again without the soft parts, and the bytes match a game that never had them.
- The same game four ways, the same bytes: played through, saved and reopened in the middle of an inning, skipped from the fifth, and on a second kind of processor.
- A divot from the first inning turns the same grounder in the ninth, also after a save.
- Time and memory of a skipped game and a watched one, kept world against one set up again at each play. The cost of a list with a few hundred changes in the ground.
- A pitch that only brushes the jersey, and a tag on a loose shirt, get the same call watched and skipped.

## Baseball numbers

Standard error per team per game, 1,500 / 10,000 games (estimated from binomial and per-game spread, not measured): runs .058 / .022, home runs .020 / .008, doubles .023 / .009, triples .007 / .003. The majors check lets runs move by 0.25 unseen, so compare old and new too. No workflow runs `ENGINE_GAMES=1500`; make it a release step.
