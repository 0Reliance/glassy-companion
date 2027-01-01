# Changelog — Glassy Capture

All notable changes to the Glassy browser extension are documented here.
Format follows [Keep a Changelog](https://keepachangelog.com/en/1.0.0/).

---

## Unreleased

### Fixed

- **Saving to your Obsidian vault never replaces a file that is already there.** Two saves with the
  same title, or a save named like one of your own notes, used to end with one file, and the older
  one was gone. The new one is now saved beside it as "Title (1)". Saving the same page again
  unchanged makes no second file.
- **Notes with characters like # or % in the title reach the vault under their own name.**
- **Adding to the daily note says what is missing.** Newer versions of Obsidian's Local REST API
  plugin keep daily notes in a second plugin. When it isn't there, Capture names it, where it used
  to say "Not found in vault". Needs a Glassy with the same fix.

## [2.22.0] — 2026-12-23 — Connect with Allow, and Capture finds Glassy Desktop by itself

### Added

- **Connect without a password.** Choose Connect here and Allow in Glassy. On this computer, Glassy
  shows a card with the same four letters as Capture. Anywhere else, Glassy opens in a sign-in
  window, so Google accounts and two-step sign-in work. Glassy lists each connected browser under
  Settings, Your browser, where you can turn it off. Needs a Glassy that offers it; with an older
  one, Capture asks for your email and password as before.
- **Capture finds Glassy Desktop by itself.** When it is open on this computer, Capture offers it
  with one Connect button, and no address to copy. It also offers the Glassy open in the current tab.
- **It follows Glassy Desktop to a new address.** If another program takes Glassy's port, Capture
  makes sure it has found the same Glassy, carries on, and sends the saves that were waiting. If you
  signed in with a password, it asks you to connect once more.

New permission: `identity`, for the sign-in window. Browsers show no warning for it, and Capture
doesn't use it to read your browser or Google account.

### Fixed

- **Accounts with two-step sign-in can sign in.** Capture now asks for the code. Before, it
  looked signed in, saved nothing, and asked for a sign-in again next time.
- **Glassy not answering no longer looks like being signed out.** You stay signed in and can
  keep saving. A notice says what is wrong and how many saves are waiting, and they send as
  soon as Glassy answers.
- **An address is checked before it is used.** Capture says when nothing answers there, or when
  something answers that isn't Glassy.
- **Changing to another Glassy keeps waiting saves.** They stay queued for the Glassy they were
  made for.

### Changed

- **Choose where your Glassy is by name:** Glassy, Clear, or Glassy Desktop and your own. You can
  paste an address without http://.

### Removed

- **Two hidden tools with no button.** Drawing a region and picking one element had no way to start
  since 2.9.0, but the store page still named the region. To save part of a page, select it and
  choose Save selection to Glassy.

### Security

- **A sign-in ends before the address changes.** Changing the server while signed in could send
  the old sign-in to the new address.
- **On this computer, the sign-in goes only to Glassy Desktop itself.** Another program at Glassy's
  old address gets nothing.

## [2.21.8] — 2026-12-17 — Quieter in the background, nothing from private windows, sign-out clears leftovers

No new permissions. Includes everything in 2.21.7, which was not sent to the stores on its own.

### Changed

- **Not in private windows.** Capture no longer runs in incognito or private windows, even
  if you allow extensions there, so nothing from a private window is read or saved.
- **The extension sleeps when nothing is waiting.** The once-a-minute check for queued saves
  now runs only while a save is waiting, instead of waking the extension every minute.
- **Signing out clears what the account left behind:** its collections and tags, unsent
  drafts, and a screenshot or clip waiting for the popup. The server address, settings and
  your Obsidian connection stay.

### Removed

- Code nothing used: the tag-suggestion module, six API calls, the old save-as-document
  message, and two queue helpers. No feature changes.

## [2.21.7] — 2026-12-17 — Saves made while your Glassy is down are kept, and security fixes

No new permissions. Works with any Glassy that 2.21.6 works with.

### Security

- **Text from a web page could show as live HTML in the popup's preview.** A page could
  put, for example, a fake sign-in form inside the popup. Page text is now always shown as
  text, links are kept only for http, https and mailto, and the popup refuses to send any
  form anywhere.
- **The server address check could be fooled.** `http://10.0.0.1.example.com` passed as a
  private-network address, so the sign-in could go in the clear to a public host. The
  address is now checked by its real host, in one place, when it is set and before every
  request.
- **The Obsidian bridge could be pointed at another host.** It now refuses a path from
  your Glassy that would leave your Obsidian address, never lets your Glassy replace the
  Obsidian key, and falls back to plain HTTP only on this computer.
- **The background answered any part of the extension.** A page's content script can now
  ask only for screenshots; saving, searching, deleting and signing out answer only the
  popup and side panel.
- **Notes pushed to Obsidian:** page addresses and tags are quoted in the note's
  properties, and `#`, `%`, `^`, `[`, `]` are removed from file names.
### Changed

- **Connect your AI.** Messages about AI keys now name the Glassy page by its name since
  Glassy 2.73.0, Settings → Connections & data → Connect your AI (was "Agent access (MCP)").

### Fixed

- **Saves made while your Glassy was down could be lost.** A queued save was tried once a
  minute and dropped after five failures, so five minutes of downtime lost what you saved
  meanwhile, without a word. A save that fails for a reason that can pass (no network,
  Glassy down or busy) now stays queued until it sends. Each failed try waits longer before
  the next (1, 2, 4 … up to 60 minutes), and while your Glassy is down the extension sends
  one request a minute, not one per queued save. One save that keeps failing no longer holds
  up the others. The queue keeps its 200-save limit.
- **A queued save could land in the wrong place.** It went to whichever account and Glassy
  were current when it finally sent. It now goes to the account and Glassy it was saved
  for; saves for another Glassy wait until you are signed in there again.
- **A queued save your Glassy refused was dropped silently.** You now get a notification
  naming it and saying why (for example, the account can't save on that Glassy).
- **A save queued at the moment the queue was being sent could be lost.** Changes to the
  queue now happen one at a time.
- **Storage running out removed queued saves silently.** You now get a notification saying
  how many were removed.
- **Save Page offline kept only the address, and said "saved" when a save was queued.**
  The button in the popup now hands the save to the extension's background like every other
  save, so a queued page keeps its content, and the button says "Queued offline".
- **The storage check never ran.** Its 6-hour timer was restarted every time the extension
  woke, which is every minute.

## [2.21.6] — 2026-12-05 — The Obsidian bridge keeps one connection, and Test connection works

No new permissions. Works with any Glassy that 2.21.5 works with.

### Fixed

- **Test connection said it failed even when Obsidian answered.** The button asked a
  background page the extension never runs. It now calls Obsidian from the extension and
  says whether the bridge to your Glassy is connected, so you can see which side is broken.
- **The bridge opened a new connection every 30 seconds.** Its check couldn't find the page
  it was looking for, so it connected again each time without closing the last connection.
  It now keeps one connection and reconnects only when that one drops.

### Removed

- **The unused offscreen page.** Saves, the offline queue, region crops and the bridge all
  run in the extension's background worker, as they already did in practice: the
  extension never asked for the permission that page needed (decided 13 Nov 2026).

## [2.21.5] — 2026-11-26 — Make a key for an assistant, in plain words

No new permissions. Goes with Glassy 2.67.0, which brings agents to Glassy's cloud. No code paths added: the extension already follows what the server says it
supports, so named keys and the 🔔 appear on Glassy's cloud as soon as the cloud offers them.

### Changed

- **Plain words for making a key.** "This appliance supports named agent keys. Mint one…" is now
  "Make a key for an assistant", which is true on the cloud and on your own Glassy.
- **The plan's limit, in the plan's words.** On Glassy's cloud, making a key past your plan's
  number now shows the cloud's own sentence (how many your plan allows, and how to make room)
  instead of telling you to use the account's one key.

## [2.21.4] — 2026-11-18 — Stays signed in, saves land once, and re-saving a page adds what you chose

No new permissions. Goes with Glassy 2.65.29; with an older Glassy each addition below
switches itself off and the extension works as 2.21.3 did.

### Added

- **Stays signed in.** A sign-in lasts 7 days. The extension now swaps it for a fresh one
  while it is still good (on browser start, when it wakes, and every 6 hours once fewer than
  6 days remain), for up to 90 days from when you typed your password. Saving from the
  context menu, the offline queue and the Obsidian bridge no longer stop once a week. If
  Glassy says no (the password changed, 90 days passed) or cannot be reached, nothing changes
  and you are never signed out by it.
- **"Add your tags and your note to the saved page."** Saving a page you already have used to
  drop the tags, note and collection you had just chosen. The "Already in Keep" card now
  offers to add them. If your Glassy is too old to take them, it says so and changes nothing.

### Fixed

- **A retried save lands once.** If the connection dropped after Glassy had stored a save,
  the automatic retry or the offline queue stored it again. Each save now carries one key,
  kept with the queued copy, and Glassy answers a repeat with the first answer. A save Glassy
  is still finishing is tried again later instead of being dropped.

- **Search results show each bookmark's own icon.** The search view asked Google's favicon
  service for every result's site, which told Google the sites in your results. It now shows
  the icon Glassy saved with the bookmark, loaded from that site as when you visit it, or no
  icon. This is what the privacy policy already said. A test fails if any source file asks a
  third-party favicon service again.
- Removed a page-text message the extension answered but never sent.

## [2.21.3] — 2026-11-18 — The Obsidian bridge never puts your sign-in token in an address

No new permissions. Goes with Glassy 2.65.28.

### Changed

- **The Obsidian bridge connects with a one-time ticket only.** When the ticket could not be
  had, it used to connect with your sign-in token in the address instead, and an address is
  written to every access and proxy log on the way. Glassy 2.65.28 refuses that, so the
  extension no longer tries: the bridge says your Glassy didn't answer and tries again shortly.
- **The Firefox install steps say what works.** The build is not signed by Mozilla yet, so it
  loads as a temporary add-on from `about:debugging` until Firefox restarts.

---

## [2.21.2] — 2026-11-13 — The side panel follows you, and the Save button stays in view

No new permissions. What you will notice:

### Fixed

- **The side panel follows the page you are on.** Left open while you moved to another tab
  or page, it kept showing, and saving, the page it was opened on. It now reads the page
  again when you switch tabs or a page finishes loading in the tab you are on, and asks
  your Glassy whether that address is already saved, as the popup does when it opens.
- **The Save button is always in view.** It sat below the bottom of the popup and needed
  a scroll. It now stays at the bottom while the form scrolls.
- **"Add tags for me" starts as Settings says.** The setting in Settings changed nothing:
  the switch on the save form always started on. It now starts as you chose, and you can
  still switch it for one save.
- **Switching tabs no longer loses what you typed.** An unsent save form is kept for each
  page, so a note typed on one page is still there when you come back to it.
- **"Desktop notifications" does what it says.** Turned off, it now stops the "saved"
  notices after a save from a shortcut or the right-click menu. A save that did not work
  is always shown, so it is never lost without a word.
- **Every switch can be reached with the keyboard** and is read out as a switch, on or off.

### Changed

- **Plain names.** The "KB" tab is "Library" and the "Search" tab is "Bookmarks", which is
  what each one searches. "AI auto-tag" is "Add tags for me". The notice for an account that
  cannot save no longer speaks of a Pro plan. Signing out with saves still waiting says
  how many will be deleted and how to keep them.
- Store papers and screenshots updated to match.

---

## [2.21.1] — 2026-11-12 — Ready for the browser stores

This release is v2.21.0 prepared for the Chrome Web Store, Firefox Add-ons and Edge
Add-ons. It asks for less than v2.21.0 and adds no permissions. One thing you may notice:
the check on the toolbar button for pages you already saved is now a setting, and starts off.

### Changed

- **The saved-page mark is your choice, and starts off.** To show a check on the toolbar
  button, the extension sent the address of every page you opened to your Glassy. It now
  does that only if you turn on "Mark pages I already saved" in Settings. With it off,
  no page address leaves the browser until you open Glassy Capture or save. If you used
  the check, turn the setting on to get it back.
- **Asks for less.** Two addresses Glassy no longer uses (`dash.0rel.com` and
  `glassy.stanz.info`) are gone from the extension's host access. It now names only
  `glassy.fyi`. A self-hosted Glassy was never on that list and works as before.
- **A tighter page policy in Chrome.** `'wasm-unsafe-eval'` is removed from the extension's
  content security policy; the extension ships no WebAssembly.
- **Firefox says what it sends.** The Firefox build declares, in the browser's own install
  prompt, that it sends your sign-in, the pages you save and their addresses to your
  Glassy (`data_collection_permissions`). That prompt needs Firefox 140, so the Firefox
  build now asks for 140 or later (was 121).
- **One name.** The popup header says Glassy Capture (it still said Companion), and the
  Firefox build is called Glassy Capture, like the Chrome build. Its add-on ID is unchanged.
- **Sign-in fields are as wide as the Sign in button.** They were narrower.
- **Store listing in plain words** (`STORE_LISTING.md`): one section per feature, no
  internal names, and prices are read from the pricing page instead of retyped.
- **Privacy policy brought up to date** (`PRIVACY_POLICY.md`): the default server is
  `app.glassy.fyi`, and it now covers search, reminders, the Obsidian connection and what
  signing out removes.

### Fixed

- **A region capture is the region you drew** in Chrome and Edge. It was saved as the whole
  visible page, because the crop ran in a part of the extension that never started. The
  crop now also runs in the background worker.
- Shortcut names on the browser's shortcuts page: "Save this page to Glassy" and "Write a note".

### Added

- **`STORE_SUBMISSION.md`**: every field to paste for each store, with the reason for each
  permission.
- **`store/screenshots/`**: five 1280×800 screenshots taken from this build.
- **`npm run store:check`** also fails if a retired address returns to a manifest, if the
  Firefox data declaration is missing, or if a screenshot is missing or the wrong size.

---


## [2.21.0] — 2026-11-10 — Search speaks Glassy's one search, and a save can remind you to read it

Pairs with Glassy 2.63 and later (the one search). Requires glassy-dash ≥ v2.40.5. No new permissions.

### Fixed

- **The Knowledge Base tab searches what its tabs say.** The Vault tab sent `vault_files`,
  a source name the server doesn't know, so it answered with every type. The tabs now use
  the server's own names: Notes, Docs, Bookmarks, Voice, Vault (`routes/kb.js`
  `SOURCE_TYPE_MAP`). Docs and Voice are new.
- **A result opens the item itself** on your Glassy, in a new tab: the note, the document,
  Keep searched for the bookmark, the vault file, or Voice. A relative `#/notes` link used
  to stay inside the popup.
- **"Search is off" is decided by status, not by words.** The server rewrote its messages
  in v2.63–v2.65; a 403 from `/api/kb/query` means search is turned off on that Glassy,
  whatever its wording.
- **No more "still indexing"** when Glassy simply has no meaning vectors: since v2.63, word
  search works without them. The tab now says it is searching by words for now.

### Added

- **Remind me to read it.** After a save, one tap adds "Read: <page>" to your Glassy
  calendar for tomorrow or next week at 9:00, through `POST /api/ext/calendar/events`. With
  calendar sync on, it shows on every Glassy you pair. An older Glassy without the route
  says so.

### Changed

- **Plain words.** The save card ("Saved", "Saved on this device", "Not saved"), the search
  states, the settings and server-address errors, and the agent-key messages are rewritten:
  what happened, what it means, what to do. The agent-key messages name the real place in
  Glassy (Settings → Connections & data → Agent access (MCP)).

### Removed

- **AI summary.** Its screen was removed in v2.9.0, but the README and the store listing
  still advertised it. The unused `summarizePage` call and `SummaryCard` are gone, and so
  is the claim.

## [2.20.1] — 2026-09-27 — Error classification reads the status code

A small correctness release. No behaviour change beyond more accurate error copy.

### Fixed

- **MCP key fetch errors are classified by HTTP status, not by prose.**
  `McpConnectionSection.handleFetch` decided "is this an entitlement denial?" with
  `msg.includes('403') || msg.includes('not enabled') || msg.includes('forbidden')`
  — even though `apiFetch` already throws an `ApiError` carrying the authoritative
  `.status` (`src/lib/api.js`). The prose matcher was wrong in both directions:

  - *False negative:* a server that worded its 403 differently (no "403", "not
    enabled", or "forbidden" in the body) was reported as a network failure, telling
    the user to check their connection when the real answer is that MCP is disabled on
    that instance.
  - *False positive:* any error whose message merely **contained** "403" — a byte
    count, an ID, an echoed note body — was misread as an entitlement denial,
    masking a genuine server error.

  Both branches now key off `err?.status === 403`. A non-`ApiError` (network down, DNS,
  CORS) has no `.status` and correctly falls through to the generic copy.

### Tests

- New `src/popup/views/__tests__/McpConnectionSection.test.jsx` (4 cases) asserting on
  the real `ApiError` class, not on message wording. The two central cases are exactly
  the false negative and the false positive above.
- **Both were proven to fail against the old implementation** by temporarily restoring
  the prose matcher (`2 failed | 2 passed`). A regression test that passes against the
  bug it claims to prevent is not a test.
- Full suite: **258 passing** (was 254).

### Notes

- The sibling handler `handleIssueNamedKey` already used `err?.status === 409/403`; this
  brings `handleFetch` in line with it rather than inventing a new convention.
- Pairs with glassy-dash v2.40.5 (unchanged from v2.20.0).

---

## [2.20.0] — 2026-09-26 — The manifest is the single source of truth

Pairs with glassy-dash v2.40.5. This release deletes code rather than adding it: the
extension stopped probing the server per-feature and started reading the one document
the server publishes about itself.

### Fixed

- **MCP settings were unreachable on every server that has ever shipped.** v2.19.0's
  `interpretStatus()` required a `mounted` field from `GET /mcp/status`. That endpoint
  has never emitted one in any glassy-dash commit — the field lives in
  `/api/capabilities` (added by #125). Verified against live servers: the function
  returned `false` on an appliance serving 40 tools, so the AI Tools section never
  offered a key, and worst on the self-host box it exists for. The predicate was right;
  the endpoint it consulted was wrong. Availability now comes from
  `capabilities.mcp.mounted` through the shared contract.
- **The Vault tab no longer renders on cloud.** `AppShell`'s tab list was a module
  constant, so the tab appeared on instances that can never reach an Obsidian bridge —
  while the dashboard hid it correctly on the same rule. The gate is now the conjunction
  the dashboard uses: instance capability (`capabilities.vault.available`) **and** the
  per-user column (`obsidian_enabled` from `/api/ext/me`). Either alone is wrong —
  capability-only shows the vault to a self-host user who never enabled it, and
  column-only shows it on cloud, where the profile column survives as `1` on an instance
  that cannot serve the feature.
- **The Obsidian Bridge and MCP settings sections are gated** the same way, so a cloud
  user is no longer offered a bridge that cannot reach a plugin.
- **A background poll can no longer log you out.** `apiFetch` called `clearAuth()` on any
  401. The unread-notifications badge — documented as advisory, never load-bearing — went
  through it and swallowed the throw, so a background tick could silently end the session
  while the popup kept rendering a logged-in shell whose every action then failed.
  `apiFetch` now takes an `authPolicy`; background lanes report `SESSION_EXPIRED` and
  leave the session alone. The popup also subscribes to token removal, so an interactive
  401 routes to login instead of stranding the UI.
- **Minting a named key no longer dead-ends.** The config snippet was built only from the
  `/api/ext/mcp-token` key, so copying it after minting a named key yielded the anonymous
  one. The snippet now prefers the key you just minted.
- **A `#vault` deep link can no longer strand you** on a vault view with no tab to leave
  by. The popup waits for both the contract and the user before redirecting, so a slow
  manifest cannot bounce an appliance user away from a vault they do have.
- **Four duplicate bridge-status fetches collapsed into one.** `RelatedInVaultPanel`,
  `TagEditor`, `QuickNoteView` and `VaultBrowserView` each called `getObsidianStatus()` on
  mount, so one popup open meant four round trips. Failures are deliberately not cached,
  so a bridge that blipped once cannot pin four components to a stale error.

### Changed

- **One server contract replaces nine availability probes.** `lib/serverContract.js` reads
  `/api/capabilities` once, caches it 30s under a key that carries the base URL (so
  switching servers is a cache miss by construction), dedupes concurrent callers, returns
  stale-on-error, and fails closed only when there is genuinely nothing to trust. Every
  predicate reads `=== true`, so an absent key fails closed exactly like a false one.
- **Capability and liveness are now separate concepts.** Capability is static per instance
  and gates whether a surface *exists*; liveness is dynamic per feature and gates its
  *state*. Conflating them is what left the Vault tab on cloud.
- **The manifest is no longer thrown away.** The old `fetchCapabilities()` kept 2 of ~9
  keys and discarded `version`, which the server publishes specifically so a client can
  tell two instances apart. `fetchManifest()` now returns the whole document or throws,
  and every interpretation lives in one module.
- **Named keys are described accurately.** The v2.19.0 copy claimed a named key made this
  extension a principal whose saves were attributed to it. It never did: the extension
  authenticates as you, and the server records `actor: { kind: 'human' }` on every
  extension save — which is correct, because a person clicking Save is the person. A named
  key identifies your *external* MCP client (Claude Desktop, Cursor, Windsurf) in the
  activity feed. The copy now says that.

### Removed

- `interpretStatus()` and the raw `/mcp/status` probe — including the only unbounded fetch
  in the extension, which had no `AbortController` and could leave the MCP pane on
  "Checking server MCP status…" forever.
- The `mcpEnabled` tri-state and the `ENABLE_MCP_SERVER=true` / `ENABLE_MCP_BRIDGE=true`
  advice, which was wrong on cloud (not the user's env var to set) and, once
  `interpretStatus` began returning false everywhere, wrong on self-host too.

### Testing

- **Fixtures are verbatim captures from live servers, never hand-written.** The v2.19.0
  defect was certified by a test mocking `{ mounted: true, toolCount: 40 }` as the
  `/mcp/status` body — a response no server has ever sent. The replacements are captured
  from a cloud and an appliance instance with their provenance recorded in
  `src/lib/__tests__/fixtures/README.md`, so a test can only agree with reality.
- **A surface-gate guard** fails if an instance-only surface loses its gate, if the vault
  conjunction is weakened to either half, or if anyone reintroduces a per-feature
  availability probe. Every arm was verified red by sabotage before being trusted, and each
  names the offending file. glassy-dash pins the same rule for its own frontend, but that
  scanner stops at the repo boundary — which is how the ungated Vault tab shipped.
- 205 → 253 tests.

---

## [2.19.0] — 2026-09-22 — The companion is a principal

> **Superseded in part by v2.20.0.** Two claims below were wrong and are corrected
> there: the capability gate read a `mounted` field that `/mcp/status` has never
> emitted (so the MCP section was unreachable), and a named key does **not** make this
> extension a principal whose saves are attributed to it — the extension authenticates
> as you and the server records `actor: { kind: 'human' }`, which is correct. Left
> intact as the historical record rather than rewritten.

Pairs with glassy-dash v2.40.0 (the agent-identity release). The extension now
speaks the capability manifest and becomes a VERIFIED agent on self-host
appliances:

- **The client-side capability gate.** `fetchCapabilities()` reads the public,
  unauthenticated `/api/capabilities` manifest and FAILS CLOSED: any error
  (offline, an older server, a malformed body) resolves to "capability absent",
  so a cloud or legacy-server user sees exactly the extension they had before.
  The split rule — the self-host build carries the capability, the cloud build
  carries the restriction — now applies to the client too.
- **Named MCP keys (self-host, named-keys mode).** The AI Tools (MCP) section
  detects `agentIdentity: { mode: 'named-keys' }` and offers "Issue a named key
  for this extension": POST `/api/mcp-keys { agentName: 'Companion' }` pins this
  browser extension to its own agent identity, so everything it saves is
  attributed — authorship, memory scoping and the owner's activity feed all
  know it was the Companion, not an anonymous key. The key is shown ONCE and
  never stored; a duplicate name (409) explains the revoke path, and cloud
  (403) is named as the design, not a failure.
- **The awareness lane in the browser (self-host only).** A 🔔 unread badge in
  the popup header, gated on `notifications.available`, polling
  `/api/notifications?unread=1` at 60s — one click opens the dashboard's Agent
  Review surface. The poller (`notificationPoller.js`) refuses to fetch while
  the gate reads false, so a cloud user's extension sends nothing, and a failed
  poll reports zero rather than throwing into the popup.
- **KB search shows the lane's health.** The 🧠 tab surfaces the server's
  in-band `diagnostics.degraded` notices (GH#68), so a text-only fallback reads
  as what it is — a degraded semantic lane — instead of a mysterious shortage
  of results.

Tests: 189 → 200 (capability gate fail-closed, named-key API + 409/403 paths,
poller cadence/gate/failure semantics). Build clean, all chunks under the
200 KB store limit.

## [2.18.1] — 2026-09-10 — Bridge reconnect hardening

Paired with the glassy-dash server-side heartbeat reduction (first `ping` sent
immediately, interval 20s → 5s), this closes the ~5s bridge-SSE subscribe-churn
cycle on self-host (0Reliance/glassy#25-F2): the offscreen-document EventSource
drops before the server's first heartbeat arrives, and the extension's `onerror`
handler reconnects after the configured delay. The reconnect delay drops
5000ms → 1000ms (initial value and the `onopen` reset) so recovery is faster
when a drop still happens. Server-side fix ships in glassy-dash v2.36.0-beta.28.

## [2.18.0] — 2026-08-27 — Bridge transport v2: vault writes over the bridge

> Follow-up to the Obsidian "glass pane" wave in glassy-dash. Until now the
> SSE bridge could only proxy JSON bodies with no headers — every vault
> WRITE (tap-to-toggle checkbox, add-under-heading, daily-note append, push
> to vault) fell back to the direct server→Obsidian path and returned 502 on
> containerized self-host where only the bridge can reach Obsidian. Reads
> worked; writes didn't. That asymmetry is gone.

### Changed — bridge transport v2 (requires glassy-dash glass-pane follow-up server)
- **Raw bodies + request headers now traverse the bridge.** The SSE
  `obsidian-request` payload may carry `headers` and a raw-string `body`;
  the offscreen handler (and the legacy in-SW fallback) forward both through
  `obsidianFetch`, so PUT /vault (If-Match), PATCH (JSON instructions),
  POST /periodic/daily/ append, and note push all work when the extension is
  the only path to Obsidian (WSL2/Docker self-host).
- **Upstream response headers relay back to the server.** The result POST now
  includes Obsidian's response headers — most importantly `ETag`, which the
  server surfaces on `GET /api/obsidian/vault-file` so concurrency-safe
  writes (`If-Match`) work via the bridge instead of silently clobbering.
- **Version advertisement.** EventSource can't set headers, so the bridge
  subscribe URL now carries `&extv=<version>`. The server gates transport v2
  on companion ≥ 2.18.0; older extensions keep the proven v1 behavior
  (JSON bodies, direct-path fallback for writes).

### Fixed
- **`obsidianFetch` no longer corrupts string bodies.** Markdown bodies were
  `JSON.stringify`-ed (wrapping the whole file in quotes) and any explicit
  `Content-Type: text/markdown` was clobbered by a forced
  `application/json`. String bodies now go out raw and explicit headers win
  over the JSON default — this also fixes the extension's direct
  capture-to-vault push (`obsidianPush.js`), independent of the bridge.

### Tests
- New `obsidianFetch` suite: raw-body sends, explicit Content-Type preserved,
  object bodies JSON-encoded, response-header relay, HTTP fallback URL.

---

## [2.17.1] — 2026-08-11 — Save & sync reliability release (pre-customer-release hardening)

> Full release-gate review of the save page, save/sync, and connectivity
> paths (extension + server). Fixes three functional bugs found during
> the review and hardens offline/connectivity behavior. Companion server-side
> fixes ship in glassy-dash alongside this release (CORP for capture
> uploads, honest 403 bodies).

### Fixed
- **Capture-rule pre-population now actually works.** `GET /api/capture-rules`
  responds with `{ rules: [...] }`, but the popup checked
  `Array.isArray(response)` on the wrapper object — never true — so Smart
  Save auto pre-fill (preset, collection, tags, public candidate) had been
  silently inert since v2.2.0. New `toRulesArray()` normalizer in
  `lib/rules.js` unwraps the envelope; covered by regression tests.
- **Transient server errors no longer log users out.** `verifyToken()` (run
  on every popup open via `CHECK_AUTH`) wiped the stored token, active
  account, and cached user on ANY non-2xx from `/api/ext/me` — a backend
  deploy blip or 5xx outage logged every user out of the extension. Auth is
  now cleared only on a real `401`; 5xx/network issues just report
  "not authenticated this time" and keep the session.
- **Offline-queue flush drop/pause semantics.** The offscreen flusher
  reported policy drops as `{ok:false, dropped:true}`, which the service
  worker's removal condition (`res.ok && res.dropped`) never honored —
  duplicates/entitlement/gone items were retried 5× before vanishing, and
  auth failures ("pause") lost queued saves after 5 attempts instead of
  keeping them until re-login. Drops now report `ok:true`, pauses report
  `{ok:false, paused:true}` and halt the entire flush loop with all items
  queued until the user re-authenticates. Repro + regression tests added.
- **Popup saves now queue offline** (parity with context-menu/keyboard
  saves). A popup save during a network drop or 5xx previously errored and
  the capture was lost; it is now queued via the same failure policy and the
  popup shows a new amber **"Queued for Sync"** toast state.
- **Settings server-URL validation no longer hangs.** An invalid server URL
  rejected inside `handleSave` with no catch — the Save button spun forever
  with no feedback. The error is now shown inline under the field, and
  settings toggles are persisted even when the URL changes (they were
  silently dropped by the early return).
- **Save-all-tabs stops at the rate limit** (60 req/min/user) instead of
  burning the remaining tabs as silent skips; response includes
  `rateLimited`.
- **Storage-quota queue trim** is now a single read-modify-write
  (`trimQueueTo`) that preserves item ids/attempt counts, replacing the
  clearQueue()+re-enqueue loop that regenerated every item and could lose
  entries on a mid-loop quota error.
- **Response size guard measures bytes, not chars** — a multi-byte body
  under 5M characters but over 5 MB previously slipped past the cap.
- **Auth fetches have timeouts** — `login`, `verifyToken` (15s) and
  `pingServer` (10s) previously had none and could hang the popup on an
  unresponsive server.

### Changed
- **`host_permissions` now includes `https://*.glassy.fyi/*`** (both
  manifests). The default base URL is `https://app.glassy.fyi`, which the
  apex-only `https://glassy.fyi/*` pattern does not match — requests worked
  only because the server's CORS allow-lists extension origins. With the
  wildcard pattern the extension no longer depends on CORS for its primary
  API surface.

### Server-side companions (glassy-dash)
- `Cross-Origin-Resource-Policy: cross-origin` for `/uploads/captures/*` so
  the extension popup can render saved capture screenshots cross-origin
  (Helmet's same-origin default blocked them with
  `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin`). All other `/uploads/*` paths
  keep same-origin.
- Global error handler now returns the real message for 4xx errors in
  production (e.g. CORS `Origin required for /api/ext`) instead of the
  misleading `"Internal server error"` body; 5xx details stay hidden.

### Verification
- Extension: 184/184 tests pass (14 new regression tests). Build clean for
  Chrome + Firefox; pre-flight passes; CSP quote-balance verified in source,
  dist, and packaged artifacts.
- Server: full glassy-dash server suite green (1017+ tests incl. updated
  security middleware cases). Live production probes: extension-origin CORS
  allowed on `/api/ext/*` + `/api/keep/*`, auth enforced (401), brand CORP
  cross-origin.

---

## [2.17.0] — 2026-08-07 — Save card image preview reliability

> Two user-facing fixes for the save-card visual header. Together they close
> the "extension shows a broken image on glassy" class of reports: the image
> now fills the header regardless of aspect ratio, gracefully degrades to the
> brand gradient when blocked, and the favicon no longer renders a broken-image
> icon on pages without one. The CSP `img-src` widening (2026-08-06) is also
> included in this release so dev/self-host capture image previews load.

### Fixed
- **Save card `og_image` now fills the header with `object-fit: cover`.**
  Previously the header `<img>` only set `height: 110` (no width, no
  `object-fit`), so a non-16:9 `og:image` — including Glassy's own
  `og-default.png` (a 1024×1024 square) — rendered at its scaled width
  (110px) leaving most of the ~320px header black. Symptom: "the extension
  shows a broken image for the page when triggered on glassy" — the image
  loads but appears as a tiny thumbnail at the left edge, visually broken.
  Fix: `width: '100%', height: '100%', objectFit: 'cover', objectPosition:
  'center'` so the image always fills the header regardless of aspect ratio.
- **Header background is now the gradient fallback.** The container's
  `background` was `#000`; when `og_image` failed to load (or was absent)
  the user saw a solid black box. Now `background` is the same
  `linear-gradient(45deg, #1e1b4b, #0f172a)` used by the empty-state, so a
  failed/hidden image gracefully degrades to the brand gradient.
- **`favicon_url` `<img>` is now conditional on a non-empty URL.** Previously
  it rendered unconditionally — an empty `favicon_url` produced
  `<img src="">` which Chrome renders as the broken-image icon (and `onError`
  does not always fire for an empty src). Now matches `NoteView.jsx`'s
  pattern (`{favicon_url && (<img .../>)}`) and adds a `▣` glyph placeholder
  when no favicon is available.
- **All header images now have `alt=""`** (decorative) and use
  `e.currentTarget` in `onError` (React-idiomatic) for the hide-on-fail fallback.
- **CSP `img-src` now allows `http://localhost:* http://127.0.0.1:* http://*`**
  in both `manifest.json` and `manifest.firefox.json`, mirroring `connect-src`.
  Previously `img-src` only allowed `'self' https://* data: blob:` — so on dev
  and self-host instances the server returned capture image URLs like
  `http://localhost:3010/uploads/captures/x.webp`, and Chrome blocked the
  popup preview while the save itself succeeded. Symptom: "save page throws
  errors" with a console message `Loading the image 'http://localhost:3010/...'
  violates the following Content Security Policy directive: "img-src 'self'
  https://* data: blob:"`.

### Documented
- New **Build System Safety Rule 6** in `docs/EXTENSION_INTERNALS.md`: keep
  `img-src` in lockstep with `connect-src`; every remote `<img>` in popup/
  sidepanel JSX must have an `onError` fallback.
- New **Build System Safety Rule 7** in `docs/EXTENSION_INTERNALS.md`:
  `og:image` previews MUST use `object-fit: cover` because `og:image:width`/
  `og:image:height` meta tags are advisory and may not match the actual file.

### Server-side companion change (glassy-dash, separate repo)
- The `glassy-dash` app now overrides `Cross-Origin-Resource-Policy` to
  `cross-origin` on brand-asset paths (favicons, OG images, PWA icons) via the
  new `brandAssetCorp` middleware, so the extension can load them for previews
  on `app.glassy.fyi` / `clear.glassy.fyi` / `glassy.fyi`. Previously Helmet's
  `same-origin` default blocked the extension popup (`chrome-extension://`
  origin is never same-origin with any site). User-content uploads keep the
  strict `same-origin` default. See `glassy-dash` CHANGELOG 2026-08-07.

---

## [2.16.0] — 2026-07-29 — MCP Settings UI

### Documented
- New **Build System Safety Rule 6** in `docs/EXTENSION_INTERNALS.md`: keep
  `img-src` in lockstep with `connect-src`, and every remote `<img>` in
  popup/sidepanel JSX must have an `onError` fallback.

---

## [2.16.0] — 2026-07-29 — MCP Settings UI

> The extension gains an **AI Tools (MCP)** section in Settings that fetches
> your MCP key from the server and generates copy-pasteable config snippets for
> Claude Desktop, Cursor, Windsurf, and any MCP-compatible client. It checks
> `/mcp/status` before showing the fetch button — if MCP is disabled on the
> server, it shows clear guidance ("ask your admin to enable MCP") instead of
> a generic error. Distinguishes 403 (MCP bridge disabled) from network errors.

### Added
- **McpConnectionSection.jsx** (`src/popup/views/`): MCP key exchange UI with
  show/hide key, copy-to-clipboard config snippets (Claude Desktop, Cursor,
  Windsurf), and `/mcp/status` preflight check. Wired into `SettingsView.jsx`
  between the toggles and the Obsidian Bridge section.
- **Tailscale architecture docs** in README + `docs/EXTENSION_INTERNALS.md`:
  documents that `tailscale serve` gives a trusted HTTPS cert on every tailnet
  device, and that the Obsidian Bridge becomes **optional** when the server
  and Obsidian are both on the tailnet (the server reaches Obsidian directly
  via the tailnet IP — eliminating the entire bridge bug surface).

---

## [2.15.0] — 2026-07-27 — Obsidian Vault Companion (Phases A–D)

> The extension becomes an Obsidian companion, not just a capture tool. A new
> **Vault** tab lets you browse your vault, read notes with backlinks and tags,
> append to your daily note, create new notes, find related vault content when
> saving a bookmark, and merge vault + Glassy tags in autocomplete. All using
> existing server endpoints — no new server code, no new permissions. The
> beta.9 bridge fix makes all of this reliable.

### Fixed — 2026-07-28 — MV3 Offscreen Eviction + Server Race Condition

- **Offscreen doc heartbeat**: sends `OFFSCREEN_HEARTBEAT` to the service worker
  every 15s, keeping the messaging channel active and preventing Chrome MV3 from
  evicting the offscreen document after ~3 seconds of idle time.
- **SW-side heartbeat check via chrome.alarms**: the 30s `BRIDGE_RECONNECT_ALARM`
  now also calls `checkHeartbeat()`. If the offscreen doc has gone silent
  (2+ missed heartbeats), it is recreated. **Critical**: `setInterval` was wrong
  — it dies when Chrome evicts the SW. `chrome.alarms` survives eviction and
  wakes the SW on fire.
- **Alarm period reduced**: 2 min → 30 seconds for faster recovery if the SW
  itself is evicted.
- **Root cause (server-side, fixed in glassy-dash)**: the bridge registry had a
  race condition where a stale `req.on('close')` handler from an OLD SSE
  connection would delete a NEWER connection from the registry, leaving it empty
  even though the new SSE was alive. This caused the "cycling every ~60s"
  disconnect pattern. Fixed by tagging each connection with a unique
  `connectionId` and only unregistering when the IDs match.

### Added — Phase A: Vault Browser `[both]`

- **New "Vault" tab** in the popup — browse your Obsidian folder structure with
  breadcrumb navigation (folders first, alphabetical).
- **File preview** — rendered HTML (sanitized server-side via DOMPurify) with
  raw markdown fallback. Metadata chips show backlink count + tags.
- **"Open in Obsidian"** button — opens the file in the Obsidian desktop app
  via `POST /api/obsidian/open`.
- Connection-gated: shows "enable the bridge" prompt when not connected.
- `VaultBrowserView.jsx` (new, ~450 lines), code-split as its own chunk (8.5 kB).

### Added — Phase B: Quick Note + Daily Note `[both]`

- **"Notes" sub-tab** inside the Vault tab with two surfaces:
- **Today's Note card** — fetches the daily note, shows a preview (600 char cap),
  quick-append textarea (Shift+Enter) via `POST /api/obsidian/daily/append`.
  Graceful "no daily note yet" state — append creates it.
- **New Note composer** — title + markdown body, Shift+Enter to save. Two-step
  flow: creates a Glassy note (`POST /api/ext/notes`) then pushes it to the vault
  as a `.md` file (`POST /api/obsidian/push`). 10k char limit with live counter.

### Added — Phase C: Capture Controls `[both]`

- **Auto-push toggle** (`autoPushToVault`) + **configurable folder** (`clipsPath`)
  in Settings → Obsidian Bridge. Previously the extension silently pushed captures
  to a hardcoded `Glassy/Clips/` with no control. Default ON to preserve behavior.
- **"Related in your vault" panel** in the Save tab — collapsible, debounced
  vault search (`GET /api/obsidian/search`) that shows related notes when saving a
  bookmark. Click to open in Obsidian. Only renders when bridge connected.

### Added — Phase D: Tag Bridge `[both]`

- **Vault tags merged into autocomplete** — `TagEditor` now fetches vault tags
  (`GET /api/obsidian/tags`) when the bridge is connected, merges them with
  Glassy tags, and shows source badges (`#` prefix + "vault" label) to distinguish.
- **Critical fix: nested tag preservation** — `normalizeTag` was stripping `/`,
  silently destroying Obsidian nested tags (`type/reference` → `typereference`).
  Now preserves `/`. Server `sanitizeTags` aligned in both `extensionRoutes.js`
  and `captureRoutes.js` (glassy-dash `c51fe78`).
- **Bidirectional tag sync deferred** — too risky without conditional writes in
  the Obsidian Local REST API (frontmatter rewrite race).

### Fixed — Code Review P1s `[both]`

- Vault tags never appeared in autocomplete — `getVaultTags()` returns a bare array
  (Obsidian `/tags/` passes through verbatim), but the consumer expected
  `{tags:[...]}`. Now handles both shapes.
- Vault file paths now URL-encoded (files with spaces/non-ASCII were 404ing).
- `VaultBrowserView` gates `loadListing` on `status?.connected` (no confusing
  loading flash when bridge is down).

### Verified

- Chrome + Firefox builds clean. 170/170 tests pass. Pre-flight release checks pass.
- Bundle safety (v2.14.0 hard-won rules): SW 0 preload-helper, 0 document/window,
  0 side-effect imports, 0 M.call; all new code in separate chunks NOT in the SW;
  popup keeps 6 modulepreload links.
- Security: `dangerouslySetInnerHTML` backed by server-side DOMPurify; no token
  leaks; no sensitive-data exfiltration; `clipsPath` confined by Obsidian vault root.

### No new server code, no new permissions required

All Phase A–D endpoints are existing server routes routed through the bridge.
The companion requires Glassy server v2.35.0-beta.9+ (bridge SSE auth fix) for
reliable operation on self-host.

---

## [2.14.0] — 2026-07-24 — Obsidian Bridge Deep-Fix (Self-Host WSL2 Unblocked)

### Fixed — Install Failure (Service Worker Registration Status code: 15)

Three root causes, all fixed on 2026-07-25. The extension would not install on any
Chrome/Edge version — `chrome://extensions` showed "Service worker registration
failed. Status code: 15" and the SW console showed
`Uncaught TypeError: M.call is not a function`.

1. **`onSuspend?.()` invoked a ChromeEvent object as a function** (THE PRIMARY BLOCKER).
   `service-worker.js` line 301 used `chrome.runtime.onSuspend?.(callback)` to
   register a suspend listener. `onSuspend` is a `ChromeEvent` OBJECT (with
   `.addListener`), NOT a function. It is always defined, so `?.` did not
   short-circuit. esbuild compiled `?.()` to `M.call(onSuspend, callback)` —
   Event objects have no `.call` method → `M.call is not a function` → SW
   evaluation failed → `Status code: 15`. Introduced by commit `40e8a28`
   (v2.13.0). Fixed by using `chrome.runtime.onSuspend.addListener(callback)`
   with a truthiness guard, matching the pattern used for every other event
   in the file.

2. **`vite.config.js` `manualChunks` pinned popup source files** (secondary).
   The object-form `manualChunks.ui-components` listed 9+ `src/popup/components/*.jsx`
   files. Rollup hoisted `react` core + shared lib deps (auth/api/cache) INTO that
   chunk. The service worker then imported its own lib helpers THROUGH that
   chunk, forcing React + DOM code to evaluate in WorkerGlobalScope. Introduced
   by commit `6e947c0` (v2.11.0 "store-readiness hardening"). Fixed by replacing
   with function-form `manualChunks(id)` that only splits `node_modules`.

3. **Vite `__vitePreload` helper injection via dynamic imports** (secondary).
   `obsidianBridge.js` had 3 `await import()` dynamic imports for legacy fallback
   paths. Vite's `build-import-analysis` plugin sees dynamic imports and injects a
   side-effect `import"./preload-helper-*.js"` into the chunk. The preload-helper's
   top-level code calls `document.getElementsByTagName("link")` — a DOM API that
   does not exist in WorkerGlobalScope → `ReferenceError: document is not defined`.
   `build.modulePreload: false` does NOT help — that only controls the HTML-side
   polyfill, not chunk-level `__vitePreload` injection. Fixed by converting the 3
   dynamic imports to static imports (safe: no circular deps exist, and both
   modules were already in the SW's bundle graph via other static imports).

All 170 tests pass. Pre-flight passes for v2.14.0. The published GitHub release
assets were swapped in place (same filenames, same URLs) so all existing site/dash
links continue to resolve.

### Fixed — localhost Host Permissions (the prime WSL blocker)

- **`optional_host_permissions` broadened from Obsidian-only ports to any localhost port.**
  The old manifest only declared `http://127.0.0.1:27123/` and `https://127.0.0.1:27124/`
  (the Obsidian Local REST API ports). When a self-host user ran Glassy on
  `http://localhost:3010`, the offscreen document's `EventSource` to
  `http://localhost:3010/api/ext/obsidian-bridge/subscribe` was silently blocked
  by Chrome's host-permission check — the bridge could never connect. Now declares
  `http(s)://127.0.0.1/*` and `http(s)://localhost/*` so any localhost Glassy server
  works. `saveBridgeSettings` requests permissions for BOTH the Obsidian URL and
  the Glassy server URL when either is localhost.

### Fixed — Offscreen Document Existence Verification

- **`ensureOffscreenForBridge()` and `ensureOffscreen()` now use
  `chrome.runtime.getContexts({contextTypes:['OFFSCREEN_DOCUMENT']})` to verify
  the offscreen doc actually exists** before trusting the cached `_offscreenReady`
  flag. Chrome can tear down the offscreen doc under memory pressure; the stale flag
  caused `delegateToOffscreen` to silently no-op and the 2-min alarm couldn't
  recover. The flag now resets on `getContexts` miss and on `sendMessage` `lastError`.

### Fixed — onSuspend Registration Corrected + No Longer Flips Status to Disconnected

- **The `chrome.runtime.onSuspend` handler is now registered via
  `.addListener()` (not `onSuspend?.()` which threw `M.call is not a function`).**
  It also no longer flips bridge status to `connected:false`. The offscreen doc
  owns the SSE and is NOT evicted on service-worker suspend — flipping status
  caused a false-negative "Disconnected" in the popup while the bridge was
  actually alive. `onSuspend` now queries the offscreen doc for real status
  instead of clobbering it.

### Fixed — Silent Auth Loss on JWT Expiry

- **Offscreen doc uses `peekToken()` (non-destructive) instead of `getToken()`.**
  `getToken()` calls `clearAuth()` on JWT expiry, silently nuking the token. The
  offscreen doc can't re-authenticate (no UI), so the bridge died silently with no
  user feedback. `peekToken()` returns null WITHOUT clearing auth; the offscreen
  doc sends `BRIDGE_AUTH_EXPIRED` to the service worker, which shows a desktop
  notification prompting re-login.

### Added — Permission Denial Feedback

- **`saveBridgeSettings` returns `{permissionGranted, missingOrigins}`.** The
  popup shows a warning banner when localhost host permissions are denied, so
  the user knows the bridge will start but SSE/fetches will fail.

### Fixed — SSE Auth Migrated to One-Time Ticket

- **SSE auth migrated from `?token=<JWT>` (JWT in URL) to one-time ticket.** The
  offscreen doc fetches a ticket from `POST /api/ext/obsidian-bridge/ticket` first,
  falls back to `?token=` for older servers. The JWT no longer leaks into server
  access logs, proxy logs, or browser history.

### Brand

- Gem logo favicons and AppShell SVG from the Jul 23 brand asset unification.

---

## [2.13.0] — 2026-07-22 — Obsidian Bridge MV3 Reliability Fix

### Fixed — Membership Gate Removed from Popup

- **Removed the `no_entitlement` / UpsellCard wall from the popup.** The popup
  previously checked `entitlements.glassy_keep` on auth and showed an
  "Unlock GlassyKeep — $15" upsell card if absent. This incorrectly blocked
  self-hosted admins (whose `clear_lifetime` tier is resolved server-side via
  `isClearMember()`, not in `entitlements_json`) and created unwanted friction
  for all users. The extension no longer does any client-side membership
  gating — the server remains the single gatekeeper via `requireKeep`.
- **Softened the background-save entitlement toast.** A 403 from the server no
  longer shows "Upgrade required / GlassyKeep is required" — it now shows
  "Save unavailable — Saving from the extension requires a Pro plan. Manage
  your items in your Glassy workspace."

### Fixed — SSE Bridge Moved to Offscreen Document

- **Critical fix: SSE EventSource moved from service worker to offscreen document.**
  Chrome MV3 evicts service workers after ~30s of inactivity, silently killing the
  `EventSource` holding the Obsidian Bridge SSE connection. The extension UI showed
  "Bridge connected" (stale `chrome.storage.local` status) but the server registry
  reported `connected:false` — Obsidian operations silently failed. The offscreen
  document is persistent and never evicted by Chrome, so the SSE connection stays
  alive indefinitely while the browser is open.
- **`chrome.runtime.onSuspend` handler added** to the service worker — flips
  bridge status to `connected:false` when the SW is evicted, preventing the
  stale "connected" indicator. Belt-and-braces alongside the offscreen doc.
- **`connectSSEInServiceWorker()` retained as legacy fallback** for Firefox <120
  which doesn't support the offscreen Documents API.

### Fixed — Test Connection Now Tests the Full Bridge Loop

- **Test Connection** previously tested only extension→Obsidian direct fetch,
  giving false confidence that the bridge worked. It now delegates to the
  offscreen document which reports both the SSE bridge status AND the direct
  Obsidian fetch result. The popup shows both legs: green "✓ Connected · plugin
  v4.x" plus a warning if "SSE bridge to server is not connected."

### Added — Settings Sync to Server

- **`POST /api/ext/obsidian-bridge/settings`** — on SSE `onopen`, the extension
  pushes its Obsidian URL to the server's `users.obsidian_url` column. This
  eliminates the dual-store drift where the web-app DB and extension storage
  could hold different URLs. The Obsidian API token stays extension-side only
  (never sent to the server — the extension is the canonical source for
  bridge-routed requests).
- **`GET /api/ext/obsidian-bridge/status`** now includes `serverObsidianUrl`
  for the extension's reference.

### Changed — Save Triggers Reconnect

- **`saveBridgeSettings()`** now triggers a bridge reconnect when the URL or
  token is changed while the bridge is enabled (previously required a manual
  toggle off/on).

---

## [2.12.0] — 2026-07-08 — Unified Save Card & Obsidian Bridge

### Added
- **Obsidian Bridge** — the extension now acts as a local proxy between the
  Glassy server and the user's Obsidian instance. The server pushes proxy
  requests via SSE; the extension calls Obsidian on `127.0.0.1:27124` and
  returns the result. This solves the WSL2/Docker networking problem where
  the container cannot reach Windows localhost.
- **Obsidian Bridge settings UI** — new section in Settings with Obsidian URL
  input, API key, test connection button, and connection status indicator.
- **Push-to-Obsidian** — captures saved via the extension can now be pushed
  directly to the Obsidian vault as markdown files with YAML frontmatter,
  without a server round-trip.
- **Optional host permissions** — declared `optional_host_permissions` for
  `127.0.0.1:27123` and `127.0.0.1:27124` so the Obsidian bridge can request
  localhost access at runtime without widening the base permission set.
- **Unified `SaveCard` component** — single capture card with progressive
  disclosure, replacing the legacy two-screen Quick Save (`BookmarkCard`) +
  Smart Save (`SmartSavePanel`) flow. The "⚙ Smart capture" toggle pill sits
  high in the form (right after QuickActions, before the Save button) so the
  most important affordance is one tap away instead of buried at the bottom.
  Default collapsed state shows essentials (title, collection, tags, note,
  QuickActions, Save); one tap expands preset type chips, public/pin toggles,
  and content preview inline. No screen swap, no duplicated fields. Design
  spec: `docs/superpowers/specs/2026-07-08-unified-save-card-design.md`.

### Changed
- **Server URL change flow** — changing the Glassy server URL in Settings now
  detects the change, saves the new URL, invalidates caches, reconnects the
  Obsidian bridge SSE, and prompts re-authentication instead of silently
  keeping an invalid JWT.
- **Logout stops the bridge** — the `LOGOUT` handler now calls
  `stopObsidianBridge()` before clearing auth so the SSE connection is cleanly
  closed instead of reconnecting with an expired token.
- **Service worker lifecycle** — the bridge SSE is started on `onInstalled`,
  `onStartup`, and on SW wake. A 2-minute alarm reconnects the SSE if the
  service worker was evicted.
- **SaveView simplification** — removed the `mode` state and the buried
  "✨ Switch to Smart Save" button. `SaveView` now renders `SaveCard` directly,
  passing `ruleDefaults` as `defaults`, plus `pendingElement` /
  `pendingScreenshot` for auto-expand on pending captures.
- **`vite.config.js`** — `manualChunks.ui-components` now includes `SaveCard`
  instead of the deleted `BookmarkCard` + `SmartSavePanel`. Resulting chunk
  size: 62.94 KB (gzip 18.77 KB) — under the 200 KB Chrome Web Store limit.
- **Draft persistence extension** — `glassy_bookmark_draft` now stores
  `contentType`, `isPublic`, `isPinned`, `aiAutoTag`, and `smartExpanded`
  alongside the legacy fields, so the user's smart-capture state survives a
  popup reopen. Legacy fields remain identical → existing drafts restore
  seamlessly.

### Fixed
- **Server URL change left bridge connected to old server** — the SSE endpoint
  URL was computed from `getBaseUrl()` at connection time but never
  re-established when the server URL changed. Now `reconnectBridge()` stops
  and restarts the SSE against the new server.
- **"Switch to Smart Save" buried at the bottom** — the affordance to access
  Smart Save was below the Save button, QuickActions, and the collapsed note,
  requiring the user to scroll past everything to find the most important
  secondary action. Replaced with the always-visible "⚙ Smart capture" toggle
  pill placed high in the form.

### Removed
- `src/popup/components/BookmarkCard.jsx` — logic merged into `SaveCard.jsx`.
- `src/popup/components/SmartSavePanel.jsx` — logic merged into `SaveCard.jsx`.
- `src/popup/components/__tests__/BookmarkCard.test.jsx` — replaced by
  `SaveCard.test.jsx` (preserves all 6 original draft-contract tests + adds a
  smart-capture-state test; 7 tests total).

### Preserved smartness (verified)
The unified `SaveCard` preserves every piece of smartness from the legacy
components: draft persistence with stale-draft discard, capture-rule
pre-population via `ruleDefaults`, pending element + pending/live screenshot
pre-load with auto-expand, deferred screenshot upload with 3-attempt backoff
(never on mount), content-type re-fetch on preset change (`GET_PAGE_META` →
`structuredData`), structured-data passthrough for type-aware reader
rendering, tag autocomplete, collection picker, AI auto-tag toggle,
multi-account routing, already-saved badge, unsavable URL guard, SaveToast,
content preview, and save-all-tabs.

---

## [2.11.2] — 2026-07-07 — Self-Hosted CSP & Local Network Support

### Fixed
- **Extension cannot reach an `http` self-host** — `manifest.json` and
  `manifest.firefox.json` `content_security_policy.connect-src` now allows
  `http://localhost:*`, `http://127.0.0.1:*`, `http://[::1]:*`,
  private-LAN ranges (`192.168.*.*`, `10.*.*`, `172.16.*.*`), and
  Tailscale (`100.*.*`, `*.ts.net`). Without this, self-hosters running
  the appliance on `http://localhost:3000` or a Tailscale IP hit a CSP
  rejection at the manifest layer before any request fires.
- **HTTPS-only client validation loosened for self-host** — `src/lib/auth.js`
  and `src/lib/api.js` `validateServerUrl()` now accept the same allowlist
  (`http://localhost(:port)` already worked; private-LAN and Tailscale ranges
  added). `https://*` remains the preferred default; the warning fires only
  for `http://` against a non-loopback, non-private-LAN host.
- **`BUILD_DOMAIN` placeholder swap** — `LoginCard.jsx` and
  `SettingsView.jsx` now use a build-time `__GLASSY_BUILD_DOMAIN__` populated
  by Vite `define()` instead of the hardcoded `https://glassy.fyi`. No more
  CSP/wording drift on packaged builds. Configurable via
  `GLASSY_BUILD_DOMAIN` env var.

### Changed
- `manifest.json` + `manifest.firefox.json` — `connect-src` widened with the
  allowlist above; `https://*` retained.
- `src/lib/auth.js` + `src/lib/api.js` — `validateServerUrl()` private-range
  detector covers all IPv4 RFC1918 ranges + Tailscale CGNAT range + `*.ts.net`.
- `vite.config.js` — `define()` injects `__GLASSY_BUILD_DOMAIN__`; resolves to
  `process.env.GLASSY_BUILD_DOMAIN` first, falls back to `https://glassy.fyi`.

---

## [2.12.0] — 2026-07-08 — Unified Save Card & Obsidian Bridge

### Added
- **Obsidian Bridge** — the extension now acts as a local proxy between the
  Glassy server and the user's Obsidian instance. The server pushes proxy
  requests via SSE; the extension calls Obsidian on `127.0.0.1:27124` and
  returns the result. This solves the WSL2/Docker networking problem where
  the container cannot reach Windows localhost.
- **Obsidian Bridge settings UI** — new section in Settings with Obsidian URL
  input, API key, test connection button, and connection status indicator.
- **Push-to-Obsidian** — captures saved via the extension can now be pushed
  directly to the Obsidian vault as markdown files with YAML frontmatter,
  without a server round-trip.
- **Optional host permissions** — declared `optional_host_permissions` for
  `127.0.0.1:27123` and `127.0.0.1:27124` so the Obsidian bridge can request
  localhost access at runtime without widening the base permission set.
- **Unified `SaveCard` component** — single capture card with progressive
  disclosure, replacing the legacy two-screen Quick Save (`BookmarkCard`) +
  Smart Save (`SmartSavePanel`) flow. The "⚙ Smart capture" toggle pill sits
  high in the form (right after QuickActions, before the Save button) so the
  most important affordance is one tap away instead of buried at the bottom.
  Default collapsed state shows essentials (title, collection, tags, note,
  QuickActions, Save); one tap expands preset type chips, public/pin toggles,
  and content preview inline. No screen swap, no duplicated fields. Design
  spec: `docs/superpowers/specs/2026-07-08-unified-save-card-design.md`.

### Changed
- **Server URL change flow** — changing the Glassy server URL in Settings now
  detects the change, saves the new URL, invalidates caches, reconnects the
  Obsidian bridge SSE, and prompts re-authentication instead of silently
  keeping an invalid JWT.
- **Logout stops the bridge** — the `LOGOUT` handler now calls
  `stopObsidianBridge()` before clearing auth so the SSE connection is cleanly
  closed instead of reconnecting with an expired token.
- **Service worker lifecycle** — the bridge SSE is started on `onInstalled`,
  `onStartup`, and on SW wake. A 2-minute alarm reconnects the SSE if the
  service worker was evicted.
- **SaveView simplification** — removed the `mode` state and the buried
  "✨ Switch to Smart Save" button. `SaveView` now renders `SaveCard` directly,
  passing `ruleDefaults` as `defaults`, plus `pendingElement` /
  `pendingScreenshot` for auto-expand on pending captures.
- **`vite.config.js`** — `manualChunks.ui-components` now includes `SaveCard`
  instead of the deleted `BookmarkCard` + `SmartSavePanel`. Resulting chunk
  size: 62.94 KB (gzip 18.77 KB) — under the 200 KB Chrome Web Store limit.
- **Draft persistence extension** — `glassy_bookmark_draft` now stores
  `contentType`, `isPublic`, `isPinned`, `aiAutoTag`, and `smartExpanded`
  alongside the legacy fields, so the user's smart-capture state survives a
  popup reopen. Legacy fields remain identical → existing drafts restore
  seamlessly.

### Fixed
- **Server URL change left bridge connected to old server** — the SSE endpoint
  URL was computed from `getBaseUrl()` at connection time but never
  re-established when the server URL changed. Now `reconnectBridge()` stops
  and restarts the SSE against the new server.
- **"Switch to Smart Save" buried at the bottom** — the affordance to access
  Smart Save was below the Save button, QuickActions, and the collapsed note,
  requiring the user to scroll past everything to find the most important
  secondary action. Replaced with the always-visible "⚙ Smart capture" toggle
  pill placed high in the form.

### Removed
- `src/popup/components/BookmarkCard.jsx` — logic merged into `SaveCard.jsx`.
- `src/popup/components/SmartSavePanel.jsx` — logic merged into `SaveCard.jsx`.
- `src/popup/components/__tests__/BookmarkCard.test.jsx` — replaced by
  `SaveCard.test.jsx` (preserves all 6 original draft-contract tests + adds a
  smart-capture-state test; 7 tests total).

### Preserved smartness (verified)
The unified `SaveCard` preserves every piece of smartness from the legacy
components: draft persistence with stale-draft discard, capture-rule
pre-population via `ruleDefaults`, pending element + pending/live screenshot
pre-load with auto-expand, deferred screenshot upload with 3-attempt backoff
(never on mount), content-type re-fetch on preset change (`GET_PAGE_META` →
`structuredData`), structured-data passthrough for type-aware reader
rendering, tag autocomplete, collection picker, AI auto-tag toggle,
multi-account routing, already-saved badge, unsavable URL guard, SaveToast,
content preview, and save-all-tabs.

---

## [2.11.1] — 2026-06-15 — Draft Stale-Data Fix

### Fixed
- **BookmarkCard preview showing previous page** — `chrome.storage.local` draft
  restoration was racing `pageMeta` arrival. The draft callback fired after the
  `pageMeta?.title` effect, overwriting the current page title with the previous
  page's draft. Now both `BookmarkCard` and `NoteView` store the page `url` in
  the draft and validate it on restore; mismatched drafts are discarded instead
  of restored. Effects now depend on `pageMeta?.url` so they only run once the
  active tab context is known.

### Changed
- `BookmarkCard.jsx` — `BOOKMARK_DRAFT_KEY` now includes `url`; restore effect
  depends on `[pageMeta?.url]` and removes stale drafts.
- `NoteView.jsx` — `DRAFT_KEY` now includes `url`; restore effect split from
  textarea focus and depends on `[pageMeta?.url]`.
- `BookmarkCard.test.jsx` — added `url` field to draft contract tests and a
  stale-draft discard scenario.

---

## [2.11.0] — 2026-06-13 — Store Readiness & Reliability Hardening

### Added
- **Firefox CSP** — `content_security_policy` added to `manifest.firefox.json`
  (matching Chrome manifest, without `wasm-unsafe-eval`). Required for AMO
  submission.
- **Storage quota monitoring** — `STORAGE_QUOTA_ALARM` runs every 6 hours via
  `chrome.alarms`. The alarm listener dispatches to `checkStorageQuota()`
  which warns at 80% usage and auto-trims the offline queue at 95% critical.
  Uses `chrome.storage.local.getBytesInUse()` (Firefox logs a warning and
  exits cleanly — `getBytesInUse` is unsupported on Firefox MV3).

### Notes
- The `ErrorBoundary` chunk is **186.84 KB** (largest of 19 chunks) — under
  the Chrome Web Store 200 KB limit (gzipped: ~59 KB). Vite's `chunkSizeWarningLimit`
  fires at 200 KB raw, so the build no longer warns for this file.
  See [`docs/bundle-sizes.md`](docs/bundle-sizes.md) for the full measurement.

### Changed
- **Bundle size optimization** — `vite.config.js` now uses `manualChunks` to
  split vendor libraries (`vendor-react`, `vendor-state`) and UI components
  (`ui-components`, `kb-view`). All chunks under 200KB for store compliance.
  `chunkSizeWarningLimit` set to 200KB.

## [2.10.0] — 2026-06-12 — Knowledge Base Search

### Added
- **KB tab and search view** — new "KB 🧠" tab in the popup for searching the
  Glassy Knowledge Base (bookmarks, notes, vault files). Debounced search
  (400 ms), source type filter tabs (All / Bookmarks / Notes / Vault), corpus
  indexing status banner, result items with source badges, snippets, and
  relevance scores.
- `KbSearchView.jsx` — full search UI using `searchKnowledgeBase()` and
  `getKbStatus()` from the API layer.
- `AppShell.jsx` — added `{ id: 'kb', label: 'KB', icon: '🧠' }` tab.
- `Popup.jsx` — added `KbSearchView` import and `view === 'kb'` render block.
- `useAppState.js` — added `#/kb` hash route and `glassy_open_view` support.

---

## [2.9.0] — 2026-06-09 — Structured Capture & Reliable Execution

Foundational refactor that makes Save Page and Screenshot the two perfect,
first-class capture tools. Removes fragile supplementary buttons. Wires up
structured enrichment end-to-end so YouTube, GitHub and article captures carry
type-specific metadata into the reader.

### Changed
- **Main bar simplified to two actions** — Save Page and Screenshot. Region,
  Element Picker, and AI Summary removed from the popup bar. AI Summary
  remains available as a post-save action in Keep. Region and Element remain
  in code for future in-reader affordances.
- **Screenshot routes directly through the service worker** — `captureVisibleTab`
  no longer requires a content-script relay. Works on restricted URLs, PDFs,
  and stale tabs where the content script is absent.
- **Four first-class content types** — `article` (absorbs `research`), `video`,
  `repo`, `bookmark` (fallback). Presets collapsed from 9 to 4.
- **Smart Save chips re-run the page interpreter** on type change, so switching
  from `bookmark` to `video` refreshes structured metadata before save.

### Added
- **`ensureContentScript(tabId, tabUrl)`** in the service worker — programmatic
  `chrome.scripting.executeScript` fallback when the static content-script
  injection is missing (stale tabs, post-update tabs). Eliminates the
  "Could not establish connection" failure class for `SAVE_CAPTURE` and
  `GET_PAGE_META`.
- **Structured capture pipeline** — `extractor.js` builds a typed `structuredData`
  object per content type (video: `videoId`, `provider`, `channelName`, `duration`;
  repo: `owner`, `repo`, `stars`, `language`, `license`, `topics`; article:
  `abstract`, `doi`, `language`). `capturePipeline.js` preserves it through to
  the server payload.
- **YouTube interpreter** now extracts `videoId` reliably via regex (handles all
  URL variants including shorts and query-param watch URLs), and always sets
  `provider: 'youtube'`.
- **GitHub interpreter** now extracts `owner`, `repo`, and `topics[]` from both
  Schema.org and fallback DOM scraping.

### Fixed
- Interpreter-enriched fields (`videoId`, `stars`, owner/repo, etc.) were silently
  dropped by `buildCaptureItem` — root cause was selective field copy in
  `extractor.js`. Fixed by `buildStructuredData()` typed packaging.
- Screenshot button was non-functional on restricted pages due to content-script
  relay. Fixed by direct SW routing.
- Smart Save content-type chips had no effect on actual scraping behavior —
  `saveMode` field in presets was dead code. Fixed by `handleContentTypeChange`
  re-running `GET_PAGE_META`.

---

## [2.8.0] — 2026-06-07 — Capture Quality & Screenshot UX

Eliminates junk captures on app/SPA pages and makes screenshots a first-class
one-click workflow instead of a two-popup dance.

### Fixed
- **Save Page quality gate** — `getStructuredContent()` now scores candidate
  containers by text density (rejecting navigation-heavy / link-dense sections)
  and returns an empty string when the page yields fewer than 200 meaningful
  characters. On SPA dashboards and app pages this means the capture falls through
  to a clean bookmark instead of creating a note containing a lone decorative image
  or code block. Previously, saving the Glassy dashboard itself produced a note
  whose body was `![Custom Background](…)`.
- **Decorative image filtering** — `nodeToMarkdown` now skips images that carry
  `role="presentation"`, `role="none"`, `aria-hidden="true"`, or explicit
  sub-pixel dimensions (tracking pixels ≤ 2 px). Content images are unaffected.
- **Improved content container scoring** — `findMainContent()` now evaluates
  ARIA landmarks (`[role="main"]`, `[role="article"]`), link density, and an
  extended set of semantic class/id selectors (`post-content`, `entry-content`,
  `article-body`, etc.) before falling back to `document.body`.
- **Thin-content guard in service worker** — `SAVE_CAPTURE` now only uses
  extracted content when the markdown is > 50 chars, preventing a subsequent
  `assemblePremiumMarkdown` call from embedding the empty quality-gate result.

### Changed
- **Screenshot → immediate SmartSavePanel** — clicking the Screenshot (📸) button
  now switches the popup straight to Smart Save with the captured image
  pre-loaded, instead of storing it silently and requiring the user to re-open
  the popup. The old storage-based flow is retained as a fallback if the callback
  is absent (e.g. headless tests).
- **NoteCard lone-image guard** — notes whose content resolves to only an `<img>`
  tag with no surrounding text now show an empty preview on the card rather than
  a dangling picture with no context. The full image is still visible on note open.
- **Clearer tooltips** — Save Page tooltip notes it extracts readable text
  (best on articles); Screenshot tooltip notes it opens Smart Save for review.

### Added (Tests)
- `GET_STRUCTURED_CONTENT` tests: semantic article extraction, SPA quality-gate
  (empty return), high-link-density rejection, `[role="main"]` preference.
- `decorative image filtering` tests in formatter: `role="presentation/none"`,
  `aria-hidden`, 1×1 tracking pixel, 2 px boundary, content-image passthrough.

---

## [2.7.0] — 2026-06-07 — Multi-Account Capture & Frictionless Server Setup

Fixes the "where did my save go?" problem for users who work across multiple
account profiles, and removes the login/logout dance previously required to
point the extension at a different Glassy server.

### Added
- **Account picker** — new `src/popup/components/AccountPicker.jsx`. Multi-account
  users can now choose which account a capture is written to. The selection is
  sent to the server as the `X-Account-Id` header. Previously the extension was
  pinned to the primary account, so captures made while working in another
  profile "vanished" into the wrong account.
  - **Full variant** in Settings (`SettingsView`) with the caption "New saves
    from the extension go here."
  - **Compact variant** at the top of the Save view, visible while a save is
    pending so the destination is confirmed before committing.
- **Active-account persistence** — `SET_ACTIVE_ACCOUNT` service-worker message
  (wired through `setActiveAccount()` in `useExtensionBridge`) stores the chosen
  account and clears account-scoped caches so the next read reflects the switch.
- **Destination in confirmations** — background/context-menu save toasts now read
  "Saved to {account} ✓" when more than one account exists.
- **Pre-login server selection** — `LoginCard` now exposes a "Server" control
  *before* authentication. Users point the extension at their server (e.g. a
  self-hosted instance) up front instead of logging into the default server,
  changing the URL, and logging in again.
- **Unsavable-URL guard** — new `isUnsavableUrl()` in `src/lib/urlUtils.js`
  mirrors the server's SSRF rules (loopback, private IP ranges, metadata hosts,
  non-http(s) schemes). The Save view now shows a friendly warning for pages
  that can't be saved (e.g. `chrome://`, `localhost`) instead of letting the
  user hit an opaque server error.

### Changed
- **Account-aware cache invalidation** — `invalidateAccountScopedCaches()` drops
  both the collections and tags caches; switching accounts also clears the
  saved-URL checkmark cache so badges reflect the new account.
- **Duplicate messaging** — the 409 "already saved" toast now hints that the page
  exists *in the selected account* and that switching accounts allows saving it
  elsewhere.

---

## [2.6.0] — 2026-06-06 — Capture-to-Application Premium Experience

A major uplift for how captured artifacts reach the application. Screenshots,
element captures, and articles now render as rich, first-class objects with
native image galleries, offline-durable reader content, and content-type
visual identity.

### Added
- **Region screenshot capture** — new drag-to-select overlay in
  `src/content/regionPicker.js`. User drags a rectangle on the page; the
  service worker captures the visible viewport and delegates cropping to the
  offscreen document via `OFFSCREEN_CROP_IMAGE`. Returns a cropped PNG stored
  as a pending screenshot for the popup.
- **Structured image manifest (`images[]`) on captures** — `CaptureItem` type
  extended with `ScreenshotMeta` and `CaptureImage` typedefs. Screenshot and
  element captures now send `images[]` alongside Markdown so the app can render
  a native hero + lightbox instead of thumbnailing them to 80px.
- **Element picker image harvesting** — `elementPicker.js` now collects all
  `<img>` URLs from the selected element into `images[]` and adds a
  "Clipped from {site}" attribution header to the Markdown.

### Changed
- **SmartSavePanel** populates `payload.images` for both `screenshot` and
  `highlight` (element) content types so the server can store them in
  `images_json`.
- **QuickActions** gained a "Region" button between Screenshot and Element.

---

## [2.5.0] — 2026-06-01 — Reliability & Capture Hardening

A reliability-focused release: no captured data is silently lost, content-script
failures are now observable, the offline queue scales cleanly, and screenshot
upload is deferred and instance-aware.

### Added
- **Content-script error telemetry** — `extractor.js` now reports handler
  failures via `reportContentError()` and a `respondSync()` wrapper, relaying a
  `CONTENT_SCRIPT_ERROR` message to a new sink in the service worker instead of
  silently swallowing the error. `GET_PAGE_META` gained a missing `.catch()` so
  the popup no longer hangs on extraction failure.

### Fixed
- **Invalid `offscreen` key in manifest.json** (2026-06-02 post-release fix).
  Chrome MV3 rejects unknown `manifest.json` keys. The block
  `"offscreen": { "reason": ["WORKERS"], ... }` was declared in the manifest
  even though offscreen documents must be created programmatically via
  `chrome.offscreen.createDocument()`. Removed from `manifest.json`; the service
  worker already handled runtime creation correctly. Fixed, rebuilt, and
  re-uploaded to the v2.5.0 release. CRXJS 2.4.0 has no code path that
  re-injects this key.
- **Failed online saves were never queued (silent data loss).** `offscreen.js`
  called `planBackgroundSaveFailure` without importing it, throwing a
  `ReferenceError` on every online-save failure — so a capture that failed on a
  flaky network was dropped instead of queued for retry. Added the missing
  import.
- **Screenshot uploads orphaned images on cancel.** `SmartSavePanel` uploaded
  the screenshot on panel mount, so opening then cancelling left an unreferenced
  image on the server. Upload is now deferred to save time with a bounded
  3-attempt backoff and inline error surfacing.
- **Embedded screenshots pointed at a hardcoded host.** `uploadCaptureImage()`
  now resolves the server's host-relative path against the *configured* base
  URL, so screenshots embed the user's actual instance (glassy.fyi, self-hosted,
  or dev) rather than `https://glassy.fyi`.
- **Premium markdown could double its header.** `assemblePremiumMarkdown()` is
  now idempotent (skips re-prepending an already-assembled header) and strips a
  duplicate leading H1 from page-extracted content; adds Canonical/Published
  metadata lines.
- **`BookmarkCard` could throw inside a storage callback** when the extension
  context was invalidated — now guards `chrome.runtime.lastError`.

### Performance
- **Offline-queue flush is now O(n) instead of O(n²).** The alarm flush called
  `dequeue`/`incrementAttempts` per item (a full storage read+write each), and
  the offscreen flusher double-mutated the queue. A new
  `applyFlushOutcomes({remove, increment})` applies all outcomes in a single
  read-modify-write (re-reading at apply time so items enqueued *during* the
  flush survive); the offscreen flusher is now pure and the service worker is
  the single queue-mutation owner.

### Verification
- `npx vitest run` → **143 passed** (12 test files; +8 over 2.4.0)
- `npm run build` → ✓ Chrome artifact (`dist/`)

---

## [2.4.0] — 2026-05-30 — Screenshot Upload Pipeline, Popup Crash Fix

### Added
- **Screenshot upload pipeline** — Screenshots captured via QuickActions now automatically upload to the server (base64 → WebP) and are embedded as `![Screenshot](url)` in the save markdown. The SmartSavePanel shows upload progress and auto-populates title/content.
- **`uploadCaptureImage()`** — New API client function for `POST /api/ext/capture-image`.
- **`captureImage` constant** — API path for the new screenshot endpoint.

### Fixed
- **Popup crash on save completion** — `SaveView.jsx` referenced undefined variable `toastType` (ReferenceError). Changed to `saveStatus` prop, which is the actual value the SaveToast component expects.
- **AI summarize endpoint always returning 503** — `aiService.js` called `router_ai.generateContent()` which does not exist on the `ProviderRouter` class. Changed to `executeTask('text-generation', ...)`.

### Verification
- `npm test` → **129 passed** (11 test files, same as 2.3.2)
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `npm run zip` → `glassy-companion-v2.4.0.zip` (540 KB, 23 files)
- `npm run zip:firefox` → `glassy-companion-v2.4.0-firefox.xpi` (540 KB, 23 files)

---

## [2.3.2] — 2026-05-29

### Added
- **Content Security Policy** — Added `content_security_policy` to `manifest.json` for stricter execution isolation.

### Changed
- **MV3 Offscreen Document (refined)** — The offscreen document architecture (introduced in v2.3.1-dev) is now the exclusive save path for Chrome. The service worker delegates all capture processing to a persistent offscreen page, avoiding the Chrome MV3 30-second service worker kill window. Firefox falls back to in-service-worker processing automatically.
- **Shared Module Refactoring** — `src/lib/capturePipeline.js` and `src/lib/urlUtils.js` extracted as shared modules between service worker and offscreen document paths.
- **Code cleanup** — Inline `getHostname()`, `sameDocumentUrl()`, and `assemblePremiumMarkdown()` removed from service worker; use shared modules instead.

### Fixed
- **Offscreen doc test mocks** — Service worker tests now mock `chrome.offscreen`, `premiumMarkdown`, and `urlUtils` for proper CI coverage.
- **Extension download flow** — Firefox users now download the correct v2.3.2 XPI via the pinned version link inside the app.

### Verification
- `npm test` → **129 passed** (11 test files)
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `web-ext lint --source-dir=dist-firefox --self-hosted` → **0 errors**, 8 warnings (same pre-existing set as v2.3.0)

---

## [2.3.1] — 2026-05-27

### Architecture
- **MV3 Offscreen Document** — Chrome MV3 kills service workers after ~30s of inactivity. A hidden persistent offscreen document (`src/offscreen/`) now handles all heavy capture processing: content-script metadata extraction, Markdown assembly, and API calls. The service worker acts as a pure message broker, staying safely within the kill window.
- **Firefox Fallback Path** — Browsers without the `chrome.offscreen` API (Firefox MV2, Safari) fall back to in-service-worker processing via `processCaptureInServiceWorker()`. One codebase, two execution paths.
- **Shared Module Refactoring** — `src/lib/capturePipeline.js` (`buildCaptureItem`) and `src/lib/urlUtils.js` (`getHostname`, `sameDocumentUrl`) extracted to eliminate duplicate logic between the service worker and offscreen document. Both paths now produce identical capture items.
- **Content Security Policy** — Added `content_security_policy` to `manifest.json` for stricter execution isolation.

### Fixed
- **P0: Screenshot Double-Wrapping** — `GET_SCREENSHOT` response no longer double-wraps `dataUrl`; screenshots flow directly to the popup.
- **P0: Element Picker State Lost** — Selected element/screenshot state now persisted in Zustand with `persist` middleware; survives tab switch and popup close.
- **P0: Side Panel Bricked** — Removed `chrome.sidePanel.setOptions({ enabled: false })` call that globally disabled the side panel after every save.
- **P0: QuickActions Legacy Path** — "Save Page" in QuickActions now routes through the unified `SAVE_CAPTURE` pipeline instead of the legacy `SAVE_PAGE` flow.
- **Cross-Tab Metadata Leakage** — Context-menu link saves now guard against extracting metadata from the wrong tab via `sameDocumentUrl()`. Only fetches metadata when `sourceUrl` matches the active tab.

### Changed
- **Alarm Handler Deduplication** — Offline queue flush response branches collapsed from four to two.
- **`saveHighlightFromContext` Unified** — Now delegates capture to the offscreen document via `delegateCapture()`, consistent with all other save paths.
- **`flushQueueItem` Planner Fix** — Corrected to call `planQueueFailure` (which returns `{ action }`) instead of `planBackgroundSaveFailure` (which has no `.action`).

### Verification
- `npm test` → **129 passed** (11 test files)
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `web-ext lint --source-dir=dist-firefox --self-hosted` → **0 errors**, 8 warnings (same pre-existing set as v2.3.0)

---

## [2.3.0] — 2026-05-22

### Added
- **Visual Element Picker** — Click the 🎯 "Element" button in QuickActions to enter element-selection mode on the page. Hovering highlights page elements with a purple glow; clicking captures the element as rich Markdown. Press Escape to cancel.
- **Screenshot Capture** — 📸 "Screenshot" button in QuickActions captures the visible viewport as a PNG image and attaches it to the capture.
- **Site-Specific Interpreters** — YouTube (video metadata from Schema.org), GitHub (repo stars, language, license, description), product pages (price, brand, rating), and scholarly articles (abstract, DOI) are now automatically detected and enriched with structured metadata.
- **Side Panel Mode** (Chrome only) — Press `Ctrl+Shift+P` or use the right-click context menu to open Glassy as a persistent side panel that stays open while browsing. Falls back to the popup on Firefox.
- **Content Preview** — "Preview Content" button in Smart Save renders the extracted page Markdown as rich formatted HTML with word count and reading time estimates. Toggle between Rendered and Raw (editable) modes before saving.
- **Duplicate Pre-Flight Check** — Pages already saved to Glassy show a green "Already saved" banner on popup open, with the option to save again (update).
- **Undo Save** — After saving, an "Undo" button appears in the success toast for 8 seconds, allowing instant deletion of the last capture.
- **Tag Intelligence** — Local tag frequency tracking ranks autocomplete suggestions by usage count. Keyword extraction fallback for AI auto-tag when server-side inference is unavailable.
- **Skeleton Loading UI** — Shimmer placeholders replace the spinner during data loading.
- **Accessibility Styles** — Focus indicators, skip-link, `prefers-reduced-motion`, `prefers-contrast`, and screen-reader-only utilities.
- **Screenshot Preset** — 📸 content type available in Smart Save preset grid.

### Changed
- `extractPageMeta()` is now async to support site-specific interpreters.
- BookmarkCard and SmartSavePanel are more keyboard-navigable with visible focus rings.
- QuickActions layout expanded from 2 columns to 4 (Save Page, Screenshot, Element, AI Summary).

### Verification
- `npm test` → **129 passed** (11 test files)
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `web-ext lint --source-dir=dist-firefox --self-hosted` → **0 errors**, 8 warnings (3 pre-existing React innerHTML, 4 sidePanel API not in Firefox — expected, 1 data_collection_permissions advisory)

---

## [2.2.2] — 2026-05-07

### Fixed
- **"Have to log in every time"** — the JWT token and active-account selection now live in `chrome.storage.local` instead of `chrome.storage.session`. Chrome's session storage is wiped on every browser restart, which forced users to re-authenticate on every cold start; with this change the session persists until the JWT's own `exp` claim elapses or the user explicitly signs out. A one-shot migration in `getToken()` promotes any legacy session-stored token to local storage so existing users aren't logged out by the upgrade. Both stores are still cleared on `clearAuth()` for belt-and-braces hygiene.

### Changed
- **Login screen polish** — removed the redundant in-card brand badge (the header chip already shows the Glassy lockup), tightened the heading copy, increased form spacing, and added a "You'll stay signed in on this device." subtext under the Sign in button so the persistence behaviour is visible to users.

### Verification
- `npm test` → **129 passed**, including new `auth.test.js` cases asserting local-storage persistence and the legacy-token migration.
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)

---

## [2.2.1] — 2026-05-05

### Fixed
- **429 retry handling** — API calls now retry once after HTTP 429 responses, honoring `Retry-After` values expressed as seconds or HTTP dates and capping the wait at 10 seconds. This keeps background saves and popup actions aligned with the server's rate-limit backoff contract instead of failing immediately during short bursts.

### Release
- Chrome and Firefox package metadata now report v2.2.1, including `manifest.json`, `manifest.firefox.json`, `package.json`, and `package-lock.json`.

### Verification
- `npm test` → **128 passed**
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `npm run zip` → `glassy-companion-v2.2.1.zip` (271 KB)
- `npm run zip:firefox` → `glassy-companion-v2.2.1-firefox.xpi` (271 KB)
- `web-ext lint --source-dir=dist-firefox --self-hosted` → **0 errors**, 3 warnings

## [2.2.0] — 2026-05-05

### Added
- **Firefox support** — `manifest.firefox.json` adds `browser_specific_settings.gecko` (`id: companion@glassy.fyi`, `strict_min_version: 121.0`) and switches to the `background.scripts` array form required by CRXJS's Firefox path. No source-code changes were needed: every `chrome.*` API used is available and promise-returning in Firefox MV3. `vite.config.js` selects the Firefox manifest when `--mode firefox`, emits to `dist-firefox/`. `web-ext lint` reports **0 errors** against the built artifact.
- **Capture rules pre-population** — `useAppState` now fetches `/api/capture-rules` on popup open and evaluates them against the active page URL. If any rule matches, its `contentType`, `projectId`, `tags`, and `publicCandidate` are passed as defaults to `SmartSavePanel`, automatically seeding the form before the user interacts with it.
- **AI auto-tag toggle in SmartSavePanel** — a new checkbox ("AI auto-tag") lets users enable or disable Glassy's server-side tag inference per-save. Defaults to `true` and is included in the capture payload as `aiAutoTag`.
- **Highlight context menu item** — a "Highlight selection in Glassy" entry now appears in the right-click context menu for any text selection. Triggering it ensures the page is saved (or finds the existing capture on 409), then calls `POST /api/ext/bookmarks/:id/highlights` with the selected text.
- **Richer Markdown formatter** — `src/content/formatter.js` handles tables (with header detection + column padding), fenced code blocks with language auto-detection, `<figure>`/`<figcaption>`/`<picture>`, GitHub-style task-list checkboxes, `<mark>` (`==…==`), `<kbd>`, `<del>`/`<s>`/`<strike>` (`~~`), `<sup>`, `<sub>`, `<h5>`/`<h6>`, and ordered lists that honour the `start` attribute.
- **Comprehensive error UX in QuickActions** — the AI summary action now surfaces three distinct error messages ("Can't read this page (try a regular http(s) page).", "No summary returned.", and the raw error message for unexpected failures) with a dismissible error toast.

### Changed
- **Route unification: quick and smart saves both use `SAVE_CAPTURE`** — `SaveView.handleSave` now always dispatches `SAVE_CAPTURE` when the payload has a `captureMode`, routing through the canonical `POST /api/captures` surface. The legacy `SAVE_BOOKMARK` dispatch is retained only for bare bookmark payloads without a captureMode.
- **`BookmarkCard` emits the full canonical `CaptureItem` shape** — quick saves now send `sourceUrl`, `canonicalUrl`, `coverImageUrl`, `favicon_url`, `siteName`, `author`, `publishedAt`, `contentType`, `captureMode: 'quick'`, `status: 'inbox'`, `aiAutoTag`, and `visibleTags`/`systemTags` instead of the legacy bookmark-only fields.
- **`backgroundSave` failure path is fully branched** — the service worker now handles `auth` (queue + "Sign in again" notification), `duplicate` (silent), `entitlement` ("Upgrade required"), `gone` ("Account unavailable"), and a generic fallback with the raw error message. Previously all failures produced a single generic notification.
- **`ApiError` carries the parsed response body** — `ApiError` now accepts a `body` parameter and stores it as `this.body`. `apiFetch` parses the error body once and passes it through, allowing callers (e.g. `saveHighlightFromContext`) to read the existing `id` out of a 409 response without a second fetch.
- **Badge skipped on duplicate saves** — `saveCaptureFromPopup` (and `saveBookmarkFromPopup`) now gate `updateBadge(1)` on `!result?.duplicate`, so seeing the "Already Saved" toast no longer increments the badge.
- **`savedUrlCache` cleared on LOGOUT** — prevents a re-login on a different account from showing the previous user's saved-state checkmarks on tab badges.

### Fixed
- **Duplicate `formatMarkdown` export removed** — the formatter rewrite accidentally left two identical `export function formatMarkdown` blocks; the duplicate was removed, resolving the `SyntaxError: Identifier 'formatMarkdown' has already been declared` test failure.
- **`SaveView` surfaces duplicate flag from server** — when `saveCaptureFromPopup` returns `{data: {duplicate: true}}` the popup now calls `setDuplicate()` so the "Already Saved" toast is shown correctly.

### Tests
- **10 new formatter unit tests** covering table rendering, code-fence language tags, figure/figcaption, task-list checkboxes, mark/kbd/del/sup/sub, and h5/h6.
- **`assemblePremiumMarkdown` shape test** — verifies author, source link, and personal-note sections are rendered in the SAVE_CAPTURE contentMarkdown.
- **SAVE_CAPTURE 409 → duplicate** — asserts that the result carries `{data: {duplicate: true}}` and that the badge update is skipped.
- **Rules engine additions** — tag-merging across multiple matching rules (dedup), `publicCandidate` propagation, and path-only rule matching.

### Verification
- `npm test -- --run` → **128 passed** (0 failed, 0 skipped)
- `npm run build` → ✓ Chrome artifact (`dist/`)
- `npm run build:firefox` → ✓ Firefox artifact (`dist-firefox/`)
- `npm run zip` → `glassy-companion-v2.2.0.zip` (271 KB)
- `npm run zip:firefox` → `glassy-companion-v2.2.0-firefox.xpi` (271 KB)
- `web-ext lint --source-dir=dist-firefox --self-hosted` → **0 errors**, 2 React-internal `innerHTML` warnings, 1 notice

---

## [2.1.0] — 2026-05-03

### Added
- **Canonical capture integration** — the extension now treats structured saves as first-class `CaptureItem` payloads against the dashboard's canonical capture surface: `POST /api/captures`, `GET /api/capture-rules`, `PATCH /api/items/:id`, and `POST /api/items/:id/promote`.
- **Routing regression coverage** — added tests for context-menu link saves and offline page replay to lock in the new capture/document behavior.
- **Formatter + rule engine coverage** — new tests cover absolute URL formatting in markdown output and stricter domain/path rule evaluation.

### Changed
- **Release metadata aligned to 2.1.0** — `manifest.json`, `package.json`, docs, and release-facing UI now report the same version.
- **Rule evaluation is stricter and safer** — domain rules now match exact domains/subdomains instead of lookalike suffixes, path rules combine correctly with domain rules, and invalid URLs return an empty routing result instead of throwing.
- **HTML formatting resolves live URLs** — markdown conversion now uses resolved `node.href` / `node.src` values so relative links and images are preserved as absolute URLs in captures.

### Fixed
- **Queued page/document saves now replay through `saveDocument()`** — offline page saves no longer fall through the queue flusher as notes.
- **Link context-menu saves no longer scrape the surrounding page** — background capture now checks whether the target URL matches the active tab before requesting page metadata/content, preventing link saves from inheriting the wrong title or body.

### Verification
- `npm test -- --run` → **114 passed**
- `npm run build` → success

## [2.0.5] — 2026-04-28

### Added
- **Offline queue size cap** (`MAX_QUEUE_SIZE = 200`) — `src/lib/offlineQueue.js` now refuses new enqueue requests once the queue holds 200 items, throwing a typed `QueueFullError` (code `QUEUE_FULL`). Background save handler in `src/background/service-worker.js` catches this and surfaces a "Glassy — Queue Full" notification instead of silently failing or eventually tripping `chrome.storage.local` quota. Older queued items are preserved; new saves are dropped with user feedback.
- **Response body size guard** (`MAX_RESPONSE_BYTES = 5 MiB`) — `apiFetch` in `src/lib/api.js` now reads response bodies via `text()` first, bounds them at 5 MiB, and throws `ApiError(413, 'Response too large.')` if exceeded. Protects the popup process from a rogue/oversized API response ballooning extension memory. Falls back to `res.json()` for callers/mocks that only implement `json()`.

### Fixed
- **`activeAccountId` race on JWT expiry** — `apiFetch` previously ran `getToken()` and `getApiContext()` in parallel via `Promise.all`. `getToken()` may call `clearAuth()` when it detects an expired JWT, which removes `activeAccountId` from session storage; the parallel read could therefore see a stale `activeAccountId` and send the next request with the wrong account header. Sequenced the calls so `getToken()` completes (and any `clearAuth()` runs) before `getApiContext()` reads the active account.

### Removed
- **`build:firefox` script** — removed in v2.0.5; fully re-added in v2.2.0 with Firefox manifest, CRXJS `browser: 'firefox'` config, and separate `dist-firefox/` output.

---

## [2.0.4] — 2026-04-26

### Fixed
- **Saves no longer retry forever for deleted accounts** (P1-11) — `classifySaveError` in `src/background/savePolicy.js` now treats HTTP `410 Gone` (`ACCOUNT_INACTIVITY_DELETED`) as a terminal `gone` outcome. `planBackgroundSaveFailure` returns `{ queue: false }` and `planQueueFailure` returns `{ action: 'drop' }` for this kind, so a queued save against a server-side-deleted account is dropped instead of retried indefinitely.
- **`activeAccountId` is session-scoped** (P2-15) — `getActiveAccountId` / `setActiveAccountId` / `getApiContext` in `src/lib/auth.js` now read from and write to `chrome.storage.session` instead of `chrome.storage.local`. The active-account choice now tracks the JWT lifetime instead of persisting across browser restarts, removing a class of "wrong account selected after restart" bugs. `clearAuth` still removes the legacy `chrome.storage.local` key so users upgrading from 2.0.3 are migrated cleanly.

---

## [2.0.3] — 2026-04-22

### Fixed
- **SAVE_PAGE no longer fails on SPAs / auth-gated / Cloudflare-protected pages** — the popup's "Save page" action previously sent only `{url, title}` to the server, which then re-fetched the URL and ran Mozilla Readability. For single-page apps (Twitter/X, Reddit, Gmail) the server received an empty JS shell, for auth-gated pages it received a login redirect, and for Cloudflare-protected pages it received a challenge page — all of which caused Readability to return null and the request to fail with a 422 "Could not extract readable content" error. The popup now extracts the page's visible text via the existing `GET_PAGE_TEXT` content-script message and includes it in the SAVE_PAGE payload. The server route `/api/ext/documents` now has two paths: when client-extracted content is present it is saved directly (skipping the URL re-fetch), otherwise it falls back to the original Readability flow for traditional articles.

---

## [2.0.1] — 2026-04-17

### Fixed
- **Offline queue `'page'` type now flushes correctly** — the queue flush loop in `service-worker.js` previously sent queued page-save items to `saveNote()` (wrong API call). Added an explicit `'page'` branch that correctly routes to `saveDocument()`.
- **`handleSummarize` callback/promise mismatch** — `QuickActions.jsx` was using the old callback-based `chrome.tabs.sendMessage(id, msg, callback)` API inside an `async` function. Errors thrown inside the callback couldn't propagate to the outer `try/catch`. Replaced with the promise-based form and a `finally` block for reliable `setSummaryLoading(false)` cleanup.
- **`setSaved` unused parameter removed** — `useAppState.js` declared `setSaved((url) => ...)` but never used `url`. Parameter removed to eliminate dead code and misleading intent.
- **Tags sent as array** — `BookmarkCard.jsx` was sending `tags: tags.join(',')` (comma-separated string) to the API. Server `sanitizeTags()` accepted both formats but the canonical type is an array. Now sends `tags: tags` directly.

### Changed
- **Permissions cleanup** — removed unused `"offscreen"` and `"sidePanel"` permissions from `manifest.json`.
- **API call batching** — `api.js` now batch-reads `baseUrl` + `activeAccountId` in a single `chrome.storage.local.get()` via `getApiContext()`, replacing three sequential storage reads per request.
- **Badge debounce** — `tabs.onActivated` and `tabs.onUpdated` now use a 250 ms per-tab debounce before calling `checkSavedPageBadge()` to avoid flooding the API on rapid tab switching.
- **Badge batch update** — `saveAllTabsFromPopup()` accumulates a saved count and calls `updateBadge(saved)` once instead of once per tab.
- **Search debounce** — `SearchView.jsx` search input debounce increased from 300 ms to 500 ms.

### Added
- **`getApiContext()` helper** — new export in `auth.js` that reads `baseUrl` and `activeAccountId` in a single storage call.
- **`API_PATHS` completeness** — `highlights`, `highlightsDelete`, `tags`, `documents`, and `searchBookmarks` paths added to `constants.js`. All extension API endpoints are now centralized.
- **`searchBookmarks` path comment** — clarifies that the search function intentionally uses the `/api/keep/bookmarks` surface (which natively supports `?q=` full-text search) rather than the ext API.

---

## [2.0.0] — 2026-04-16

### Added
- **Full Page Save** — new `SAVE_PAGE` message handler calls `saveDocument()`, which POSTs to `/api/ext/documents`. The server runs Mozilla Readability on the submitted HTML and stores the parsed article content (up to 200 KB).
- **Content extraction pipeline** — `extractor.js` content script now exports `getSelectionHtml()` (TreeWalker-based, preserves heading/list/code/blockquote structure) and `getPageText()` (full visible text). New message types `GET_SELECTION_HTML` and `GET_PAGE_HTML` allow the service worker to request these from any tab.
- **HTML selection save** — `CTX_SAVE_SELECTION` context-menu handler now requests full HTML from the content script before saving, falling back to plain text.
- **`ErrorBoundary` component** — wraps the entire popup UI; catches React render errors and shows a "Try again" screen instead of a blank panel.
- **`saveDocument()` API function** — new export in `api.js` that POSTs `{ url, title, html, text }` to `/api/ext/documents`.
- **`/api/ext/documents` server route** — new POST endpoint in `extensionRoutes.js`: accepts HTML body, runs Readability, stores result; enforces 200 KB limit and requires auth.
- **103-test suite** — three new test files added:
  - `src/lib/__tests__/auth.test.js` — 23 tests covering JWT expiry, HTTPS enforcement, email validation, network errors
  - `src/content/__tests__/extractor.test.js` — 11 tests covering message handlers, HTML extraction, meta extraction (jsdom environment)
  - `src/background/__tests__/service-worker.test.js` — 17 tests covering all message handler types and offline queue flush logic

### Changed
- **React 19.0.0** — popup upgraded from React 18 to React 19; `react`, `react-dom`, `@types/react`, `@types/react-dom` all updated.
- **Zustand 5** — state management library added (`^5.0.0`); popup index wraps `<Popup />` in `<ErrorBoundary>`.
- **`api.js` hardened** — `AbortController` timeout (30 s) on every fetch; HTTPS-only enforcement (`setBaseUrl` rejects non-HTTPS); 1-retry on 5xx/network errors; `ApiError` class exported.
- **`auth.js` hardened** — `getToken()` checks JWT `exp` claim and clears expired tokens automatically; `setBaseUrl()` rejects non-HTTPS URLs; `login()` validates email format before sending.
- **Offline queue flush lock** — `service-worker.js` uses a module-level `flushLock` flag to prevent concurrent queue flushes when alarms fire close together.
- **Note limit raised** — `/api/ext/notes` now accepts up to 50,000 characters (previously 10,000) and `html` as a valid `content_format`.
- **`QuickActions.jsx` redesigned** — "Save page" button added; broken "Save Selection" and "Open Tab" buttons removed.

### Removed
- **`SettingsPanel.jsx`** — legacy monolithic settings component removed; settings UI lives in `SettingsView.jsx`.

---

## [1.2.1] — 2026-04-04

### Fixed
- **Multi-account auth** — `verifyToken()` now sends `X-Account-Id` header and persists the active account ID so subsequent API calls are correctly scoped
- **Note content format** — notes saved from the Quick Note Composer now include `content_format: 'markdown'` to align with the dashboard's rendering
- **Price display** — service-worker notification updated to reflect the correct $15 Glassy Keep price

### Changed
- Note composer placeholder updated: "Capture a note... Markdown and pasted links are preserved."
- Character count footer now shows "Markdown supported • ⌘+Enter to save"

---

## [1.2.0] — 2026-03-30

### Added
- **Quick Note Composer** — new "Note" tab in the popup for capturing thoughts, with title, rich textarea (10k char limit), Cmd/Ctrl+Enter shortcut, character count, and draft auto-save (500ms debounce to `chrome.storage.local`)
- **Link to Current Page** — toggle in Note view attaches the active tab's URL, title, and favicon to saved notes
- **Tag Autocomplete** — `TagEditor` now fetches all tags from the server and shows a filtered dropdown as you type, with arrow-key navigation
- **Inline Collection Create** — "+ New collection" button inside `CollectionPicker` dropdown with inline name input
- **Saved Page Badge** — green "✓" badge on the extension icon when the active tab URL is already saved to Keep, with in-memory cache (500 entries)
- **AI Summary Display** — `SummaryCard` component renders AI-generated summaries with Copy and Save-as-Note actions
- **Quick Note Keyboard Shortcut** — `Ctrl+Shift+N` / `⌘+Shift+N` opens popup directly to Note view
- **Quick Note Context Menu** — right-click "New Glassy Note" opens popup in note mode
- **GET_QUEUE_LENGTH message** — service worker responds with offline queue count for logout confirmation
- **New API functions** — `updateBookmark`, `deleteBookmark`, `fetchHighlights`, `createHighlight`, `deleteHighlight`, `fetchTags`, `createCollection`
- **Tags cache** — `getTags()` / `invalidateTags()` with 10-minute TTL in `cache.js`
- **Test suite** — 3 new test files: `api.test.js` (9 tests), `cache.test.js` (13 tests), `useExtensionBridge.test.js` (9 tests); total suite now 44 tests

### Changed
- **Popup architecture** — decomposed ~500-line `Popup.jsx` monolith into `AppShell` + `useAppState` hook + 4 view components (`SaveView`, `NoteView`, `SearchView`, `SettingsView`); Popup.jsx reduced to ~80 lines
- **Tab navigation** — popup now has Save / Note / Search tabs in the header, with active tab indicator
- **Logout confirmation** — `SettingsView` checks offline queue length before logout and warns if items would be lost
- **Error handling hardened** — `apiFetch` now wraps `fetch()` in try/catch for network errors and handles non-JSON responses; `SearchView` shows error state instead of silent empty results; `SummaryCard` shows clipboard failure feedback; `NoteView` handles `chrome.storage` errors on draft restore; `SettingsView` catches mount-time failures
- **Tag normalization** — `TagEditor` now uses a shared `normalizeTag()` function for consistent input and autocomplete comparison

### Fixed
- **AI Summary display** — `QuickActions` now stores and renders AI summary results via `SummaryCard` (previously called API but never displayed result)
- **429 rate limiting** — `savePolicy.js` now classifies HTTP 429 as "retryable" instead of "fatal"

### Permissions
- Added `sidePanel` and `scripting` permissions to `manifest.json`
- Added `quick-note` command (`Ctrl+Shift+N` / `⌘+Shift+N`)

---

## [1.1.1] — 2026-03-10

### Changed
- **UpsellCard price** (`src/popup/components/UpsellCard.jsx`): Updated displayed Glassy Keep price from `$9` to `$15`.

### Documentation
- **README version badge** updated to `v1.1.0`; Save All Tabs and Quick Search added to feature table and "What's New" section.

---

## [1.1.0] — 2026-03-09

### Added
- **Save All Tabs** — new button in popup header saves every HTTP/HTTPS tab in the current window to Glassy Keep; duplicate tabs are silently skipped, badge count incremented for each saved tab
- **Quick Search** — search bar in popup lets users find existing Keep bookmarks without opening the dashboard; results rendered inline with title + domain
- **Search API** — `searchBookmarks(query)` added to `src/lib/api.js`; background message handler `SEARCH_BOOKMARKS` wired in service worker

### Changed
- Background service worker now imports and dispatches `saveBookmark`, `saveNote`, and `searchBookmarks` from `api.js`
- Popup header layout updated to accommodate new action buttons

---

## [1.0.3] — 2026-03-09

### Fixed
- **Corrected production API URL** — extension was pointing at the wrong domain;
  updated to `https://glassy.fyi` (`03b2d25`)
- **Form accessibility** — improved label/input associations in `LoginCard` and
  `BookmarkCard` for screen-reader compatibility (`fa26ee1`)

### Changed
- Synchronized `package.json` version to match `manifest.json` (`9018f17`)

---

## [1.0.2] — 2026-03-06

### Fixed
- **Hardened background save handling** — rewrote `service-worker.js` to handle
  offline queuing and retry logic more robustly; added `savePolicy.js` module for
  configurable save behaviour
- **Offline queue** — added `src/lib/offlineQueue.js` with full test coverage
  (`src/lib/__tests__/offlineQueue.test.js`)

### Added
- `src/background/savePolicy.js` — dedicated save-policy module with tests
  (`src/background/__tests__/savePolicy.test.js`)

---

## [1.0.1] — 2026-02-15

### Fixed
- **Auth check shape mismatch** — popup was always redirecting to login on every
  open; fixed `authenticated` vs `ok` property check
- **Save Selection** — `GET_SELECTED_TEXT` handler was missing from content script;
  Save Selection button in QuickActions was silently doing nothing
- **CSS path** — corrected CSS link in `popup/index.html`
  (`./styles/popup.css` was incorrect)

### Added
- Extension icons (`assets/`) — 16/32/48/128 px indigo sparkle PNGs
- `scripts/zip.js` — native Node zip packager (no external dependencies)
- `showNotifications` added to `DEFAULT_SETTINGS` (was orphaned reference)
- `LICENSE` — MIT

### Changed
- `package.json` set to `"type": "module"` for clean ESM
- OG image height normalized to 100px (consistent with container)
- `BookmarkCard` title field now syncs when `pageMeta` hydrates
- Bumped version to `1.0.1` in `manifest.json` and `package.json`

---

## [1.0.0] — 2026-02-14

Initial release of Glassy Companion.

### Features
- Save current page to Glassy dashboard with one click
- Save selected text as a highlight
- QuickActions popup for fast note capture
- Offline queue with automatic retry when dashboard is unreachable
- JWT authentication synced with Glassy dashboard session
- Built with Vite + React; packaged as Manifest V3 Chrome extension
