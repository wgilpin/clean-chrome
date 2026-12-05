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
