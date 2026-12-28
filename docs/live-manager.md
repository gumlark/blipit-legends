# Live manager decisions

**Proposal for review.** Keep automatic questions on by default. Let managers call a play between pitches without waiting for a question.

## Paused draft checkpoint

This work is parked for the realism review. The protected [layout preview](../public/broadcast/manager-preview.html) at 2d0da7227 has queued signs and independent cancellation. The game does **not** mount the new panel or the Other calls entry yet. Do not mark the PR ready or merge it. Keep the prototype on this draft until review, then remove it before merge.

- Engine calls and the session adapter are present. Nine engine cases passed. The app run passed 64 of 67 focused cases, including the adapter, timer, panel and tuning. The three synthetic keyboard failures were addressed in the test environment. All 34 cases in the focused rerun passed, including keyboard and the 1.4 season fixture read with its original Git line endings. Verify keyboard, focus and coverage in a real browser before shipping shortcuts.
- Connect ManagerGame to Classic and BroadcastOverlay. Route Hold to the scheduler without touching the user pause. Keep DecisionPanel mounted while covered and restore the original question, exact clock and opener. Surface Other calls directly on the question at 390 px. Keep the same controls in embedded and fullscreen TV and Radio. Prevent stale input during play and replay.
- Verify the intended Alt+Shift+M and Alt+Shift+H commands, nested Escape, setup restrictions, no defensive shift in controls, existing save continuity and first-base coach follow-up. Check cancellation and pitcher rules before expanding the call set. Update the older shared manager scenarios and help pages.
- Reproduce the steal prompt in a fresh exhibition with the stock Lakewood and Riverside teams, managing Away, Day, Balanced, 72% threshold, seed `h` (17). Expect a single then a 74% steal offer. The stock prompt has been independently reproduced. The new integrated route and its E2E scenarios remain unverified.
- Rerun lint, types, unit and production builds, then the repository browser suites for controls, saves, touch, keyboard, axe, contrast, zoom, screen readers, reduced motion, offline use, errors and performance. Limit evidence to one normal-speed clip and a few phone and desktop frames. Prototype verification covered taps at 320 and 390 and keyboard at 1360. It did not exercise the live app.

## Try the layout

Open [the interactive preview](../public/broadcast/manager-preview.html) from a local checkout. The picture comes from the game. Try Hold and Resume to compare a live translucent panel with an explicit hold. Timed questions and confirmation steps keep their own holds. This standalone file is for the protected preview and comes out before merge. The controls use disposable example data and a frozen clock.

- Try Batting with Lee on first. Send him, then hold him and check when a bunt is available.
- Switch to Fielding with the bases loaded. Check the remaining pitcher obligation and cancel the walk that would end the game.
- Choose Question waiting, open Other calls, then press Escape. The question keeps its 6.2 seconds and focus returns to the same control.
- Choose Play in progress. The controls should wait for the current play to finish.

The example omits simulation, persistence and notifications. A live panel must read the presented game, recheck every choice at dispatch and release its hold without changing the manager's own pause.

## Opening Manager

Use the existing **Manager** button in the broadcast controls, including fullscreen, radio, seats and player views. In Classic, put it beside Pause, before speed and sound. Keep it available when paused. Changing cameras never changes who manages. Tapping the picture reveals hidden controls without making a choice.

Open one panel with **Live calls** first, then **Lineup** and **Settings**. Keep the team, batting or fielding role, inning, score, outs, count and occupied bases in view. Show the current sign and how long it lasts. Here is one possible view with a runner on first.

```text
Manager                      Close
Live calls    Lineup    Settings
Visitors batting     Top 7    2–2
1 out    1–1    Lee on first
Live    [Hold]
[Steal second with Lee · 72%]
[Bunt]            [Take]
[Swing at a good pitch]     [Short swing]
```

The engine supplies available calls and reasons from the current position. Prompt thresholds govern automatic suggestions. Show a legal steal even below the prompt threshold. Respect disabled tactics and explain how to enable them in Settings. Avoid empty lists with a short reason such as “No runners on base.”

Mark each chosen sign with a check, a contrasting border and fill, pressed state and a persistent text summary. Cancel the runner or hitting sign independently. Keep selections when switching sections. Bunt and steal cannot be queued together. Clear expired signs and distinguish queued calls from completed changes.

## What a call does

| Role     | Choice                             | Effect and limit                                                                                                                                                                                |
| -------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Batting  | Take, Green light, Protect, Normal | One pitch for this batter. Green light encourages a swing. Protect favors contact. Normal clears the batting sign.                                                                              |
| Batting  | Bunt                               | Start with fewer than two strikes. Keep it until the ball is in play, two strikes, the batter changes or the manager cancels. Do not combine with a steal.                                      |
| Batting  | Steal or Hold                      | Name the runner, open destination and estimated chance. Allow first to second or second to third. Retry after a foul if still legal. Hold cancels the attempt. Recheck after a pitching change. |
| Batting  | Batting style                      | Apply to this plate appearance only. Keep the team's longer-term strategy in Settings.                                                                                                          |
| Batting  | Pinch hit or pinch run             | Choose the current hitter or a named runner and an eligible bench player. The replacement inherits the lineup slot and count or base. Clear signs tied to the departing player.                 |
| Fielding | Intentional walk                   | Name the batter and show forced advances before awarding first. With bases loaded, warn “This scores a run” and flag a game-ending run.                                                         |
| Fielding | Change pitcher or replace fielder  | Show position, eligible replacements, workload and rest. Respect bullpen roles, lineup and designated hitter rules. A removed player cannot reenter.                                            |

Do not offer defensive shifts. Apply a reversible sign with one deliberate press. Show the active choice until it expires or the manager cancels it. For a walk or substitution, show the consequence and names, then **Cancel** and a specific action such as **Send Lee in for Park**. Never let the opening tap confirm. The engine rechecks eligibility on confirmation. If a player is no longer available, keep play held, explain why and ask for a new choice.

## What happens in each state

| State                                     | Proposed behavior                                                                                                                                                                                                                                                                      |
| ----------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exhibition or managed league game         | Allow team choice in exhibitions. Lock league managers to their club. Changing sides clears unconfirmed choices and checks the new role.                                                                                                                                               |
| Manager Mode off or spectator             | The AI manages until an eligible player opts in through Settings. League spectators get Simulation and AI settings only. No takeover, manual commands or decision alerts.                                                                                                              |
| Live between pitches                      | Opening Manager keeps play live. Hold stops the next pitch until Resume or close. A confirmation or question keeps its own hold. Neither changes a pause chosen by the user.                                                                                                           |
| Play underway                             | Let this play finish. Show “After this play” with Cancel and, when available, Skip play. If paused mid-play, offer to finish just this play. Recompute calls after the result. Never reveal or change an unseen outcome.                                                               |
| Already paused                            | Keep the user's pause after applying or cancelling. A temporary hold must never resume a paused game.                                                                                                                                                                                  |
| Automatic question                        | Default to 10 seconds. Offer untimed questions in Settings. Pause and **Other calls** freeze the clock. **Back to question** restores the exact remaining time. Skip or timeout adds no new sign.                                                                                      |
| Question meets another call               | Give a new question priority when play settles. A matching answer resolves it once. Cancel returns to the question. Recheck it after another change. Restore a still-valid question with its remaining time. Retire an invalid one without recording a skip.                           |
| Help, hidden tab or covered question      | Stop the timer while unreadable. Keep an explicit hold even if radio or picture-in-picture normally continues. Restore only after the question is visible again.                                                                                                                       |
| Another browser tab or stale notification | Check game, revision, team, pitch, question ID and relevant player IDs for every action, including timeout. First valid action wins. Refresh on conflict. Expired alerts can open the live game only.                                                                                  |
| Offline, save failure or reload           | Keep calls local. Record accepted decisions once. If storage fails, distinguish “Call applied” from “Game not saved” and retry only the save. Restore committed signs and valid questions from a save, preserving past results. Discard unconfirmed selections and obsolete questions. |
| Replay, introductions or final            | Return from automatic replay to live before choosing. Manual review and highlights require returning to live. Pregame allows setup only. At final, clear holds, timers and alerts. Keep results read-only.                                                                             |

## Fit and access

- Size to the broadcast stage. At 320 and 390 pixels, use one sheet below the score, inside the fullscreen element. Classic uses its bottom sheet above the log. At 768, 1024 and 1440, cap the right panel at 380 pixels or 48% of stage width, whichever is smaller.
- At 430 pixels high or less on wide stages, use up to 44% width at right. Keep the score and captions clear. On tiny stages where transport disappears, put Other calls and Pause inside the question. At 200% text, stack actions and wrap labels. Keep Close reachable, respect safe areas and scroll the body vertically.
- Give one controller ownership of focus, timeout, chime and announcement across views. Honor alert mute. Focus the panel heading on request and Cancel on confirmation. Never pull focus out of another dialog. Escape backs out one level without skipping. Return focus to the question or opener. Support Tab, arrow keys within tabs, Home, End, Enter and Space.
- Follow [Windows and buttons](windows-and-buttons.md) and the [style guide](style-guide.md). Use 44-pixel targets, 8-pixel gaps, visible focus, 4.5 to 1 contrast for ordinary text and 3 to 1 for controls. Announce a changed result once, without reading every tick. Pair sounds and colors with text. Honor reduced motion.

## Before shipping

1. Test every row with seeded games. Compare Classic and broadcast outcomes. Opening, holding and cancelling must never dispatch a pitch or consume a random draw. Live play advances independently unless held. Race a notification, timeout and double tap. Verify one result across save, reload, offline recovery and competing tabs.
2. Check embedded and fullscreen views at 320 with double text, 390, 768, 1024, 1440 and short landscape, including a 280-pixel-high stage. Test touch, keyboard, screen reader and captions. Run axe. Confirm no hidden timeout, trapped focus, sideways scrolling or lost camera position.
3. Extend the [manager scenarios](../e2e/tests/broadcast-manager.spec.ts) and [decision comparisons](../e2e/tests/broadcast-manager-decisions.spec.ts). Record seeds, viewport, actions and results before enabling the feature.
