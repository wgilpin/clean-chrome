# Phase 01 — Clean Chrome

**Goal:** Deliver the loadable `extension/` package with guarded wildcard/host matching, `chrome.storage.local` persistence (`www.google.com` seeded once), 2-click sweep preview, rule editing/removal, and instant "add this domain & close all".

## Scope

Builds the zero-build ES-module Chrome extension inside `extension/` (`manifest.json`, `matcher.js`, `store.js`, `popup.html`, `popup.css`, `popup.js`) and automated Node tests inside `test/`.

## Done criteria

- **DC-1** — `extension/manifest.json` declares Manifest V3 with only `tabs` and `storage` permissions and `popup.html` as `action.default_popup`, and all `extension/*.js` ES modules import cleanly with zero build step.
- **DC-2** — Running `node --test` executes all test suites and passes with zero errors.
- **DC-3** — First initialization seeds `www.google.com` in `chrome.storage.local` with `initialized: true`; subsequent loads when `initialized: true` has `rules: []` do not re-seed `www.google.com`.
- **DC-4** — Rule matching supports exact hosts, apex-inclusive subdomain wildcards (`*.telegraph.co.uk` matching both `telegraph.co.uk` and subdomains), and host + path globs, while save-time guardrails reject unsafe patterns (`*`, `*.*`, `*.com`, `*.co.uk`, `*google*`).
- **DC-5** — Opening the popup previews matching non-pinned `http:`/`https:` tabs in the current window (including named tab groups) checked by default, lets the user uncheck tabs with live button counts, closes only checked tabs, and handles empty states and refresh.
- **DC-6** — Clicking "Add `<host>` & close all" on an HTTP/HTTPS tab saves its exact host and closes all matching non-pinned current-window tabs immediately (disabled on non-HTTP pages), and the popup rules view supports adding, editing, and deleting any rule with guardrail validation.
- **DC-7** — Manual walkthrough: loading `extension/` unpacked in `chrome://extensions` sweeps checked tabs, adds/edits/removes wildcard rules, and executes "add this domain & close all" cleanly in Chrome.

## Not in this phase

- Multi-window sweeps, timer-based automatic closing, Google Docs ownership detection, accounts or cloud sync, and non-Chrome browsers.

## Epics

- [epic-01-sweep-core.md](epic-01-sweep-core.md) — Manifest, rule matcher & guardrails, seeded store, and 2-click sweep preview popup.
- [epic-02-rules-and-kill.md](epic-02-rules-and-kill.md) — Instant "add this domain & close all" action and inline kill-list rule editor.

## Risks

- **Mock vs. real Chrome runtime:** `node --test` exercises module logic and popup controller state using injectable `chrome` doubles; `DC-7` covers live Chrome MV3 verification.
- **Two-label public suffix wildcards:** `matcher.js` must reject patterns like `*.co.uk` and `*.com.au` rather than counting dots naively.
