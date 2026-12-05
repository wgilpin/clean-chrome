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

---

## Build note — 2026-12-05

**Result:** green

### Tasks done

- Slice 1: Created MV3 `extension/manifest.json`, `extension/popup.html`, `extension/popup.css`, and initial ES2022 module exports (`extension/matcher.js`, `extension/store.js`, `extension/popup.js`) with zero dependencies and zero build step.
- Slice 2: Implemented `extension/store.js` (`loadKillList`, `saveKillList`, `addRule`, `updateRule`, `removeRule`) with first-run `www.google.com` seeding, `initialized: true` preservation on empty rule lists, and save-time validation.
- Slice 3: Implemented `validatePattern` in `extension/matcher.js` for trimmed lowercase normalization, scheme/wildcard-placement checks, and single- and two-label public suffix guardrails (`*`, `*.*`, `*.com`, `*.co.uk`, `*.com.au`, `*google*`).
- Slice 4: Implemented `matchTabs` in `extension/matcher.js` using non-regex glob matching for exact hosts, apex-inclusive `*.domain` wildcards, and `host/path*` globs across ungrouped and grouped non-pinned HTTP/HTTPS tabs.
- Slice 5: Implemented `createPopupController` and `formatCloseLabel` in `extension/popup.js` for `{ currentWindow: true }` preview, default-checked toggles, live `Close N tabs` / `Close 1 tab` count and zero-selection disabled state, stale-tab-tolerant `tabs.remove` + refresh, and empty state rendering.

### Tests added

- `test/manifest.test.mjs`
  - `declares MV3 with tabs and storage permissions only and popup.html as default_popup`
  - `includes required popup assets and clean ES module imports`
- `test/store.test.mjs`
  - `seeds www.google.com once when chrome.storage.local is empty`
  - `preserves empty rules when initialized is already true`
  - `persists add, update, and remove rule operations without resurrecting defaults`
  - `rejects guardrail-violating patterns in addRule and updateRule without mutating storage`
- `test/matcher.test.mjs`
  - `normalizes trimmed lowercase valid patterns`
  - `rejects overly broad patterns, public suffixes, schemes, empty inputs, and invalid wildcards`
  - `matches ungrouped and grouped non-pinned HTTP/HTTPS tabs while excluding pinned and internal tabs`
  - `matches host + path globs without matching siblings or duplicating multi-rule hits`
- `test/popup.test.mjs`
  - `defaults all matched current-window tabs to checked with singular/plural close label`
  - `updates count to singular, disables button at 0, and closes only checked tab IDs then refreshes`
  - `renders empty state when zero tabs match and tolerates stale tab removal errors`
  - `renders empty state immediately when initial window has zero matches and singular label for 1 match`

### Suite result

- Command: `node --test`
- Summary: `tests 14 | suites 5 | pass 14 | fail 0 | cancelled 0 | skipped 0 | todo 0`

### Deviations from the plan

- Wired `validatePattern` directly into `store.js` (`addRule` and `updateRule`) in addition to exposing it from `matcher.js` so save-time guardrails hold at the storage boundary even before Epic 02 adds the rule editor UI.
- Used explicit `validatePattern` rejection for wildcard subdomains combined with path globs (`*.domain/path*`) to keep matching strictly aligned with the three documented pattern shapes in `architecture.md`.

### Follow-ups

- Epic 02: Add the instant "Add `<host>` & close all" action and inline rule editor UI in `popup.html`/`popup.css`/`popup.js`.

### Tooling / Invariant candidates

None.

---

## Review — 2026-12-05

**Verdict:** pass

### Acceptance criteria

| AC | Met | Proved by |
|---|---|---|
| AC-1 | yes | `test/manifest.test.mjs` (`declares MV3 with tabs and storage permissions only and popup.html as default_popup`, `includes required popup assets and clean ES module imports`) |
| AC-2 | yes | `test/store.test.mjs` (`seeds www.google.com once when chrome.storage.local is empty`, `preserves empty rules when initialized is already true`) |
| AC-3 | yes | `test/matcher.test.mjs` (`matches ungrouped and grouped non-pinned HTTP/HTTPS tabs while excluding pinned and internal tabs`, `matches host + path globs without matching siblings or duplicating multi-rule hits`) |
| AC-4 | yes | `test/matcher.test.mjs` (`normalizes trimmed lowercase valid patterns`, `rejects overly broad patterns, public suffixes, schemes, empty inputs, and invalid wildcards`) |
| AC-5 | yes | `test/popup.test.mjs` (`defaults all matched current-window tabs to checked with singular/plural close label`, `updates count to singular, disables button at 0, and closes only checked tab IDs then refreshes`, `renders empty state when zero tabs match and tolerates stale tab removal errors`, `renders empty state immediately when initial window has zero matches and singular label for 1 match`) |

### Drift

None.

### Findings

None.

### Follow-ups

None.
