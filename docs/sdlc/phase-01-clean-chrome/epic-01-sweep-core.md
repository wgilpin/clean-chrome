# Epic 01 — Sweep core

**Phase:** 01 Clean Chrome
**Goal:** Build the loadable MV3 extension shell, guarded wildcard/host matcher, seeded storage wrapper, and 2-click sweep preview popup.
**Done criteria covered:** DC-1, DC-2, DC-3, DC-4, DC-5

## Behaviour

Loading `extension/` in Chrome gives a working extension icon that opens a popup previewing all matching non-pinned `http:`/`https:` tabs in the current window (including tabs inside named tab groups), seeded once on install with `www.google.com`. The user can uncheck any tab they want to keep, see the close count update live, and click to close only the checked tabs and refresh the preview.

## Acceptance criteria

- **AC-1** — Given `extension/manifest.json`, when inspected, then it declares `manifest_version: 3`, permissions `["tabs", "storage"]` (no host permissions or content scripts), and `action.default_popup: "popup.html"`.
- **AC-2** — Given an empty `chrome.storage.local`, when `loadKillList` runs, then it persists `{ schemaVersion: 1, initialized: true, rules: [...] }` containing `www.google.com`; given `{ schemaVersion: 1, initialized: true, rules: [] }`, when `loadKillList` runs again, then `rules` stays `[]`.
- **AC-3** — Given open tabs in the current window, when `matchTabs` evaluates exact host `www.google.com`, apex-inclusive wildcard `*.telegraph.co.uk`, and path glob `docs.google.com/document/*`, then it matches ungrouped and grouped (`groupId >= 0`) non-pinned HTTP/HTTPS tabs (including apex `telegraph.co.uk` for `*.telegraph.co.uk`), while excluding pinned tabs, `chrome://` URLs, and non-matching hosts/paths.
- **AC-4** — Given candidate rule inputs, when `validatePattern` runs, then it normalizes trimmed lowercase patterns and rejects `*`, `*.*`, `*.com`, `*.co.uk`, `*.com.au`, `*google*`, empty strings, and patterns with schemes (`https://`) or invalid wildcard placement with a clear error message.
- **AC-5** — Given matched tabs in the popup controller, when initialized, then all matched tabs default to checked with `Close N tabs` (`Close 1 tab` when 1), unchecking updates the count and disables the button at 0, confirming calls `tabs.remove` only with checked tab IDs in `{ currentWindow: true }` scope and refreshes, and zero matches render an empty-state message.

## Tests

- `test/manifest.test.mjs` — Validates `extension/manifest.json`, required popup files, and ESM module imports (covers AC-1, DC-1).
- `test/store.test.mjs` — Validates initial `www.google.com` seeding, `initialized: true` preservation on empty rules, and rule CRUD persistence (covers AC-2, DC-3).
- `test/matcher.test.mjs` — Validates exact host, apex-inclusive subdomain wildcards, path globs, pinned/internal exclusions, tab-group inclusion, and guardrail errors (covers AC-3, AC-4, DC-4).
- `test/popup.test.mjs` — Validates sweep preview initialization, uncheck count updates, disabled zero state, selective close IDs, empty state, and refresh using a lightweight DOM/controller harness (covers AC-5, DC-5).

## Files

- `extension/manifest.json`
- `extension/matcher.js`
- `extension/store.js`
- `extension/popup.html`
- `extension/popup.css`
- `extension/popup.js`
- `test/manifest.test.mjs`
- `test/store.test.mjs`
- `test/matcher.test.mjs`
- `test/popup.test.mjs`

## Out of scope

- Instant "add this domain to the kill list and close all" button and the inline rules add/edit/delete UI (Epic 02).

## Notes

- Keep zero npm dependencies and zero build step (`node --test` must run cleanly out of the box on Node 26).
- Structure `popup.js` with pure/injectable state and renderer helpers (guarded `if (typeof document !== 'undefined')` auto-boot) so `test/popup.test.mjs` can exercise the popup state transitions directly in `node --test` without `jsdom`.
- Tolerate missing/already-closed tab errors gracefully when calling `chrome.tabs.remove`.
