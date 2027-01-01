# 25.21 · Foul into the seats

## Which shot

The [staging locator](../planning-artifacts/league-and-staging-qa.md) identifies TEQ at STA, top first, Baker vs Hunter, 0–1 after pitch one, seed `tzlq0y`. The seed alone does not supply the teams, pitch record, playback speed, attendance or cut. No staging storage was accessed. The exact shot is unresolved.

On master `e95b67551`, film the first two events of each saved play at realistic pace with `savedPlays` and `film`. Times below are seconds into the foul script.

- `dives-for-outs.json[4]`, seed 23, sequence 27, starts 0–0. The ball dies behind home at ground level. The camera goes to the umpire, then the pitcher.
- **Representative stands foul** from `home-runs.json[0]`, seed 11, sequence 41, starts 1–0. Center field at 4.758, dead ball at 10.675 at (49.477, 5.028, −13.917), batter close at 11.175. The next script opens on the pitcher in profile.
- In `atBatEnd.ts` a stands foul lingers 0.5 s or 3 s. Only the longer hold clears the 1.5 s threshold in `operator.ts` for closing on the dead ball (8 × 4.8 m framing). The representative short hold ends before this happens. A separate opening crowd look in `coverage.ts` picks a section independently. A recording spanning the pitch boundary or the original scripts would distinguish them.

## Reproduction and measurements

Use `handsNear` at the second landing. Section 5, row 11, place 8 has floor height 3.5275 m. Use places 5–11 in order as a controlled occupied row, crowd seed 77, landing at 12 s, warning 1.9 or 0 s, and the mind in `scramble.test.ts`. Sample `behave` with the local index at 60 Hz from −2 to +10 s relative to landing. This extends past the cut for diagnosis.

| Observation                                | Before                                                                                                                   | After                                                                                                 |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| Places 8 and 9, ordinary center gap 540 mm | 288 mm at landing with full notice, or at +1.6 s with no notice. Place 9 slides 252 mm, up to 7 mm/frame, back by +5.4 s | 540 mm throughout, zero shift                                                                         |
| No warning, rise lags 11 and 147 ms        | Non-seated pose weight jumps by nearly 1 at +0.867 and +1.000 s                                                          | Peak below 0.10 with the clear front row. Full notice below 0.074                                     |
| Empty landing                              | Neighbors converge even within arm’s reach                                                                               | Adjacent fans stay put. A lone recipient 1.1 m away still shuffles after rising and returns by +5.4 s |

Use `posing.testHelper.bodyAt` on crowd body 0, photographed build at unit scale. Compare indexed skin triangle edges against the other mesh’s faces in seat coordinates, excluding props. These are sampled intersections, not a certificate of clearance.

- With arm bones excluded, the raised pose intersects itself on a neighboring body at 288 mm across detail levels 0–3. At 540 mm the check finds no such crossing for seated or raised pairs. Two stoops still cross at levels 0 and 1. Only the recipient may now bend down. Raised arms can still touch or clip at normal spacing. A silhouette alone cannot establish a torso collision.
- Row 10 place 8 is 840 mm forward, 305 mm lower and about 7 mm off center. Stoop vertices reach 995 mm forward. At levels 0 and 1 the stooping mesh crosses a seated fan there. An occupied front position now blocks the stoop even for a nonparticipant.
- Compare the lowest skin point at matched poses across levels 0–3. With zero warning and space ahead, seated clearance is 52–53 mm at −2 and 0 s, 48–49 mm at +0.5 s during rise, then within 1 mm of the tread at +0.9, 1.2, 1.6, 2, 3, 4 and 5.4 s. At +10 s it returns to the seated baseline. Largest adjacent level difference was 0.98 mm. The seated offset predates the scramble. Distant flat sprites copy a coarse pose at the seat and have no articulated feet. No rendered transition or staging capture was verified.

## Review handoff

The regression failed on the original slide and late pose jump, then on simultaneous stoops and the occupied front row before each guard. Check the long hold and the next cut visually before promotion, especially hand contact, distant sprites and the remaining empty-row shuffle. No camera, shader, engine or saved data change.
