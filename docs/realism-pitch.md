# Physical pitch flight

The physical release path calls `pitchAtPlate(flight, by, dice?)` in [pitchFlight3d.ts](../packages/engine/src/physics/pitchFlight3d.ts). It accepts the thrower's player ID, hand, movement rating, optional pitcher and batter heights in centimetres, and optional weather. It returns a release point and velocity, angular velocity, arrival time, velocity and position at contact, the centre crossing over home plate, and a signed umpire margin. The plain path remains available for tests and comparisons.

## What the measurements represent

The calibration uses 11,625 regular-season pitches from three daily Baseball Savant downloads on [June 13](https://baseballsavant.mlb.com/statcast_search/csv?all=true&type=details&game_date_gt=2025-06-13&game_date_lt=2025-06-13&player_type=pitcher), [June 14](https://baseballsavant.mlb.com/statcast_search/csv?all=true&type=details&game_date_gt=2025-06-14&game_date_lt=2025-06-14&player_type=pitcher) and [June 15, 2025](https://baseballsavant.mlb.com/statcast_search/csv?all=true&type=details&game_date_gt=2025-06-15&game_date_lt=2025-06-15&player_type=pitcher). This small sample sets representative pitch shapes. It cannot estimate a player's repertoire or a season's handedness split. The engine uses only the rounded constants below and never requests tracking data.

To reproduce the [Statcast fields](https://baseballsavant.mlb.com/csv-docs), keep `game_type=R`, `p_throws` R or L and the seven `pitch_type` codes below. Require numeric `release_speed`, `release_spin_rate`, `release_pos_x`, `release_pos_z`, `release_extension`, `pfx_x`, `pfx_z`, `spin_axis`, `vx0`, `vy0`, `vz0`, `ax`, `ay` and `az`. Reverse the signs of `release_pos_x` and `pfx_x` for left-handers, multiply both movement fields by 12 and average each column per pitch type with one vote per pitch. [Induced movement](https://baseballsavant.mlb.com/leaderboard/pitch-movement) excludes gravity. Positive rise can coexist with a descending pitch.

| Grip                                                                        | Count |   mph |   rpm | Side (ft) | Height (ft) | Extension (ft) | Run (in) | Rise (in) |
| --------------------------------------------------------------------------- | ----: | ----: | ----: | --------: | ----------: | -------------: | -------: | --------: |
| [Four-seam FF](https://www.mlb.com/glossary/pitch-types/four-seam-fastball) | 4,065 | 94.54 | 2,317 |    −1.929 |       5.819 |          6.475 |    −7.76 |     15.80 |
| [Sinker SI](https://www.mlb.com/glossary/pitch-types/sinker)                | 2,194 | 93.83 | 2,195 |    −2.070 |       5.575 |          6.402 |   −15.44 |      7.19 |
| [Cutter FC](https://www.mlb.com/glossary/pitch-types/cutter)                | 1,052 | 89.85 | 2,387 |    −1.924 |       5.781 |          6.390 |     2.00 |      8.18 |
| [Slider SL](https://www.mlb.com/glossary/pitch-types/slider)                | 1,738 | 85.58 | 2,431 |    −1.973 |       5.825 |          6.390 |     4.30 |      1.59 |
| [Curve CU](https://www.mlb.com/glossary/pitch-types/curveball)              |   937 | 79.56 | 2,584 |    −1.740 |       5.986 |          6.377 |     9.06 |    −10.89 |
| [Changeup CH](https://www.mlb.com/glossary/pitch-types/changeup)            | 1,238 | 85.67 | 1,768 |    −2.079 |       5.708 |          6.408 |   −14.76 |      4.54 |
| [Splitter FS](https://www.mlb.com/glossary/pitch-types/splitter)            |   401 | 86.53 | 1,359 |    −1.907 |       5.850 |          6.611 |   −10.70 |      2.78 |

The 8,522 right-handed releases averaged −1.887 ft across and 5.757 ft high. The 3,103 left-handed releases averaged +2.166 ft across and 5.816 ft high before reflection. The model mirrors each profile, so a change of handedness alone preserves movement magnitude and speed. In particular, only 49 left-handed splitters qualified. A four-seam fastball carries more backspin lift than a sinker, a slider puts much of its spin along the flight direction, and the split-finger grip has the least spin in this sample. Finger placement and individual seam orientation are outside the model.

## From release to the bat

- Positive x points toward first, y goes up and z points toward the catcher. The [rubber](https://www.mlb.com/glossary/rules/field-dimensions) is 60 ft 6 in from the back point of the plate and 10 in above it. Scale extension, arm offset and release height above the mound by pitcher height relative to the game's 183 cm reference. This proportional scaling is an animation and gameplay approximation.
- Preserve the engine's sampled release speed and intended contact location, including its existing control, fatigue and command scatter. The measured mean speed calibrates spin. Solve for the release direction that reaches the sampled location using three aim corrections, then integrate once more for the incoming velocity and flight time. Each pass uses twelve equal z steps with midpoint integration. This models a pitcher compensating for expected break and prevailing weather. It changes trajectory, speed and time while keeping the intended miss. The solution ignores the hitter's perception and prior arrival estimate.
- Use the same 145 g, 36.8 mm radius ball as bat contact. The [dry-air equation](https://www1.grc.nasa.gov/beginners-guide-to-aeronautics/equation-of-state/) gives density `ρ = 101325 / (287.05 × (273.15 + °C))` at sea level. The mild default is 22.2 °C. Relative velocity `u` subtracts the local wind, scaled by height up to 12 m as in batted flight. This wind attenuation is a game approximation. Altitude, humidity and gusts are omitted.
- Use gravity 9.81 m/s² downward and `K = ρ π r² / (2 m)`. Drag is `−K Cd |u| u` with pitch `Cd = 0.341`, the four-seam average on [MLB's drag dashboard](https://baseballsavant.mlb.com/drag-dashboard) in 2020 to three decimals. Using it for every grip simplifies variations with seam orientation and speed.
- The [Magnus acceleration](https://baseball.physics.illinois.edu/trackman/SpinAxisAddendum.pdf) acts along `ω × u` with magnitude `K CL |u|²`. Use the [bilinear lift fit in equation 2](https://baseball.physics.illinois.edu/lift.pdf), `CL = min(1.5 S, 0.09 + 0.6 S)`, where `S = r |ω × u| / |u|²` capped at 0.6. This shares the lift curve and gravity with the batted ball. Spin is constant during the short flight.
- Estimate an effective transverse spin by inverting the same curve at `CL ≈ 2 × induced displacement / (K × distance²)` using the reference launch speed and distance to the 2025 tracking plane at the **front** of the plate. Fit the transverse axis to the measured break and give the remaining spin a [hand-dependent gyro direction](https://drivelinebaseball.com/blogs/blog/mastering-the-axis-of-rotation-a-thorough-review-of-spin-axis-in-three-dimensions). The axis is an estimate. Seam-induced effects in the measured break cannot be separated by these averages. Apply the existing movement rating scale of 0.7% per point to angular velocity within −20 to +20.

## Individual pitchers

The engine still uses the existing repertoire, control, movement, velocity and stamina. [Pitch style](../packages/engine/src/physics/pitchStyle.ts) adds a stable arm slot and extension for each player ID. Each grip has its own speed adjustment, spin rate and effective spin axis. The axis comes from that grip’s horizontal and vertical movement after accounting for arm slot. The same player ID keeps the same style through a game, reload, trade or new season. Neither name nor game seed enters this profile. A copy that receives a **new player ID** can have a different delivery. A flight already in progress always uses the saved speed, release and spin.

Start with the groups of at least ten pitches described below. For this between-pitcher fit only, exclude groups averaging below 60 mph to avoid one 14-pitch slider group averaging about 36 mph dominating the shape estimate. This leaves 8,890 pitches in 449 groups from 213 pitchers. Each pitcher gets one vote per grip. For each grip, subtract the mean of the groups’ sample covariances divided by their own pitch counts from the covariance of the group means. This removes the expected sampling variance of the means. Pool the seven adjusted matrices with weights equal to group count minus one.

To separate overall velocity from grip-specific velocity, subtract each grip’s table mean and compare each pair of eligible grips from the same pitcher. For the 388 pairs, average half the squared difference after subtracting both group means’ sampling variances. This gives a grip-specific speed standard deviation of 1.738 mph. Use that offset before the existing ratings, freshness and per-throw speed draw. Apply the same pair calculation to cross-products of the three release coordinates, then subtract that matrix from pooled release covariance. The shared standard deviations are 0.682 ft across, 0.529 ft high and 0.408 ft in extension.

| Grip | Groups | Spin SD (rpm) | Run SD (in) | Rise SD (in) |
| ---- | -----: | ------------: | ----------: | -----------: |
| FF   |    148 |           138 |        3.69 |         2.50 |
| SI   |     80 |           133 |        2.99 |         5.45 |
| FC   |     46 |           208 |        2.02 |         3.20 |
| SL   |     70 |           186 |        2.59 |         3.35 |
| CU   |     45 |           299 |        4.79 |         4.39 |
| CH   |     44 |           312 |        2.66 |         4.66 |
| FS   |     16 |           351 |        3.91 |         3.26 |

For the shared release, use a Cholesky factor in side, height and extension order. For each grip, factor its adjusted movement covariance in standardised release height, run and rise order. Reuse the pitcher’s shared height factor in the first position. Spin rate and speed each have their own independent grip factor. Bound each stable offset to two fitted standard deviations before applying player height and ratings. The separation of common and grip effects assumes independent residuals. The sample lacks in-game ratings and does not isolate pitcher height or repertoire selection, so this is an approximate style distribution. It cannot recover a real athlete’s delivery.

For 384 neutral, 183 cm pitchers (`starter-0` through `starter-383`), the nominal four-seam standard deviations were 20.67 cm across, 14.90 cm high, 11.76 cm in extension, 130.92 rpm and 1.66 mph in grip speed. For 384 throws by `starter-7` with seed 82, the corresponding release and spin deviations were 3.98 cm, 2.41 cm, 3.97 cm and 81.33 rpm. The stable speed adjustment stayed constant while the existing per-throw speed draw remained separate.

## Repeated deliveries

For within-player variation, group the same sample by pitcher identifier and pitch type and retain groups of at least ten pitches. Subtract each group's own mean from each variable. For the remaining 8,904 throws in 450 groups, pool the residual cross-products with denominator 8,454 (observations minus groups). The pooled within-group standard deviations are 0.9996 mph for velocity, 0.1355 ft for horizontal release, 0.0758 ft for height, 0.1275 ft for extension and 80.97 rpm for spin. This describes variation inside a pitcher's grip family. Intended location, count and sequencing could explain some of that spread.

| Correlation |  Speed |  Side | Height | Extension |
| ----------- | -----: | ----: | -----: | --------: |
| Side        |  0.085 |       |        |           |
| Height      | −0.104 | 0.309 |        |           |
| Extension   |  0.118 | 0.062 | −0.279 |           |
| Spin rate   |  0.263 | 0.025 | −0.017 |     0.057 |

Use a lower triangular Cholesky factor of these rounded correlations in that order. Reuse the existing keyed speed draw as the first standardised input and keep its existing skill and fatigue scaling. Four separately keyed normal residuals supply release and spin variation. They do not add a second location miss or alter the selected grip. The spin residual changes total rpm on the inferred axis. It does not prescribe the contact outcome.

At delivery, round release position and spin to four decimal places before integrating. Store those inputs in the physical flight alongside the measured launch and contact velocities. The swing and umpire read them back, including after a save. A deterministic 1,200-pitch check measured standard deviations of 4.05 cm across, 2.34 cm high, 4.02 cm extension and 77.07 rpm. These are finite-sample tests of this model.

## Balls, strikes and limits

The contact point matches [the field renderer](../packages/scene3d/src/field/strikeZone.ts) at z = −0.5 m. Advance the ball another 0.2841 m to the [2026 MLB ABS plane](https://baseballsavant.mlb.com/abs) at mid-plate. A 17-inch-wide rectangle extends from 27% to 53.5% of batter height. Use 183 cm when height is absent. Subtract the ball radius from the signed distance to the rectangle, using Euclidean distance at corners. Contact counts as a strike. Normalise the margin along the nearest edge or corner for the existing umpire model. The actual crossing determines correctness and the umpire's configured bias and error still determine the call.

This is an airborne model. As in the renderer, a very low target floors the contact centre at two radii. It does not predict pre-plate dirt bounces. No independent grip slip or sudden loss-of-control probability has been added. The public sample records locations but lacks the pitcher's intended target and grip failures. Inferring an extra mishap from extreme locations would also count some intentional pitches and existing command misses twice.

## Reproducing the checks

Run `yarn workspace @blipit/engine test --maxWorkers=1 --no-file-parallelism src/physics/pitchFlight3d.test.ts`. The [tests](../packages/engine/src/physics/pitchFlight3d.test.ts) use a separate 0.5 ms time march and a no-spin companion for each nominal pitch. In the initial run the contact error stayed below 0.32 mm and each movement component was within 0.64 in of the three-day calibration average. These are numerical and calibration checks on the same sample.

A controlled fixture aims 1,400 throws at the middle for each of three control ratings. It cycles pitch types, hands and batter heights with seed 73. Physical strikes numbered 983, 1,091 and 1,202 at control −20, 0 and +20. [The perfect umpire](realism-umpires.md) matched all 4,200 physical calls. The default eye disagreed on 109, 105 and 116. These rates apply only to this centre-target fixture. League rates also depend on pitch selection, target, count and which pitches the batter takes.
