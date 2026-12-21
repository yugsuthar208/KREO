# Phase 2 browser automation report — 2026-10-10

Status: Phase 2 tracked acceptance COMPLETE: 10 completed / 0 remaining. Acceptance covers Chrome/Edge, explicit owned tabs, grounded actions and read-only authenticated YouTube; limitations below remain explicit.

## Changes and decisions

- Preserve dispatch success separately from independently verified outcomes. Clicks and keys without a supplied business postcondition remain unverified.
- Reject ambiguous, partial, readonly and unsupported target constraints. Preserve explicit selectors instead of converting them to text or fuzzy attribute matches.
- Use native input value setters for actual React controlled fields, and bounded semantic waits for delayed effects without replaying mutations.
- Pin tabs and frame documents explicitly; reject stale document identities. Ignore background-tab lifecycle events when tracking the active page.
- Add extension SELECT and trusted PRESS, explicit new-tab creation and explicit-ID closure. New tabs retain the existing Chrome profile; existing tabs are not silently replaced.
- Coalesce WebSocket reconnects and bind callbacks/sends to their originating socket. Navigation timeout no longer reports completion. Failed observations have zero confidence.
- Playback verification requires an actually advancing playhead. No dependencies were added or removed.

Changed product modules: chrome-extension/background.js; src/main/core/browser/{BrowserActionEngine,BrowserConnectionManager,UserChromeBridge,BrowserTypes}.ts; src/main/logic/web-agent.ts. Changed tests: browser-dom-live, user_chrome_bridge, browser-extension-transport, browser-extension-live, browser-native-relay-live.

## Checks and evidence

- Final regression: **103 tests / 11 suites pass**, including browser automation, actual extension APIs, native framing, router and IPC regressions. Production build and both type checks pass.
- Actual visible Chrome: **8 extension tests pass**, including trusted keyboard events, exact targeting, cross-origin document targeting, stale-document refusal, select/reversion, scroll/boundaries, decoded recorded video, new-tab cleanup and a 30-action benchmark.
- Actual Edge: **23 DOM tests pass** plus actual extension tests. Real React controlled state, asynchronous effects, cross-origin frames, stale/cloned/replaced references, media and hung-verifier bounds are exercised.
- Native host: real subprocess/length-prefixed stdin/stdout and owned WebSocket transport preserve Unicode and unverified replies. This is protocol evidence, not a claim of native Chrome account outcomes.
- Chrome benchmark: 30 actual extension typing actions with independent DOM readback: p50 3.71 ms, p95 6.28 ms, p99 9.99 ms. Renderer JS heap 7.81 MB; cumulative renderer task time 42.26 ms. Latest regression Edge sample: p50 5.10 ms, p95 6.10 ms, p99 12.92 ms. Warm owned fixtures only; zero LLM calls/screenshots. These are not voice or network navigation timings.
- Final actual KREO IPC-to-user-Chrome workflow passed: independent HTTP events prove select=b, input=KREO, trusted key resulting in KREOx, and button effect. Click/key replies honestly remain unverified without a caller postcondition; the acceptance runner independently verifies their business effects. Explicit owned-tab closure was verified. A fresh YouTube tab returned correct origin/title/readiness and a visible signed-in indicator, without account content. Evidence: mock_data/phase2-installed-actions.json.

Evidence logs/artifacts: mock_data/phase2-reconnect-all.log, phase2-reconnect-build.log, phase2-chrome-final.log, phase2-edge-dom.log, phase2-extension-{chrome,edge}-baseline.json, phase2-native-relay.log. Scratch evidence is excluded from packaging.

## Problems, fixes and remaining limits

Restricted Windows execution initially prevented Chromium startup; approved host execution resolved it. Fixture MIME type and React production bundling were corrected after failures, and failed tests were rerun successfully. An earlier ASAR had invalid offsets while inputs changed during packaging; a frozen-input repack passed extraction/integrity checks. Keep all package inputs frozen until packaging finishes.

The reused Chrome tab accepted CDP key dispatch without an observable effect; a new owned tab in the same profile received trusted keys correctly. The underlying reused-tab condition remains undetermined. Do not replay uncertain actions or migrate arbitrary user work silently. Firefox/Safari and uninstalled Chromium variants are not claimed tested. Site-specific business completion still requires an independent postcondition; dispatch alone is insufficient.

The user requested YouTube instead of Gmail for subsequent validation. Do not inspect or navigate Gmail again. The final workflow must use fresh owned fixture/YouTube tabs and save only verification booleans, never account or mailbox content.

Final reconnect fix: stale native/direct socket close callbacks now clear only their own connection. The previous callback could erase a replacement transport during extension reload. A targeted lifecycle regression passes, the full suite now passes 103 tests, and the actual signed-in-session workflow passes after restart. No extension reload was required for this backend fix.

Package: final reconnect-fix rebuild passed. ASAR JSON extraction, main/preload SHA256 integrity and equality to the tested build all pass (mock_data/phase2-final-package-integrity.json). Actual dist/win-unpacked/kreo.exe is running and passed the complete IPC action workflow plus signed-in YouTube observation. The original installation shortcut was not replaced; the verified portable build is the running executable. Next logical phase is Phase 3 application discovery; it has not been started. Overall tracked counts: 30 completed / 53 remaining.



## Follow-up: general spoken website navigation repair

2026-10-10: A user screenshot exposed an additional routing defect after initial acceptance: a spoken command reached Chrome as a relative extension path. UNKNOWN fallback navigation and absent connected-provider URL validation caused it. BrowserNavigation.ts now validates HTTP(S) destinations, resolves spoken prefixes/known websites and preserves URL case. BrowserTaskEngine uses discovery for unfamiliar names; atomic navigation rejects unresolved names before dispatch. UserChromeBridge/DefaultChromeLauncher also validate independently. Parser accepts website suffixes and JioHotstar/Hotstar aliases; the official destination was checked against JioStar's announcement (https://www.jiostar.com/news/jiohotstar-introduces-monthly-plans-across-tiers-giving-viewers-more-choice-in-how-they-watch-their-favourite-entertainment/).

Final follow-up results: 118 tests across12 suites pass, both typechecks/production build and final directory package pass. Packaged ASAR main/preload integrity and source equality pass. Actual packaged KREO/user Chrome independently proves a spoken command reaches the exact owned HTTP destination, preserves path/query case, rejects non-web/unknown atomic inputs without changing that page, and closes its owned tab. Observed local navigation166ms; not a voice/network latency benchmark. Evidence: mock_data/navigation-{final-regression,build,package}.log, navigation-live.json and navigation-package-integrity.json. Extension code and dependencies unchanged. The prior installed shortcut is unchanged; the corrected portable package is running. One early fallback test left a stale localhost tab when the test server ended; it can be closed and does not require network/firewall changes. Final app restart required the user's existing extension reload to reconnect. General repair accepted; Phase2 tracked count remains10/0, overall30/53.
