# Baseball realism skills

Read the relevant local file directly if your agent does not discover repository skills. Each works independently. A single agent can follow the same steps and identify its own checks as self-review.

| Task                               | Start here                                                         | Bring back                                              |
| ---------------------------------- | ------------------------------------------------------------------ | ------------------------------------------------------- |
| Search public baseball sources     | [Research](../.agents/skills/blipit-realism-research/SKILL.md)     | Source, season, sample, limits and comparison           |
| Watch game or reference footage    | [Video review](../.agents/skills/blipit-video-review/SKILL.md)     | Source, time range, frame evidence and blind spots      |
| Model movement and contacts        | [Body physics](../.agents/skills/blipit-body-physics/SKILL.md)     | Inputs, units, forces, control cases and replay results |
| Call or change Rapier              | [Rapier physics](../.agents/skills/blipit-rapier-physics/SKILL.md) | Build, step rate, documented or measured, cost          |
| Correct a visible movement         | [Motion review](../.agents/skills/blipit-motion-review/SKILL.md)   | Matched angles, timed movement and a regression         |
| Challenge the result independently | [Realism audit](../.agents/skills/blipit-realism-audit/SKILL.md)   | Reproduction, severity, residual issues and retest      |

Any reviewer can use `blipit-realism-research` when a claim needs outside evidence. Ask a specific question, such as how often catchers throw out runners at second. Search the relevant season, identify the counted attempts and match the game logs to the same situations. A clip can illustrate one throw. A season rate needs counts of both successes and failures. If your environment lacks search, use available local sources and identify what still needs verification.

For a fielder coming out of a slide, watch one continuous shot from approach through release. Find the last point of support, first secure possession, closest approach of both hands and departure of the ball. Check that the throwing decision and the recorded movement agree. Review the next play for a jump back to the previous position.

Use a short scratch directory per task. Keep player saves and personal details out of evidence. Link timestamps for reference material and use self-generated game clips for deliverables. Follow [repository instructions](../AGENTS.md) for testing, temporary files and cleanup.
