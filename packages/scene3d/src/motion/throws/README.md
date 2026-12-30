# Throws that came out of forces

Each file is one throw of a body with weight: hips, trunk, arm, palm, thumb and two fingers as Rapier bodies, turned by torques that a professional's joints can give. Only the push and friction of the fingers moved the ball. Nothing set its speed or its spin. How it is worked out, and what it costs: `_bmad-output/planning-artifacts/one-physics-world/the-throw.md` (the trial).

`motion` is the pitcher's own movement and form before and after, which the forces were aimed along. A pitcher who throws this pitch uses that form for it.

A row holds one moment, every `every` seconds from `from`, counted from letting go. Everything is a right-hander's, in the actor's own frame for the reference athlete:

| Numbers | What                                                            |
| ------- | --------------------------------------------------------------- |
| 3       | Middle of the hips                                              |
| 4       | How the hips are turned (quaternion)                            |
| 4       | How the chest is turned                                         |
| 3       | Wrist                                                           |
| 4       | Hand: x across it, y out of the palm, z to the fingertips       |
| 3       | The way the elbow points                                        |
| 2       | How far first and middle finger have straightened from the grip |
| 3       | Ball                                                            |
| 4       | How the ball is turned                                          |

`release` is how the ball leaves the hand. `FORCED_THROWS` in the engine holds the same numbers, and a test compares them.
