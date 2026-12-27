# Baseball realism skills

Read the relevant local file directly if your agent does not discover repository skills. Each works independently. A single agent can follow the same steps and identify its own checks as self-review.

| Task                               | Start here                                                       | Bring back                                              |
| ---------------------------------- | ---------------------------------------------------------------- | ------------------------------------------------------- |
| Watch game or reference footage    | [Video review](../.agents/skills/blipit-video-review/SKILL.md)   | Source, time range, frame evidence and blind spots      |
| Model movement and contacts        | [Body physics](../.agents/skills/blipit-body-physics/SKILL.md)   | Inputs, units, forces, control cases and replay results |
| Correct a visible movement         | [Motion review](../.agents/skills/blipit-motion-review/SKILL.md) | Matched angles, timed movement and a regression         |
| Challenge the result independently | [Realism audit](../.agents/skills/blipit-realism-audit/SKILL.md) | Reproduction, severity, residual issues and retest      |

For a fielder coming out of a slide, watch one continuous shot from approach through release. Find the last point of support, first secure possession, closest approach of both hands and departure of the ball. Check that the throwing decision and the recorded movement agree. Review the next play for a jump back to the previous position.

Use a short scratch directory per task. Keep player saves and personal details out of evidence. Link timestamps for reference material and use self-generated game clips for deliverables. Follow [repository instructions](../AGENTS.md) for testing, temporary files and cleanup.
