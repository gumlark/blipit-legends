# Story 10.1 — F8: Focus Indicator Audit

**Sprint:** Sprint 2  
**Epic:** F8 — Focus Indicator on Home Navigation  
**Status:** ready-for-dev  
**Owner:** Amelia (impl) → Sally (sign-off)  
**Effort:** S  
**WCAG:** 2.4.7 "Focus Visible" Level AA; 2.4.11 "Focus Not Obscured (Minimum)" Level AA (WCAG 2.2). The ring size below is our own rule, from 2.4.13 "Focus Appearance", which is Level AAA

---

## User Story

**As** a keyboard-only or power user navigating the app by tab,  
**I want** a clearly visible focus indicator on every interactive element,  
**so that** I always know which element is active and can navigate confidently.

---

## Background

The app currently uses `focus-visible`-only focus rings — these may miss keyboard users on older
browsers, and the ring styles may not be prominent enough (Winston: "Out of Sprint 1; reconsider
for Sprint 2 alongside F6 Tier 2"). Power users (P3, P5, P6) specifically flagged focus ring
quality as a productivity and accessibility concern.

Winston's Sprint 1 ruling: **deferred**. Sprint 2 candidate: **yes, alongside F6 Tier 2**.

---

## Acceptance Criteria

- [ ] All interactive elements (buttons, links, inputs, select, modal close buttons, save card actions) show a clearly visible focus ring when tabbed to
- [ ] Focus ring uses `:focus-visible` (not bare `:focus`) to avoid showing on mouse click
- [ ] Focus ring contrast meets our own rule: minimum 3:1 against adjacent colors, minimum area offset 2px, minimum perimeter
- [ ] Tab order is logical (document order, no tab traps except modals)
- [ ] Modal close button is reachable by keyboard; dialog can be dismissed with Escape
- [ ] E2E test: tab through home page key interactive elements; verify each receives visible focus
- [ ] No regression on existing visual snapshots (focus ring should not appear in non-focus screenshots)

---

## Files to Investigate

```bash
# Find existing focus styles
rg "focus\|focus-visible\|outline" src/ --files-with-matches | grep -v "\.snap$"
rg ":focus" src/shared/ src/features/ --files-with-matches
```

Likely:

- `src/shared/theme.ts` — may have a `focusRing` token
- Individual styled-components where `:focus` / `:focus-visible` is defined
- `src/index.scss` — any global focus reset

---

## Pre-PR Checklist

```bash
yarn lint
yarn typecheck
yarn typecheck:e2e
yarn test
yarn check:style-guide
# No snapshot regen expected (focus rings don't appear in idle screenshots)
# If snapshot diffs appear, review individually
```

---

## Notes

- If the fix is purely token-based (e.g., `outline: 2px solid ${theme.colors.primary.main};`),
  coordinate with Sally on the ring color choice — it must contrast against both the element
  background and the page background.
- Do not add `:focus` (without `-visible`) to elements that already handle mouse correctly.
- Modal tab-trap behavior: if a dialog is open, Tab should cycle within the dialog, not escape to
  the page behind it. Verify this for `InstructionsModal` and `SavesModal`.

---

## Routing

- Implementation: Amelia
- Sign-off: Sally (`bmad-agent-ux-designer`)
- Architectural CR: Winston (`bmad-agent-architect`) if focus ring affects design system tokens

## Implementation and UX handoff

Audited from master `ad8a5d5`. The current app uses a shared component package. Home already supplies a ring to descendants, but the same footer on other pages sits outside that rule. The shared dialog shell also has its own close style, while Saves and Help use separate native dialogs. Abandon Season already has a local rule for the opener. No token, tab order, script, mouse state or navigation change.

### Keyboard evidence

Standalone headless Chromium on Windows, reduced motion, 1280×800 dark preference and 320×659 light preference. Legends uses the same dark palette for both preferences. Tab probes checked computed outline width and offset and hit-tested the center against the top layer after browser scrolling. Center checks detect covered controls, not every partly clipped edge. A 2px solid outline with a 2px offset matches Home. The batting table uses 3px inset so its scroll container does not cut off the ring. The new gold (#ffcb66) against game (#061917), surface (#08221f) and selected team (#0c3430) gives 12.1:1, 11.1:1, 9.0:1. This samples flat backgrounds only.

| Screen                   | Finding and check                                                                                                                                                                                                                                                         |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Home                     | Header has deliberate inset rings. Install, league and exhibition actions, clubhouse and footer already had visible focus. Checked both widths.                                                                                                                           |
| Leagues and season setup | Hub actions, wizard choices and Next were visible. Shared footer links had a 1px browser outline. Rechecked at 320.                                                                                                                                                       |
| Abandon season           | Both confirmation choices fell back to 1px. At 320 both now have 2px. Shift+Tab and Escape returned to the opener without ending the season.                                                                                                                              |
| Season home              | Rename, play, watch, simulation and all eight standings rows reached in order. Footer fixed.                                                                                                                                                                              |
| Schedule                 | At 320, reached day navigation and game actions through the first day.                                                                                                                                                                                                    |
| Season team              | At 320, tabbed through the first 20 roster entries.                                                                                                                                                                                                                       |
| Saves and Manage Teams   | Empty screens had a thin default backup link and footer. Rechecked both at 320.                                                                                                                                                                                           |
| Team editor              | Name, abbreviation and city had 1px clearance. Increased to 2px. At 320 reached step selectors, preview options, fields, regenerate, cancel and next. Also checked Look and Players at desktop width. A 320px swatch check confirmed the visible sibling gets a 3px ring. |
| Career Stats             | Empty page at 320 uses the repaired footer. Populated batting table had 1px sortable headers. At 320 all eleven have inset rings and scroll horizontally into view.                                                                                                       |
| Player career            | Roster navigation and Game log had thin rings. Tabbed both ways at 320 through Next, season table, exhibitions and log. Retained dark ink on cream and inset the card ring.                                                                                               |
| Exhibition setup         | Count tip help link used the browser ring. Rechecked at 320.                                                                                                                                                                                                              |
| Game                     | Team tabs, stat modes and selectable batting rows used thin outlines. Tab and Shift+Tab covered both directions including scrolling.                                                                                                                                      |
| Saves dialog             | Save and Close lacked a strong ring. Existing save card actions had their own. Checked Save → Load → Save, then Close and Escape to the opener. On the populated Saves page Escape on delete confirmation restored Delete.                                                |
| Help dialog              | Close lacked a strong ring. Checked Tab into the frame and Shift+Tab back. Escape restored Help.                                                                                                                                                                          |

The new `e2e/tests/keyboard-focus.spec.ts` uses the existing season wizard and a saved game fixture. Its assertions ran in a standalone Chromium harness using the repository helpers at both widths. Setting the away tab back to a 1px auto outline made the assertion fail. The idle footer link had no outline. Native modal dialogs can hand focus to browser chrome at the boundary. Background controls did not receive focus. No scripted trap added.

Axe WCAG A/AA checks (through 2.2) returned no violations at 320 on Home, empty and populated Leagues, season setup and home, empty and populated Saves, Teams, editor name step, exhibition setup, empty and populated Career Stats, player career and the game. Also clear on the desktop game and populated Saves. Automated scans missed the original weak outlines.

### Remaining review

UX review pending. No Docker or personal browser used. Run the committed spec in the project container and the header and visual suites before merge. No snapshots regenerated. No screen reader, WebKit, real touch, 200% zoom, full Help article or offline test. The development server did not include the built Help site. Checks sampled controls, not every data state. Remaining cases include update notices, full editor rosters and validation, season player and finished game pages, playoffs, manager decisions, recovery, Credits and Contact. Practice and 3D are outside this story.
