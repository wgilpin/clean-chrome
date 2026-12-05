# Architecture — Clean Chrome

## Goals

- Deliver a trustworthy 2-click sweep preview (current Chrome window, including named tab groups, excluding pinned tabs) and an instant "add this domain to the kill list and close all" action.
- Keep wildcard and host rule matching deterministic, guarded against broad footguns, and testable with zero third-party dependencies.
- Maintain a minimal permission footprint: local-only operation with no network calls, accounts, or page content scripts.

## Constraints

- **Platform:** Chrome Extension Manifest V3 running locally in the user's browser; no backend, remote sync, or external APIs.
- **Exposure:** Local only — no network or auth surface. Permissions restricted to `tabs` and `storage` (no `<all_urls>` host permissions or content scripts).
- **Environment:** Node.js v26.7.0 installed locally (`node --test` available with zero packages).
- **Scope boundary:** No timer-based automatic tab closing, multi-window sweeps, or Google Docs ownership detection.

## Approaches considered

- **Approach 1 — Plain ES-module JS + JSDoc + Vanilla DOM + `node --test`:** Put loadable MV3 files directly in `extension/` with zero build step and zero `node_modules`, tested by Node's built-in test runner. Trade-off: no compile-time TypeScript check, so discipline relies on small modules and JSDoc types; reversible to TypeScript later if the codebase ever grows.
- **Approach 2 — TypeScript (`tsc` only) + Vanilla DOM + Vitest:** Compile `src/` to `dist/` with static types and Vitest/jsdom. Trade-off: adds `package.json`, `node_modules`, and a build step that are overkill for ~250 lines of extension code.
- **Approach 3 — TypeScript + React/Preact + Vite:** Component framework and bundler. Trade-off: heaviest setup and unnecessary plumbing for a two-view popup.

## Recommended approach

**Approach 1 (Plain ES-module JS + JSDoc + Vanilla DOM + `node --test`).** Clean Chrome is ~250 lines of code; zero build step and zero dependencies let you load `extension/` directly in `chrome://extensions`, edit, hit Refresh, and run tests in milliseconds.

## Stack

- Language: JavaScript (ES2022 modules, JSDoc types, zero build)
- Framework: None (Vanilla DOM + Chrome Extension Manifest V3)
- Database: `chrome.storage.local` (local browser storage)
- Tests: Node built-in test runner, run with `node --test`
- Deploy: Unpacked Chrome extension loaded directly from `extension/`

## Shape of the system

Three small ES modules inside `extension/`, keeping pure logic separate from Chrome APIs:

- **`extension/matcher.js`:** Pure pattern normalization, broad-match guardrails, URL matching, and current-window tab filtering (no `chrome.*` calls).
- **`extension/store.js`:** Thin `chrome.storage.local` wrapper (with injectable storage for tests) seeding `www.google.com` once on first run without resurrecting deleted defaults.
- **`extension/popup.js` (+ `popup.html`, `popup.css`, `manifest.json`):** Queries current-window tabs, drives the 2-click sweep preview, runs "add `<host>` & close all", and manages rules in the popup.

## Data

Stored as a single local document in `chrome.storage.local`:

- **`KillListState`**: `{ schemaVersion: 1, initialized: boolean, rules: Rule[] }`
  - `initialized` distinguishes a brand-new install (seed `www.google.com`) from a user who cleared all rules.
- **`Rule`**: `{ id: string, pattern: string, createdAt: number }`
  - `pattern` is trimmed and lowercased (e.g., `www.google.com`, `*.telegraph.co.uk`, `docs.google.com/document/*`).

## Key decisions

- **Zero-build `extension/` directory:** Chrome loads `extension/` directly while `test/` and `docs/` sit outside it. *Alternative rejected:* TypeScript + Vitest + `dist/` build, which adds dependencies and build ceremony for little gain at this size.
- **Three glob-style pattern shapes (no regex):** Exact host (`www.google.com`), apex-inclusive subdomain wildcard (`*.telegraph.co.uk` matching both `*.telegraph.co.uk` and `telegraph.co.uk`), and host + path glob (`host/path*`). *Alternative rejected:* full regex or strict subdomain-only wildcards.
- **Save-time domain guardrails:** Reject patterns without a concrete domain + non-public suffix (blocking `*`, `*.*`, `*.com`, `*.co.uk`, `*google*`). *Alternative rejected:* warning-only validation.
- **Exact host on "Add this domain & close all":** Always saves the active tab's exact host (`docs.google.com`, `www.telegraph.co.uk`), never auto-promoting to `*.domain`. *Alternative rejected:* stripping `www.` automatically.

## Risks and spikes

- **No spikes required:** Chrome MV3 `tabs`, `storage.local`, ES modules in extension popups, and `node --test` are standard and immediately runnable.
- **Multi-part public suffix edge cases:** Guardrails must not rely only on dot count (`*.co.uk` has two dots); handle common two-label public suffixes explicitly in `matcher.js` tests.
- **Stale tabs between preview and confirm:** Pass tab IDs safely to `chrome.tabs.remove` and refresh the preview afterward.

## Open questions

- None blocking architecture.
