# Sun, wind and the ballpark

The simulated sky supplies the daylight direction used by the renderer, hitter and fielders. A game with no sun direction has no glare. Night lights do not count as the sun. In a sunset game the picture gets darker inning by inning, while the glare stays as it was at the first pitch. The existing day and sunset presets are off the hitter’s direct line to the mound. A park with a different orientation can supply a different vector.

For a low pitch out of the sun the hitter loses part of the late location correction. For an airborne catch, the last two looks at the ball 100 and 200 ms earlier can reduce the effective reach and height of the glove by at most one ball diameter. A visible ball outside the cone receives no penalty. The umpire's zone, ball flight and running speeds stay the same. The model interpolates between 12 and 18 degrees. Gray and Wilkins studied those angles in [Lost in the Lights](https://www.researchgate.net/publication/281435866_Lost_in_the_Lights_The_Effects_of_Glare_on_Catching_Performance). The response curve and magnitude are design assumptions. We have no measurement of individual visual acuity or proof of an MLB miss rate.

## Controlled flight checks

Hold the launch at 44.98 m/s (100.6 mph), 23.4° elevation, 2.93° spray and [212.44, −227.54, 191.70] rad/s. Set the fence to 210 m so the ball can land. These are model outputs for one launch, rounded for comparison.

| Conditions            | First landing | Flight time |
| --------------------- | ------------: | ----------: |
| 10 mph in from center |      366.0 ft |      5.04 s |
| Calm, 22.2 °C         |      396.0 ft |      4.88 s |
| 10 mph out to center  |      420.1 ft |      4.72 s |

The two crosswinds moved the first hop to x = 25.13 and 39.27 m, compared with 32.52 m in calm air. A zero-spin control traveled 313.8 ft. Calm 5 and 35 °C controls traveled 387.7 and 401.5 ft. The fence tests replay identical launches across wall distances and heights. The path can clear a short wall, rebound off a taller one or land first. A ball that bounces in play and clears the fence earns two bases.

A 60 m throw at 34 m/s took 1.80 s in calm air, 1.839 s into an 8 m/s headwind and 1.766 s downwind, with about 0.675 m of drift under either crosswind. Throws use an approximate vertical arc and differential drag. The air model uses temperature at sea level and wind relative to motion. It does not resolve airflow around stands, rain, turf moisture, humidity or altitude. Stadium effects come from geometry and supplied conditions. No blanket batting bonus is applied.
