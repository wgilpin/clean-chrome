# Phases — Clean Chrome

Clean Chrome delivers the complete zero-build v1 Chrome extension in a single shippable phase, taking it from an empty `extension/` directory to a tested, loadable unpacked extension with sweep preview, guarded wildcard rules, rule editing, and instant domain killing.

## Phase 01 — Clean Chrome

**Goal:** Deliver the loadable `extension/` package with guarded wildcard/host matching, `chrome.storage.local` persistence (`www.google.com` seeded once), 2-click sweep preview, rule editing/removal, and instant "add this domain & close all".

**Works after this phase:** You can load `extension/` unpacked in Chrome, preview and selectively close matching tabs in the current window (including named tab groups, excluding pinned tabs), add/edit/remove exact or wildcard rules safely, and click once on any HTTP/HTTPS tab to add its exact host and close all matching tabs.

**Not in this phase:** Multi-window sweeps, timer-based automatic closing, Google Docs ownership detection, accounts or cloud sync, and non-Chrome browsers.

**Depends on:** nothing
