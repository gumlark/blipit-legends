# Story 18.68 · A batting practice drill on Next

This is a voluntary, session-only trial under [18.68](../planning-artifacts/epics.md#story-1868-batters-swing-with-their-own-strength). The player can try one middle swing recorded from the offline body simulation. The full strength model, corner trials and approval for games remain in [#880](https://github.com/gumlark/blipit-legends/pull/880). The contour experiment comes from [#1020](https://github.com/gumlark/blipit-legends/pull/1020).

## What the player can try

- Leave the normal batting setup unchanged until the player chooses Experimental swing. Start with an empty session and leave previous practice progress untouched. Make the active mode and a failed download clear on phones.
- Use the same recorded middle body motion for both sides of the plate. Use the batter's aim, loft and timing for full cuts. Test the moving ball against that stroke using the tapered bat, including the cupped end, and solve a real impact in Rapier. A miss remains a miss.
- Keep ordinary games, saves, skipped games, pitching practice and standard batting practice on their usual paths. A missing optional recording leaves standard practice available. Load the recording only on request. Keep fitting offline.
- A single recording cannot model strength differences between players. No rejected corner path enters this drill. Do not extend results to the league or use this for balance calibration.

## Verification

Check both hands, early and late misses, a real hit, projected and actual contact positions, grip and bat dimensions across body sizes, and unchanged default behavior. Check the setup, retry, input, exit and restored progress. Separately inspect chest and pelvis tilt, feet, visible body and armature. Verify touch layout on the preview and record any limits of the browser check. Physical phone timing and both new corner films still require review before the complete story can ship.
