# Throws that came out of forces

Each file is one throw of a body with weight: hips, trunk, arm, palm, thumb and two fingers as Rapier bodies, turned by torques that a professional's joints can give. Only the push and friction of the fingers moved the ball. Nothing set its speed or its spin. How it is worked out, and what it costs: `_bmad-output/planning-artifacts/one-physics-world/the-throw.md` (the trial).

`fastball` and `curveball` are a three-quarter pitcher's, `overhand`, `sidearm` and `submarine` the fastballs of other forms. A form leans the trunk: the upper arm stays about square to it in every pitcher, so an upright trunk makes a sidearmer. Each was learned on its own, with the same strength.

`motion` is the movement and form that the forces were aimed along. In the game a pitcher keeps his own stance, windup and finish and takes only the arm slot from it.

The times are those of an average big league arm (Statcast: 94.7 mph for a fastball). The throw was worked out within 7% of that and then made quicker: with the square of the pace in strength every force grows alike, and only weight counts for less. A stronger or a tired pitcher throws it the same way (`pace`), and one who aims lower bends over his front foot (`bow`). `leavesHand` in the engine says how well both were checked.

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
