# Epic 02 — Rules and kill

**Phase:** 01 Clean Chrome
**Goal:** Add the instant "add this domain & close all" active-tab action and the inline kill-list editor in the popup.
**Done criteria covered:** DC-6, DC-7

## Behaviour

From the popup on any HTTP/HTTPS tab, the user sees a primary quick action naming the active tab's exact host (e.g., `Add docs.google.com & close all`) that saves that exact host rule and immediately closes all matching non-pinned tabs in the current window (and disables cleanly on `chrome://` or non-HTTP tabs). A rules section in the same popup lets the user view every rule, add custom wildcard or path patterns with guardrail feedback, edit an existing rule, and delete any rule—including defaults like `www.google.com`.

## Acceptance criteria

- **AC-1** — Given an active tab on `https://docs.google.com/document/d/123` and another open `docs.google.com` tab plus a pinned `docs.google.com` tab in the current window, when the user triggers "Add `docs.google.com` & close all", then exact host `docs.google.com` is saved to storage (not `*.google.com`), the two non-pinned `docs.google.com` tabs are passed to `chrome.tabs.remove`, the pinned tab is untouched, and the preview refreshes.
- **AC-2** — Given an active tab on `chrome://extensions` or `about:blank`, when the popup initializes, then the "add this domain & close all" button is disabled with a clear non-web-page label and cannot add a rule.
- **AC-3** — Given the rules editor in the popup, when the user adds `*.telegraph.co.uk` (or edits an existing rule), then `validatePattern` validates and saves it, refreshes the sweep preview immediately, and shows an inline error without saving when given an unsafe pattern like `*.co.uk` or `*`.
- **AC-4** — Given existing rules including `www.google.com`, when the user deletes a rule, then it is removed from `chrome.storage.local` immediately, is not resurrected on reload, and the sweep preview updates to match the remaining rules.

## Tests

- `test/popup.test.mjs` — Extends popup controller/UI tests to verify "Add `<host>` & close all" exact-host saving + immediate current-window non-pinned closing, disabled state on `chrome://`, inline rule add/edit/delete with guardrail errors, and immediate preview refresh (covers AC-1, AC-2, AC-3, AC-4, DC-6).
- Manual walkthrough (`DC-7` in `test-plan.md`) verifies live Chrome extension behavior.

## Files

- `extension/popup.html`
- `extension/popup.css`
- `extension/popup.js`
- `extension/store.js`
- `test/popup.test.mjs`
- `test/store.test.mjs`

## Out of scope

- Multi-window sweeps, timer-based closing, Google Docs ownership detection, and browser sync.

## Notes

- Deduplicate rules case-insensitively on add/edit/quick-kill so clicking "Add `docs.google.com` & close all" when `docs.google.com` is already saved still closes all matching tabs without creating duplicate rule entries.
- Strip leading/trailing whitespace and optional `http://`/`https://`? Keep validation strict or normalize cleanly—follow `matcher.js` validation rules from Epic 01 consistently.

---

## Build note — 2026-12-05

**Result:** green

### Tasks done

- Added case-insensitive rule deduplication to `addRule` and `updateRule` in `extension/store.js`.
- Added active-tab exact-host detection (`extractActiveHost`), "Add `<host>` & close all" quick-kill (`quickKillActiveHost`), and non-web-page disabled state in `extension/popup.js`, `extension/popup.html`, and `extension/popup.css`.
- Added the inline rules editor (view, add, inline edit/save/cancel, guardrail inline error display, and immediate sweep preview refresh) in `extension/popup.js`, `extension/popup.html`, and `extension/popup.css`.
- Added rule deletion (`deleteRule`) with immediate `chrome.storage.local` persistence, non-resurrection on reload, and preview refresh.

### Tests added

- `test/store.test.mjs`:
  - `deduplicates rules case-insensitively on addRule and updateRule`
- `test/popup.test.mjs`:
  - `AC-1: saves exact active host, closes all non-pinned matching tabs, leaves pinned untouched, and refreshes preview`
  - `AC-2: disables quick-kill with a clear non-web-page label on chrome:// and about:blank and cannot add a rule`
  - `adds *.telegraph.co.uk via rules form, refreshes preview immediately, and shows inline error without saving on unsafe patterns`
  - `edits an existing rule inline, refreshes preview immediately, and rejects unsafe edits inline without saving`
  - `removes a deleted rule including www.google.com immediately, updates preview, and does not resurrect on reload`

### Suite result

`node --test` -> `tests 20 | suites 8 | pass 20 | fail 0 | cancelled 0 | skipped 0 | todo 0`

### Deviations from the plan

- Kept `validatePattern` strict (rejecting `http://`/`https://` schemes with an inline error) rather than auto-stripping schemes, preserving Epic 01 `test/matcher.test.mjs` behavior as suggested in the epic notes.
- Updated `extension/popup.css` `.preview-section` `max-height` from `360px` to `220px` and `body` `max-height` from `520px` to `580px` so the quick-kill button, preview list, and inline rules editor fit together inside Chrome's popup viewport.

### Follow-ups

- Manual Chrome walkthrough (`DC-7` in `test-plan.md`) in a live browser session.

### Tooling / Invariant candidates

None.

---

## Review — 2026-12-05

**Verdict:** pass

### Acceptance criteria

| AC | Met | Proved by |
|---|---|---|
| AC-1 | yes | `test/popup.test.mjs` (`AC-1: saves exact active host, closes all non-pinned matching tabs, leaves pinned untouched, and refreshes preview`) |
| AC-2 | yes | `test/popup.test.mjs` (`AC-2: disables quick-kill with a clear non-web-page label on chrome:// and about:blank and cannot add a rule`) |
| AC-3 | yes | `test/popup.test.mjs` (`adds *.telegraph.co.uk via rules form, refreshes preview immediately, and shows inline error without saving on unsafe patterns`, `edits an existing rule inline, refreshes preview immediately, and rejects unsafe edits inline without saving`) |
| AC-4 | yes | `test/popup.test.mjs` (`removes a deleted rule including www.google.com immediately, updates preview, and does not resurrect on reload`) |

### Drift

None.

### Findings

None.

### Follow-ups

None.
