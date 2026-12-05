# Test plan — Phase 01 Clean Chrome

## Coverage

| Done criterion | Proved by | Kind |
|---|---|---|
| DC-1 | `test/manifest.test.mjs` (validates `extension/manifest.json` MV3 shape, `tabs`/`storage` permissions only, popup asset existence, and clean ESM imports) | automated |
| DC-2 | `node --test` running all `test/*.test.mjs` specs cleanly | automated |
| DC-3 | `test/store.test.mjs` (first-run `www.google.com` seeding vs. non-resurrection when `initialized: true` has empty rules, plus add/update/remove persistence) | automated |
| DC-4 | `test/matcher.test.mjs` (exact hosts, apex-inclusive `*.telegraph.co.uk`, path globs, pinned/internal exclusions, tab-group inclusion, and guardrail rejections for `*`, `*.*`, `*.com`, `*.co.uk`, `*google*`) | automated |
| DC-5 | `test/popup.test.mjs` (preview controller renders checked matches + live count, uncheck updates count, empty state, and selective tab removal + refresh) | automated |
| DC-6 | `test/popup.test.mjs` (exact-host "add & close all", non-HTTP active tab disabled state, and rule editor add/edit/delete with guardrail error reporting) | automated |
| DC-7 | Manual Chrome walkthrough: load `extension/` in `chrome://extensions`, open pinned + grouped + ungrouped `www.google.com` tabs and a `docs.google.com` tab, preview & uncheck one, sweep, add `*.telegraph.co.uk` in rules, and test "Add `docs.google.com` & close all" | manual |

## Gaps

None.

## How to run

```sh
node --test
```

## Test data

- In-memory `chrome.storage.local` mock double (`get`/`set`) for store and popup controller tests.
- Synthetic tab fixtures covering ungrouped `https://www.google.com/search?q=test`, grouped tabs (`groupId >= 0`), pinned tabs (`pinned: true`), `https://telegraph.co.uk`, `https://www.telegraph.co.uk/news/1`, `https://docs.google.com/document/d/1`, and `chrome://extensions`.
