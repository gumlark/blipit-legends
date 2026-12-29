---
title: "Swings shaped by your swipe: test plan"
created: 2026-12-29
updated: 2026-12-29
status: up and down approved by the owner on 2026-12-29, not built yet; left and right and hard wait for the jointed bat
---

# Test plan: swings shaped by your swipe

Stories are in [stories.md](stories.md). "Proposed" marks limits that nobody has tried. P0 blocks the merge, P1 blocks the release, P2 is good to have. For up and down (27.20), everything counts that isn't about side, diagonals or hard. The rest, and up and down once more, is run when the jointed bat is there, with limits looked at again.

## What could go wrong

| Risk                                               | Check                                      |
| -------------------------------------------------- | ------------------------------------------ |
| League games change                                | Same events, seed for seed (P0)            |
| Good timing gets harder                            | Timing and slop tests (P0)                 |
| The picture says one thing and the ball another    | One record for all three (P0)              |
| The picture stalls or jumps at the crack           | Frame times on the owner's phone (P0)      |
| Swiping gives better odds than keys                | In-between amounts against named ones (P1) |
| The phone reads thumbs differently than we guessed | 60 prompted swings (P1)                    |

## Engine (automatic)

Fixed seeds, so nothing is flaky. 1,000 pitches a row unless it says otherwise, a thumb that is off by 25 ms, right- and left-handed hitters. Limits are points against a tap, at levels 1 and 3.

1. **P0** 250 league games without a shape: every event the same, byte for byte. Old saves open.
2. **P0** A shape of zeros gives the launch of no shape, for every pitch.
3. **P0** A shape never changes `at`.
4. **P0** Full uppercut: at most +1 miss, +8 fouls and -12 solid hits. The median launch angle rises by at least 6 degrees at level 1, and home runs don't fall.
5. **P1** Full chop: at most +1 miss and no more fouls. The median launch angle falls by at least 10 degrees at level 1. Fewer solid hits are what was asked for.
6. **P0** Full side: at most +1 miss, +8 fouls and -12 solid hits. The median direction moves by at least 6 degrees to the side, and the height stays within 3 degrees. Left mirrors right between the two kinds of hitter within 2 degrees.
7. **P0** Full effort at level 1, 4,000 swings: 10 to 18 points fewer solid hits, 3 to 8 more home runs, at most 2 more misses.
8. **P1** With exact timing, height and side add at most 2 points of misses at any level.
9. **P1** Levels 1, 5 and 9: no amount in between beats the best named swing in solid hits, home runs or misses by more than 2 points.
10. **P0** Every shaped miss has a bat with finite numbers, also one that is far too late.
11. **P1** Diagonals and hard diagonals: rerun 4 and 6 and set limits. Not measured with the final amounts yet.

## Reading the swipe (automatic)

- **P0** Less than 14 px in any pattern, 10 px of tremor included: exactly a tap.
- **P0** A swipe up that wobbles by 30 degrees either way, against a clean one: at most +1 miss, +3 fouls, -3 solid hits.
- **P0** The same points at 30, 60 and 120 Hz, with a stall of 70 ms in the middle: the same swing at the limit of what the points allow, and never one from after the crack.
- **P0** Movement after the crack, a second finger, a touch that skips to the next pitch, `pointercancel` before and after: as in the game design.
- **P1** The same finger on screens with 1, 2 and 3 times the pixels: the same swing.

## Picture (automatic, then by eye)

All shapes, five stances, both hands, on hit, foul and miss:

- **P0** At contact the bat points within 2 degrees of the record, and meets the ball where the engine had it.
- **P0** No step of the hands larger than twice its neighbors at 120 pictures a second, at the crack and into the recovery.
- **P1** Hands and bat stay 2 cm clear of head and chest. Planted feet slide less than 1 cm. The barrel stays above 12 cm.
- **P1** A left-handed pose is the mirror of the right-handed one within 1 mm.
- **P1** From pictures at the size of an upright phone, people name high, level and low in 8 of 10.

## Words and other ways to play

- **P0** Words come from the recorded shape and result, never from the finger. A grid of cases checks that they never claim what didn't happen.
- **P0** Keyboard only, a mouse only, and the Swing button with taps only: every swing of the story can be made (WCAG 2.2: 2.1.1, 2.5.1, 2.5.7).
- **P1** The result is announced once (4.1.3), with what was asked for and the side.
- **P1** With less motion turned on, nothing is lost that the words don't say.
- **P1** A real screen reader on a phone and on a computer.

## With real thumbs

In a test build, 60 prompted swings ("tap", "up", "right", "big"), upright and sideways: the owner first, then five more people. What the finger did stays on the device.

- At most 2% of taps read as a swipe, at least 90% of directions right, at most 5% hard by accident (proposed).
- If directions fail, fall back to eight of them. If big fails, take hard out of the swipe and leave it in the menu and on Shift. Never touch the timing instead.
- **P0** Frame times on the owner's Android phone at the crack: the longest picture is no longer than today's (proposed: under 34 ms).

## Before real games

2,000 full games for each habit: always hard and always one side score no more than always tapping, and a hitter who minds the count scores at least 3% more. Until that holds, hard swings stay in practice. Level 9 doesn't pass this in spirit today.
