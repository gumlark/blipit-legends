# Umpire evidence in the physical game

## Plate calls today

On a taken pitch that misses the batter, [the pitch step](../packages/engine/src/steps/pitch.ts) compares two results. In the physical engine, the [signed distance](realism-pitch.md) at mid-plate defines truth. The plain comparison path uses its existing normalised location. The human decision uses [the plate umpire's eye](../packages/engine/src/physics/umpire.ts). The event keeps the call and a correctness flag. The count follows the human call.

The default `missRate` targets 70 mistakes per thousand takes with an average zone. It scales both uncertainty and any tight or wide bias. A keyed normal draw is added to the signed margin before thresholding. Pitches near the boundary are most susceptible. There is no fixed probability of reversing every pitch. At zero error, contact with the boundary is a strike. Human error on taken pitches does not supply probabilities for swing, hit-by-pitch, tag or force decisions.

The [ordinary engine tests](../packages/engine/src/steps/pitching.test.ts) compare rates for each zone across simulated at-bats. As a narrower check, [the physical pitch fixture](../packages/engine/src/physics/pitchFlight3d.test.ts) uses the same 1,400 centre-target throws for different umpires. The pitchers are fresh, all ratings are zero, hands alternate and batter height is 165 cm every third pitch and 200 cm otherwise. Cycle through all seven pitch types using `diceFor(73, i)` starting at i = 0. For each row, compare each human call to its own path's physical or normalised truth using that same draw.

| Zone    | Configured misses per 1,000 | Ordinary misses | Physical misses | False strikes | False balls | Physical misses within 0.25 of edge |
| ------- | --------------------------: | --------------: | --------------: | ------------: | ----------: | ----------------------------------: |
| Average |                           0 |               0 |               0 |             0 |           0 |                                   0 |
| Average |                          50 |              73 |              80 |            28 |          52 |                                  80 |
| Average |                          70 |             106 |             105 |            38 |          67 |                                 103 |
| Average |                          90 |             139 |             142 |            50 |          92 |                                 130 |
| Tight   |                          70 |             117 |             129 |            15 |         114 |                                 121 |
| Wide    |                          70 |              85 |              91 |            63 |          28 |                                  91 |

All counts are per 1,400. False strikes and false balls refer to the physical path. The edge distance is an absolute margin in the eye's normalised units. The default physical umpire missed 7.50% here, compared with 7.57% in the ordinary path. This fixture deliberately removes pitch selection and swing decisions. Its miss rate depends on the locations presented and cannot establish an MLB error rate.

## Why a close play stays a physical decision for now

[Base rulings](realism-bases.md) compare possession and contact against runner arrival. The engine resolves simultaneous events in favour of the runner because its out test requires the defense to be earlier. A real replay of a tie can leave either initial call in place. [MLB's account of the replay room](https://www.mlb.com/news/what-happens-during-mlb-replay-reviews) explains that many close plays go unchallenged and a ruling can stand with inconclusive video. An overturn fraction among reviewed plays cannot tell us the chance of a wrong initial call among all close plays.

The setup already names first-, second- and third-base umpires. The live [setup validation](../packages/engine/src/steps/advance.ts) and [save validation](../packages/engine/src/save/index.ts) currently check only the plate umpire. The eye parameters describe the strike zone. No validated base-specific error distribution or replay decision path is available for this release. Preserve deterministic physical calls at every base, including force and tag plays at home.

## A possible later experiment

1. In a separately versioned physical trial, retain both sides of each contest, including safe plays. Record the base, runner, type of play, whether possession and a legal touch were possible, the two elapsed times and a signed margin in milliseconds. The present timing helper only establishes the earlier contact needed for an out. Measuring late contacts would also require following the losing side beyond the winning instant.
2. Keep physical truth, on-field call and final ruling separate. Make the perception step a pure function of the contest, umpire parameters and a stable keyed draw. Key by engine revision, game seed, pitch index, base, runner, contest kind and attempt ordinal. Use the engine's existing [keyed draws](../packages/engine/src/random/index.ts) under a new base-only key. A replay or reopened game must not reroll the call. No clock, frame count, render order or platform-specific math belongs in this path.
3. Require independently verified initial calls and reference outcomes covering challenged **and** unchallenged plays. Stratify by base, force versus tag, direction and signed timing margin. Keep inconclusive recordings separate. Validate false-safe and false-out frequencies with denominators and uncertainty intervals on held-out games. If a stratum has insufficient evidence, leave its decisions exact. Do not fit error noise to an animation's estimated foot or glove reach.
4. Establish how to resolve reversals before any human base error changes state. [MLB replay review](https://www.mlb.com/glossary/rules/replay-review) can require placing multiple runners. Test reinstated or removed forces, the third out, runs, credits, following throws, saved play recovery and repeated challenges as one adjudication. A zero-error profile must agree with physical truth for every contest.
