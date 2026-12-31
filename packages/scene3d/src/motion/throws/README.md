# Throws that came out of forces

Each file is one throw of a body with weight: hips, trunk, arm, palm, thumb and two fingers as Rapier bodies, turned by torques that a professional's joints can give. Only the push and friction of the fingers moved the ball. Nothing set its speed or its spin, and no joint goes farther than a real one can, also after the ball is gone. The drawn arm is a little longer than the thrower's, so before the arm comes forward the hand and its ball turn a few degrees with the drawn forearm, and the wrist stays bent as his was. How it is worked out, and what it costs: `_bmad-output/planning-artifacts/one-physics-world/the-throw.md` (the trial).

The name says from which arm slot and which pitch: seven pitches from four slots. A form leans the trunk: the upper arm stays about square to it in every pitcher, so an upright trunk makes a sidearmer. Each was learned on its own, how he holds the ball too, with the same strength. The other slots started from the three-quarter pitch.

All pitches of a form come out of the same windup, so nobody can tell them apart early. How a pitch moves was never set: a sinker runs and a slider goes the other way because of where the fingers lie. He learned toward the spin that the majors give each pitch, and kept what the fingers could really do.

`motion` is the movement and form that the forces were aimed along. In the game a pitcher takes the arm slot and the recorded delivery (`style`) from it, and keeps his own kick, turn and finish. With another delivery the hips are 24 cm away from the throw's, and pull the planted front foot off the ground.

The times are those of an average big league arm (Statcast: 94.7 mph for a fastball, 93.8 sinker, 89.9 cutter, 85.6 slider, 79.6 curveball, 85.7 changeup, 86.5 splitter; 3% less from the side and 7% less from below). The throw was worked out within about 12% of that and then made quicker: with the square of the pace in strength every force grows alike, and only weight counts for less. A stronger or a tired pitcher throws it the same way (`pace`), and one who aims lower bends over his front foot (`bow`). Each file is also bent by up to a few degrees over the front foot, so that it comes through the middle of the zone before anybody aims it. `leavesHand` in the engine says how well both were checked.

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
