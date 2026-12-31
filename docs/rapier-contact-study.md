# Baseball contacts after the first Rapier integration

Run `yarn check:rapier` from the repository root with Node 24. Both scripts run locally with the same Rapier JS 0.21.0 as the game. They import the baseball response, air model and throwing animation. The game still uses swept bat contact with a separate impact response. The scripts create isolated worlds and never write a save or change the broadcast.

## Ball and bat

Use SI units throughout. The [rules, 3.01](https://content.mlb.com/documents/2/2/4/305750224/2019_Official_Baseball_Rules_FINAL_.pdf#page=17) allow the 145 g, 36.8 mm radius ball. [Wood bat W](https://www.acs.psu.edu/drussell/Publications/NathanCrisco-SportsEng.pdf#page=2) informs the 880 g, 860 mm bat. A single barrel capsule, uniform sphere inertia, friction coefficients and a rigid grip approximation limit this comparison. The dynamic bat can recoil during impact.

- In a vacuum after 0.25 s, both signs of 300 and 500 rad/s ended near 94.25 rad/s in magnitude at 120 Hz. At 400 Hz the faster spin ended near 314.16. At 800 Hz both initial magnitudes survived within 0.06 rad/s. This loss occurs without aerodynamic torque. A 1 N·s tangential [impulse at the surface](https://rapier.rs/docs/user_guides/javascript/rigid_body_forces_and_impulses/) gave 6.897 m/s and 468.52 rad/s before stepping.
- Start at 1.85 m, 42 m/s, 22 °C. Replace the entire force every 1/800 s using the game's gravity, drag, wind and Magnus acceleration. At 0.4 s the backspin, zero spin and topspin trajectories reached 1.597, 1.089 and 0.581 m at ±250 rad/s. Reverse the crosswind and the side displacement reverses. Restoring a half-flight world snapshot reproduced position and both velocities exactly on the same host.
- Shift contact within a step. At 2,000 Hz a straight 38 m/s pitch against a 32 m/s swing left at 45.86 m/s with recoil and 63.64 m/s with a [kinematic bat](https://rapier.rs/docs/user_guides/javascript/rigid_body_type/). At 400 Hz some direct hits passed through. At 2,000 Hz a 0.34 rad glancing impact produced 24.0–33.2° and 277–464 rad/s compared with the game's 26.3° and 509 rad/s. Neither spin value has been independently validated against measured impact data.

## Wall, surface and glove

Normal impacts on the two wall thicknesses, grass and dirt matched their prescribed rebound speeds across 32 phases at 120, 400 and 2,000 Hz. These are controls for restitution. Angled hits, seams and wet surfaces need separate measurements.

For a flat translating glove the ball clears the edge by 3.2 mm. The [solver](https://rapier.rs/docs/user_guides/javascript/advanced_collision_detection/) still deflected it in 14 of 32 placements at 400 Hz and all 32 at 2,000 Hz. A separate sphere versus box sweep, checked against the circular cross-section at that edge, correctly separated 64 hits and 64 misses at ±0.5 and ±3.2 mm. Worst measured entry error was 3.2 µs. This only covers translation. A glove sweep must also handle rotation, closing fingers and a moving runner.

A pinned 9 × 9 [soft pocket](https://rapier.rs/docs/user_guides/javascript/soft_bodies/) indented 31–36 mm at 800 Hz on a central 38 m/s strike. The ball bounced out at 9.5–11.4 m/s. At 400 Hz the ball sometimes went through. Keep touch, control and release distinct. A solver impulse alone cannot establish a catch or tag.

## Throw and uniform

The right-handed `field_throw` release marker is 0.55 s. At 120 Hz a guided upper arm with a motorized [elbow joint](https://rapier.rs/docs/user_guides/javascript/joints/) missed the animated ball anchor by 17 mm, versus 154 mm with a torque-driven shoulder. The guided release still differed by 9.9° and lacked wrist action. Eight configurations repeated exactly on this machine. Animation is the comparison target here. Real throwing mechanics require separate measurements.

A 7 × 7 cloth patch followed a seam moving 40 mm each way. Peak hem lag was about 83 mm at 60, 120 and 240 Hz. The patch has no surface collider. A passing ball retained its forward speed. This isolates a possible visual effect from game results.

## Before adoption

Check converged contact times and angular momentum on rotating equipment, compare spin to measured data, and require visible possession before tags or catches. Verify repeated saves, worker and browser consistency, battery and frame costs on phones and a reduced-motion path for cosmetic cloth. These local measurements do not justify running a full 800 Hz world for every player.
