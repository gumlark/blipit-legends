# Umpire evidence in the physical game

## Plate calls today

On a taken pitch that misses the batter, [the pitch step](../packages/engine/src/steps/pitch.ts) compares two results. In the physical engine, the [signed distance](realism-pitch.md) at mid-plate defines truth. The plain comparison path uses its existing normalised location. The human decision uses [the plate umpire's eye](../packages/engine/src/physics/umpire.ts). The event keeps the call and a correctness flag. The count follows the human call.

The default `missRate` targets 70 mistakes per thousand takes with an average zone. It scales both uncertainty and any tight or wide bias. A keyed normal draw is added to the signed margin before thresholding. Pitches near the boundary are most susceptible. There is no fixed probability of reversing every pitch. At zero error, contact with the boundary is a strike. Human error on taken pitches does not supply probabilities for swing, hit-by-pitch, tag or force decisions.

The [ordinary engine tests](../packages/engine/src/steps/pitching.integration.test.ts) compare rates for each zone across simulated at-bats. As a narrower check, [the physical pitch fixture](../packages/engine/src/physics/pitchFlight3d.test.ts) uses the same 1,400 centre-target throws for different umpires. The pitchers are fresh, all ratings are zero, hands alternate and batter height is 165 cm every third pitch and 200 cm otherwise. Cycle through all seven pitch types using `diceFor(73, i)` starting at i = 0. For each row, compare each human call to its own path's physical or normalised truth using that same draw.

| Zone    | Configured misses per 1,000 | Ordinary misses | Physical misses | False strikes | False balls | Physical misses within 0.25 of edge |
| ------- | --------------------------: | --------------: | --------------: | ------------: | ----------: | ----------------------------------: |
| Average |                           0 |               0 |               0 |             0 |           0 |                                   0 |
| Average |                          50 |              73 |              80 |            28 |          52 |                                  80 |
| Average |                          70 |             106 |             105 |            38 |          67 |                                 103 |
| Average |                          90 |             139 |             142 |            50 |          92 |                                 130 |
| Tight   |                          70 |             117 |             129 |            15 |         114 |                                 121 |
| Wide    |                          70 |              85 |              91 |            63 |          28 |                                  91 |

All counts are per 1,400. False strikes and false balls refer to the physical path. The edge distance is an absolute margin in the eye's normalised units. The default physical umpire missed 7.50% here, compared with 7.57% in the ordinary path. This fixture deliberately removes pitch selection and swing decisions. Its miss rate depends on the locations presented and cannot establish an MLB error rate.

## Calls at first, second, third and home

The [contact clock](../packages/engine/src/referee/timing.ts) orders a legally controlled tag or a base touch against the runner’s arrival. A missed glove or loose ball cannot produce that contact. The [base umpire](../packages/engine/src/referee/judgeBase.ts) records the underlying times, whether the view was screened, the call and whether it matched the physical order. The on-field ruling applies to the play. Exact ties are safe.

For contests with both times in the same sample, the call can differ only when the gap is less than 6 ms. The fielder’s position relative to the contact and an approximate eye position determine whether the torso obscures the view. At a miss rate of 70 the timing spread is 0.8 ms with a clear view and 1.8 ms with a screen. The rating scales the spread up to twice that size. A keyed draw uses the official, participants, play type and tick. Zero spread leaves the physical result intact. See the [tag and call fixtures](../packages/engine/src/referee/tags.test.ts).

These timings are modeling choices. The crew’s existing ratings supply the scale. They do not establish a measured rate of wrong calls at a base. [MLB’s account of the replay room](https://www.mlb.com/news/what-happens-during-mlb-replay-reviews) explains why a sample of reviewed calls alone cannot establish that rate.

## Further validation

Compare initial calls with independent evidence from challenged and unchallenged plays. Split the sample by base, force versus tag, view and signed margin. Keep inconclusive video separate. Include the number of observations and uncertainty for false-safe and false-out rates. Verify that saving, reloading and changing cameras preserve the same on-field call.

A broadcast replay only shows the play again. A future [challenge system](https://www.mlb.com/glossary/rules/replay-review) would need to settle runner placement, removed forces, the third out, runs, credits and subsequent throws together. See [what’s next](whats-next.md).
