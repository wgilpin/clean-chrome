# Clean Chrome

## Problem

During everyday browsing in Chrome, low-value tabs pile up quickly—leftover `www.google.com` search pages, finished Google Docs tabs, and repeat clutter from sites like `telegraph.co.uk`—both as ungrouped tabs and inside named tab groups. People manually scan dozens of tiny favicons to close them one by one, or close whole windows and lose tabs they wanted, while timer-based auto-closers risk killing active work.

## Who it is for

Anyone using Chrome whose tab bar regularly turns into a row of unreadable favicons. The extension ships with a minimal, safe default list (`www.google.com`) rather than guessing one person's habits, and lets each user grow and prune their own kill list as they browse.

## The smallest thing that proves it

- Clicking the extension opens a 2-click sweep preview listing matching tabs in the current Chrome window (including tabs in named groups, excluding pinned tabs), with quick uncheck toggles before closing.
- From any open tab, a single action ("add this domain to the kill list and close all") saves that tab's host pattern (e.g., `docs.google.com`) and immediately closes all matching tabs in the current window.
- A straightforward rules view lets users add rules (supporting wildcards), edit, and remove any entry—including defaults.

## Out of scope

- Automatic background tab closing on a timer without an explicit user click.
- Detecting "my" Google Docs vs. shared docs, or inspecting page content/AI classification.
- Sweeping or closing tabs across background Chrome windows.
- User accounts, cloud sync across devices, usage analytics, tab suspending, or non-Chrome browsers.

## Open questions

- What wildcard format and guardrails prevent users from accidentally saving overly broad patterns (such as `*` or `*.co.uk`)?
- When clicking "add this domain" on a `www.` site like `www.telegraph.co.uk`, should it always add the exact host or offer a quick toggle for `*.telegraph.co.uk`?

## Decisions made while we explored

- **Minimal defaults (`www.google.com` only, never `*.google.com`):** Prevents accidentally wiping out Gmail, Calendar, Drive, or Docs for new users.
- **Explicit host rules for Docs:** Google Docs is off the default list; clicking "add this domain" on `docs.google.com` adds `docs.google.com` explicitly.
- **2-click preview for sweeps:** Showing matching tabs with uncheck controls prevents regret, while "add this domain and close all" stays instant because the user is looking right at that tab.
- **Current window only, including tab groups:** Protects unseen background windows from silent tab loss while still cleaning junk inside active named groups; pinned tabs remain excluded.

## Risks

- **Prior art vs. switching cost:** Existing domain-closer extensions and Chrome Tab Search already exist; this only justifies building if the preview sweep + instant domain-ban loop feels noticeably cleaner and more trustworthy.
- **Accidental broad matches:** User-written wildcards could catch wanted tabs; mitigated by the sweep preview, and by defaulting "add this domain" to exact host matching.
- **False positives on `www.google.com`:** Users often keep active Google searches open while comparing results; mitigated by previewing before close and letting users remove the default.

## Feasibility flags

- **No backend or external dependencies:** Everything lives inside the browser extension with no accounts, sync, or third-party APIs (small).
- **UI clarity over raw power:** Most of the design work is keeping the preview popup and rule editor fast enough to beat manual tab closing (small).
