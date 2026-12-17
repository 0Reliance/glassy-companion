# Glassy Companion — Extension Internals

**Version:** 2.20.0
**Platform:** Manifest V3 browser extension (Chromium and Firefox release builds)
**Last Updated:** September 26, 2026

> **v2.20.0 the manifest is the single source of truth (2026-09-26):** The extension no longer probes the
> server per-feature. `lib/serverContract.js` reads `/api/capabilities` once, caches it 30s under a key that
> carries the base URL (so switching servers is a cache miss by construction), dedupes concurrent callers,
> returns stale-on-error, and fails closed only when there is nothing cached and the fetch failed. Every
> predicate reads `=== true`, so an ABSENT manifest key fails closed exactly like a false one — which matters
> because cloud publishes no `mcp.mounted` at all. This deleted `interpretStatus()` and the raw `/mcp/status`
> probe: that probe demanded a `mounted` field the endpoint has never emitted in any glassy-dash commit, so the
> AI Tools (MCP) section was unreachable on every server, worst on the appliance it exists for.
>
> **Capability vs liveness is now a hard line.** Capability is static per instance and gates whether a surface
> EXISTS (Vault tab, MCP section, Bridge section, notification badge). Liveness is dynamic per feature and gates
> its STATE (`lib/obsidianStatus.js`, shared and cached, replacing four independent `getObsidianStatus()` calls
> per popup open). Conflating them is what left the Vault tab rendering on cloud while the dashboard hid it.
> The vault gate is a conjunction — `capabilities.vault.available && user.obsidian_enabled` — matching
> glassy-dash `Sidebar.jsx`. `src/lib/__tests__/surfaceGateGuard.test.js` fails if any of this regresses.
>
> **Auth destruction is a decision, not a transport side effect.** `apiFetch` takes `authPolicy`; background
> lanes (`fetchUnreadNotifications`) report `SESSION_EXPIRED` and leave the session alone, so an advisory badge
> poll can no longer silently log the user out. `lib/sessionWatch.js` subscribes to token removal so the popup
> routes to login instead of stranding a logged-in shell. Requires glassy-dash v2.40.2+ for `mcp.mounted` and
> v2.40.5+ for `capabilities.vault`; against older servers both fail closed.

> **v2.21.8 (2026-12-17):** The offline-sync alarm exists only while saves wait (`syncOfflineAlarm`). Sign-out clears account-scoped caches and drafts. `"incognito": "not_allowed"`. Dead code removed (tagIntelligence, SAVE_PAGE, delegateCapture, dequeue/incrementAttempts).
>
> **v2.21.7 (2026-12-17):** The offline queue keeps a save until it sends. A retryable failure backs off per item (1, 2, 4 … 60 min, `offlineQueue.retryDelayMs`) and ends that flush pass; nothing is dropped for failing. Each item records `baseUrl` and `accountId` and is sent there (`apiFetch` takes an `accountId` option); items for another server wait. Queue writes run one at a time. Permanent refusals and storage trims raise a notification. The worker answers content scripts only for screenshots and error reports, and one `isAllowedServerUrl` (urlUtils.js) checks the server address by host.
>
> **v2.21.6 (2026-12-05):** The offscreen document is gone. It never ran (the extension doesn't ask for the `offscreen` permission, decided 13 Nov 2026), so every capture, queue flush, crop and Obsidian bridge call already took the worker path. The bridge now keeps one SSE connection (the 30-second alarm used to open another each tick), and Test connection calls Obsidian directly instead of asking the missing document. Notes below that describe the offscreen document are history.

> **v2.18.0 bridge transport v2 (2026-08-27):** The Obsidian Bridge now carries vault WRITES, closing the glass-pane follow-up with glassy-dash. Until now the SSE proxy payload was `{requestId, method, path, body}` with a JSON-object body and no headers — every raw-markdown write (PUT checkbox toggles, PATCH add-under-heading, daily-note append, push-to-vault) fell back to the direct server→Obsidian path and 502'd on containerized self-host where only the bridge can reach Obsidian. Now: (1) the payload may carry `headers` + a raw-string `body`; both the offscreen handler (`handleBridgeProxyRequest`) and the legacy in-SW fallback forward them through `obsidianFetch`; (2) upstream response headers (ETag) relay back with the result POST so If-Match concurrency safety works via the bridge; (3) the subscribe URL advertises our version (`&extv=<version>`, because EventSource can't set headers) and the server gates transport v2 on companion ≥ 2.18.0 — older companions keep the proven v1 behavior. Also fixed: `obsidianFetch` no longer JSON-quotes string bodies or clobbers an explicit `Content-Type: text/markdown` with `application/json` — that had corrupted the extension's direct capture-to-vault push (`obsidianPush.js`) independent of the bridge. New `obsidianFetch` unit suite covers all four behaviors. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.14.0 install fix (2026-07-25):** The v2.14.0 release shipped with a critical install failure — `Service worker registration failed. Status code: 15` + `Uncaught TypeError: M.call is not a function`. THREE root causes, all fixed: (1) `service-worker.js` used `chrome.runtime.onSuspend?.(callback)` — this invokes the `ChromeEvent` OBJECT as a function via optional-call. esbuild compiles `?.()` to `M.call(...)`, and Event objects have no `.call` method → the SW throws on every startup. Fixed by using `onSuspend.addListener(callback)` (the standard pattern). (2) `vite.config.js` `manualChunks.ui-components` pinned popup source files → rollup hoisted React core into the SW's import graph → SW tried to evaluate React/DOM in WorkerGlobalScope. Fixed by function-form `manualChunks(id)` that only splits `node_modules`. (3) `obsidianBridge.js` had 3 `await import()` dynamic imports → Vite injected a side-effect `import"./preload-helper-*.js"` (DOM-touching) into the SW bundle. Fixed by converting to static imports. See **Build System Safety Rules** at the end of this doc.
> **v2.14.0 fixes:** Obsidian Bridge deep-fix for self-host WSL2. 8 bugs fixed: (1) `optional_host_permissions` broadened from Obsidian-only ports to any localhost port — was the prime WSL blocker; (2) offscreen doc existence now verified via `chrome.runtime.getContexts()` instead of trusting a stale cached flag; (3) `onSuspend` no longer false-flips status to disconnected (offscreen doc owns the SSE, isn't evicted on SW suspend); (4) offscreen doc uses `peekToken()` (non-destructive) instead of `getToken()` which silently cleared auth on JWT expiry; (5) permission denial now surfaces a warning banner in the popup; (6) SSE auth migrated from `?token=JWT` to one-time ticket via `POST /api/ext/obsidian-bridge/ticket`. Server-side: bridge-first routing on self-host (20 route guards + aiContext + MCP proxy fixed — they bailed before checking the bridge, making it dead code when `obsidian_token` is NULL). See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.13.0 fixes:** Obsidian Bridge MV3 reliability — SSE EventSource moved from the service worker to a persistent offscreen document (Chrome MV3 evicts SWs after ~30s, silently killing the bridge). `connectSSEInServiceWorker()` retained as legacy fallback for Firefox <120. Test Connection now delegates to the offscreen document, reporting both SSE bridge status AND direct Obsidian fetch result. `POST /api/ext/obsidian-bridge/settings` syncs the extension's Obsidian URL to the server's `users.obsidian_url` on connect. `saveBridgeSettings()` triggers reconnect on URL/token change. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.12.0 adds:** Unified Save Card — `BookmarkCard.jsx` and `SmartSavePanel.jsx` are merged into a single `SaveCard.jsx` with progressive disclosure. The "⚙ Smart capture" toggle pill replaces the buried "Switch to Smart Save" button. Draft persistence extended with `contentType`, `isPublic`, `isPinned`, `aiAutoTag`, `smartExpanded` fields. Obsidian Bridge + push-to-vault, self-host CSP/LAN/Tailscale support. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.11.1 fixes:** Draft stale-data race in the save card and `NoteView`. Drafts now store `url` and are discarded when the saved URL differs from the current active tab, preventing the preview card from showing the previous page's title/image. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.11.0 adds:** Firefox Content Security Policy (matches Chrome without `wasm-unsafe-eval`), `STORAGE_QUOTA_ALARM` 6-hourly quota check with 80% warn / 95% critical auto-trim. See [CHANGELOG.md](../CHANGELOG.md) for details. NOTE: the `manualChunks` bundle splitting added in v2.11.0 was the source of install-failure root cause #2 above and has been replaced with function-form `manualChunks(id)`.
> **v2.10.0 adds:** KB 🧠 tab in the popup — `KbSearchView.jsx` with debounced hybrid search, source filter tabs (All / Bookmarks / Notes / Vault), corpus status banner, and relevance scores. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.9.0 adds:** Two-button main bar (Save Page + Screenshot), structured capture pipeline with 4 content types, direct service-worker screenshot routing, `ensureContentScript` fallback, and interpreter re-run on type change. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.8.0 adds:** Screenshot opens Smart Save immediately, SPA/app-page quality gate (200-char threshold), decorative image filtering. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.7.0 adds:** Multi-account capture with account picker, pre-login server selection, unsavable-URL guard. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.6.0 adds:** Region screenshot capture (drag-to-select overlay + DPR-accurate offscreen crop), structured image manifest (`images[]`) on captures so screenshots and element clips populate the app's native image gallery (hero + lightbox), and element-picker image harvesting with source attribution. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.5.0 adds:** Content-script error telemetry, reliable offline-queue flush (O(n) via `applyFlushOutcomes`), deferred screenshot upload with bounded backoff, instance-aware screenshot URLs, idempotent premium markdown with Canonical/Published metadata. See [CHANGELOG.md](../CHANGELOG.md) for details.
> **v2.4.0 adds:** Screenshot upload pipeline (base64 → server WebP → embedded markdown), popup crash fix (`saveStatus`), AI summarize fix (`executeTask`).
> **v2.3.x adds:** MV3 offscreen document architecture, shared capture modules, Visual element picker, site-specific interpreters, side panel (Chrome only).

Technical specification of every subsystem in the Glassy Companion browser extension.

---

## Tailscale architecture note

[Tailscale](https://tailscale.com/) is a WireGuard mesh VPN. When the Glassy
server and Obsidian are both on the same tailnet, the server can reach Obsidian
directly via the tailnet IP — the browser extension **Obsidian Bridge becomes
optional**, not required. This eliminates the entire bridge bug surface (SSE
cycling, MV3 service-worker eviction, WSL2 networking, auth-ticket races) for
tailnet users.

### URL allowlist (shipped v2.12.0)

The extension allows HTTP (no HTTPS required) for these "safe" server URLs:
`localhost`, `127.0.0.1`, `[::1]`, RFC1918 private ranges
(`10.x` / `172.16–31.x` / `192.168.x`), Tailscale CGNAT range (`100.64.0.0/10`),
and `*.ts.net` hostnames. Any other origin must use HTTPS. This is enforced in
`src/lib/api.js` (`apiFetch`) and `src/lib/auth.js` (`setBaseUrl`). Tests:
`src/lib/__tests__/api.test.js`, `src/lib/__tests__/auth.test.js`.

### `tailscale serve` and the trusted cert

`sudo tailscale serve --bg --https 443 http://localhost:3000` puts a trusted
Let's Encrypt cert in front of Glassy on `https://glassy.tailnet.ts.net`. Every
device on the tailnet gets a green-padlock cert with no Caddy, no public domain,
no port forwarding. The extension's `fetch()` to Obsidian (when the bridge is in
use) gets a trusted cert too — no self-signed cert errors, which were the
second-most-common support issue on WSL2.

### Bridge-optional model

| Path | Bridge needed? | When |
|------|:---:|------|
| Server → Obsidian direct via tailnet IP | ❌ | Both machines on the same tailnet |
| Server → Obsidian direct via `host.docker.internal` | ❌ | Native Linux / macOS (same host) |
| Server → Obsidian via browser extension bridge | ✅ | WSL2 (container can't reach Windows host), or Obsidian not on tailnet |

When the bridge is not needed, the extension still works for capture — it just
isn't proxying Obsidian traffic. The extension connects to whatever server URL
the user enters; `https://glassy.tailnet.ts.net` works identically to
`http://localhost:3000`.

### Cross-machine use case

Extension on laptop, Glassy server on homelab/NAS — Tailscale makes this
seamless. Install the extension on the laptop, point it at the homelab's tailnet
URL, and capture from anywhere on your tailnet. No code changes, no special
configuration.

---

## 1. Architecture Overview

Glassy Companion has evolved into a multi-mode capture system that handles structured and instant knowledge intake across Chromium and Firefox builds.

```text
┌──────────────────────────────────────────────────────────────────┐
│                     BROWSER CONTEXT                              │
│                                                                  │
│  ┌─────────────────┐    chrome.runtime     ┌──────────────────┐  │
│  │   POPUP (React) │ ◄──── messages ─────► │  SERVICE WORKER  │  │
│  │                 │                       │  (Background)    │  │
│  │  Unified Save   │    ┌─────────┐        │                  │  │
│  │  Card (toggle)  │    │ STORAGE │        │  Context Menus   │  │
│  │  Note / Search  │    │ local   │        │  Alarm Handler   │  │
│  │                 │    │ session │        │  Badge Manager   │  │
│  └────────┬────────┘    └─────────┘        │  Queue Flusher   │  │
│           │                                └────────┬─────────┘  │
│           │                                         │            │
│  ┌────────▼────────┐         │              ┌───────▼────────┐   │
│  │  CONTENT SCRIPT │         │              │   API CLIENT   │   │
│  │  (extractor.js) │         │              │   (api.js)     │   │
│  │        +        │         │              │                │   │
│  │  FORMATTER      │─────────┘              │  apiFetch()    │   │
│  │  (formatter.js) │                        │                │   │
│  └─────────────────┘                        └───────┬────────┘   │
│                                                     │            │
└─────────────────────────────────────────────────────┼────────────┘
                                                      │ HTTPS
                                              ┌───────▼────────┐
                                              │  GLASSY SERVER │
                                              │  /api/captures │
                                              └────────────────┘
```

### File Tree

```text
src/
├── background/
│   ├── service-worker.js       # Menus, keyboard relay, capture processing, queue flusher, region crop
│   └── savePolicy.js           # Error classification
├── content/
│   ├── extractor.js            # Structured extraction (Schema.org, main content) + error telemetry + region/element picker relays
│   ├── elementPicker.js        # Visual element picker; harvests images[] + adds "Clipped from {site}" attribution
│   ├── regionPicker.js         # Drag-to-select region screenshot overlay (tears down before capture, sends DPR)
│   └── formatter.js            # HTML-to-Markdown (Premium quality)
├── lib/
│   ├── api.js                  # Authenticated client for captures & items
│   ├── auth.js                 # JWT & session management
│   ├── cache.js                # TTL-based collections/tags cache
│   ├── capturePipeline.js      # Shared: buildCaptureItem — used by both offscreen and SW paths
│   ├── constants.js            # Endpoints & storage keys
│   ├── offlineQueue.js         # O(n) batch-flush via applyFlushOutcomes; SW is sole mutation owner
│   ├── presets.js              # Typed content definitions (Article, Video, etc.)
│   ├── rules.js                # Client-side rule engine (Domain/URL patterns)
│   ├── types.js                # JSDoc canonical schemas
│   └── urlUtils.js             # Shared: getHostname, sameDocumentUrl
└── popup/
    ├── Popup.jsx               # App entry
    ├── components/
    │   ├── SaveCard.jsx         # Unified capture card (progressive disclosure: essentials + smart toggle)
    │   ├── QuickActions.jsx      # Save Page + Screenshot actions
    │   └── AppShell.jsx          # Premium layout with obsidian layering
    └── views/
        ├── SaveView.jsx         # Renders SaveCard directly (no mode switch)
        └── ...
```

---

## 2. Canonical Capture Schema

Defined in `src/lib/types.js`.

- `sourceUrl` (string): Original capture URL.
- `title` (string): Extracted or edited title.
- `contentType` (enum): Preset (article, video, repo, bookmark).
- `captureMode` (enum): quick, smart, selection, highlight.
- `contentMarkdown` (string): Premium formatted Markdown output.
- `status` (enum): inbox, public_candidate, published.
- `visibleTags` (string[]): User tags.
- `systemTags` (string[]): Routing metadata (e.g., 'pinned').
- `note` (string): User-provided personal note.

---

## 3. Extraction & Formatting

**File:** `src/content/extractor.js` & `src/content/formatter.js`

1. **Heuristic Detection:** Finds the main content container (`<article>`, `main`, or high-density containers).
2. **Schema.org:** Parses JSON-LD and Microdata to extract precise author, publish date, and content types.
3. **Refined Converter:** `formatter.js` recursively walks the DOM to produce clean Markdown, preserving lists, code blocks, and headings while stripping noise (ads, nav, footers).
4. **Highlights:** Captures selection text along with CSS locators for future persistent rendering.

---

## 4. Design System (Premium Glassy)

**Palette:** Deep Obsidian (#08080c)
**Depth:** Multi-layered translucency using `backdrop-filter: blur(24px)`.
**Luminous Indicators:** Active tabs and primary actions feature violet/indigo glows and spring-based transitions.
**Layout:** Fixed 380px width, responsive preset grid with multi-line wrapping.

---

## 5. API Enhancements

- `POST /api/captures`: Ingests canonical `CaptureItem`.
- `GET /api/capture-rules`: Synchronizes site-specific routing rules.
- `PATCH /api/items/:id`: Manages lifecycle transitions (Archive, Pin, Promote).
- `/api/ext/*`: Continues to serve auth, collections, tags, notes, documents, bookmark search, and AI summary helpers alongside the canonical capture flow.

---

## 6. Image & Screenshot Pipeline (v2.6.0)

Captures now carry a structured image manifest so visual content becomes a first-class object in the app rather than a tiny inline thumbnail.

- **`images[]` manifest:** `CaptureItem` (`src/lib/types.js`) carries `images[]` (`{ url, src, name, width, height }`) and optional `screenshot` metadata. `SaveCard` populates `payload.images` for screenshot and element captures (only when Smart capture is expanded). The server stores these in `images_json`, and the app renders a hero image + lightbox.
- **Full-page / visible screenshot:** captured by the service worker via `chrome.tabs.captureVisibleTab`, deferred-uploaded by `SaveCard` at save time with a 3-attempt bounded backoff.
- **Region screenshot (drag-to-select):** `content/regionPicker.js` paints a dark overlay with a selection rectangle. On mouse-up it computes the rect, **tears the overlay down first** (waiting two animation frames so the overlay is never in the capture), then sends `CAPTURE_REGION` with the rect and `window.devicePixelRatio`.
  - The service worker captures the visible tab, then delegates cropping to the offscreen document via `chrome.runtime.sendMessage({ type: 'OFFSCREEN_CROP_IMAGE', dataUrl, rect, dpr })` (same `ensureOffscreen()` delegation pattern as capture processing — there is no custom port).
  - `offscreen/offscreen.js` scales the CSS-pixel rect by `dpr` and clamps to the captured image bounds before drawing to a canvas, so crops are pixel-accurate on HiDPI / retina / zoomed displays. Falls back to the uncropped viewport image if the offscreen doc is unavailable.
- **Element picker:** `content/elementPicker.js` collects every `<img>` URL inside the selected element into `images[]` and prepends a `> Clipped from {site}` attribution header to the Markdown.

---

## 7. Capture Reliability Notes (v2.5.0)

- **No silent capture loss:** `offscreen.js` previously called `planBackgroundSaveFailure` without importing it, causing a `ReferenceError` on every online-save failure. The missing import is now in place, so flaky-network failures are reliably queued for retry.
- **Content-script error telemetry:** `extractor.js` reports handler failures via `reportContentError()` and a `respondSync()` wrapper. A `CONTENT_SCRIPT_ERROR` message reaches a sink in the service worker. `GET_PAGE_META` has a `.catch()` — the popup no longer hangs on extraction failure.
- **O(n) offline-queue flush:** `applyFlushOutcomes({remove, increment})` applies all outcomes in a single read-modify-write. Items enqueued *during* a flush are preserved because the helper re-reads at apply time. The offscreen flusher is pure; the service worker is the single queue-mutation owner.
- **Instance-aware screenshot URLs:** `uploadCaptureImage()` resolves the server's host-relative path against the *configured* base URL, so screenshots embed the user's actual instance (glassy.fyi, self-hosted, or dev) rather than a hardcoded host. **CSP note (v2.16.0 fix):** the resulting URL is `http://localhost:PORT/uploads/captures/x.webp` on dev/self-host — `img-src` in the manifest MUST allow `http://localhost:* http://127.0.0.1:* http://*` (mirroring `connect-src`) or Chrome blocks the preview while the save itself succeeds. See Build System Safety Rule 6.
- **Deferred screenshot upload:** `SaveCard` no longer uploads the screenshot on mount. Upload is deferred to save time with a 3-attempt bounded backoff and inline error surfacing. Cancelling a capture never leaves an orphaned server-side image.
- **Idempotent premium markdown:** `assemblePremiumMarkdown()` skips re-prepending an already-assembled header and strips duplicate leading H1 from page-extracted content. Canonical and Published metadata lines are added.
- **Same-document guard:** link saves only request page metadata/content when the target URL matches the active tab, preventing cross-page contamination.
- **Offline replay coverage:** queued `page` and `document` items replay through `saveDocument()` rather than falling back to note creation.
- **Rule safety:** invalid URLs fail closed, and domain/path rule matching now requires the intended combination instead of broad substring matches.

---

## 8. Testing

**Framework:** Vitest 2
**Verification:** Playwright (Mock Chrome environment)

Total Tests: **170** (13 test files)
Coverage: API, Auth, Cache, Offline Queue (`applyFlushOutcomes` batch flush), Save Policy, Extractor + error telemetry, Formatter, Bridge, Screenshot upload pipeline, Offscreen document lifecycle.

---

## 9. Build System Safety Rules (learned from v2.14.0 install failure)

The v2.14.0 release shipped with a critical install failure caused by THREE separate bugs. All three were real and all three had to be fixed. These rules prevent recurrence.

### Rule 1: NEVER use `?.()` on Chrome event objects — use `.addListener()`

`chrome.runtime.onSuspend`, `onInstalled`, `onStartup`, `onMessage`, `contextMenus.onClicked`, `alarms.onAlarm`, `tabs.onActivated`, etc. are all `ChromeEvent` OBJECTS, not functions. They have a `.addListener()` method, not a `.call()` method.

Writing `chrome.runtime.onSuspend?.(callback)` compiles (via esbuild) to:
```js
(M = chrome.runtime.onSuspend) == null || M.call(onSuspend, callback)
```
At runtime, `M` is the Event object (not null), so `?.` does not short-circuit. `M.call(...)` throws `TypeError: M.call is not a function` because Event objects have no `.call` method. The SW fails to register → `Status code: 15` → the extension will not install.

**Always use:** `chrome.runtime.onSuspend.addListener(callback)` with a truthiness guard if the API may be absent.

### Rule 2: NEVER pin `src/popup/components/*` into `manualChunks`

Object-form `manualChunks` that lists source files (e.g. `ui-components: [resolve(..., 'AppShell.jsx'), ...]`) causes rollup to hoist shared dependencies (React core, lib functions like auth/api/cache) INTO that chunk. The service worker then imports its own lib helpers THROUGH that UI chunk, forcing React and DOM-touching UI code to evaluate in `WorkerGlobalScope` — which throws.

**Safe pattern:** function-form `manualChunks(id)` that ONLY splits `node_modules`:
```js
manualChunks(id) {
  if (id.includes('node_modules')) {
    if (id.includes('react') || id.includes('scheduler')) return 'vendor-react'
    if (id.includes('zustand')) return 'vendor-state'
  }
  // Never pin src/ files — let rollup place them with their importer
}
```

### Rule 3: NEVER use dynamic `import()` in code that ends up in the service worker bundle

Vite's `build-import-analysis` plugin sees dynamic `import()` calls and injects a side-effect `import"./preload-helper-*.js"` into the chunk. The preload-helper's top-level code calls `document.getElementsByTagName("link")` and `document.head.appendChild(...)` — DOM APIs that throw `ReferenceError: document is not defined` in `WorkerGlobalScope` → SW fails to register → `Status code: 15`.

`build.modulePreload: false` does NOT prevent this — that only controls the HTML-side polyfill, not the chunk-level `__vitePreload` injection. Vite's `getInsertPreload` gates on `!config.isWorker`, but CRXJS registers the SW as a regular Vite entry (not a Vite Worker), so `isWorker` is false and the helper IS injected.

**Fix:** convert all `await import()` in SW-reachable code to static imports. Safe as long as no circular dependency exists (verify before converting).

### Rule 4: ALWAYS verify the SW bundle after every rebuild

```sh
# SW must have ZERO 'M.call' (the onSuspend error)
grep -c 'M\.call' dist/assets/service-worker.js-*.js              # → 0
# SW must have onSuspend.addListener (correct event registration)
grep -oE 'onSuspend.*addListener' dist/assets/service-worker.js-*.js  # → present
# SW must have ZERO preload-helper references
grep -c 'preload-helper' dist/assets/service-worker.js-*.js   # → 0
# SW must have ZERO document./window. references
grep -cE 'document\.|window\.' dist/assets/service-worker.js-*.js  # → 0
# SW must have ZERO side-effect (bare) imports — grep for import" NOT just from"
grep -oE 'import"[^"]*"' dist/assets/service-worker.js-*.js | sort -u  # → empty
# Popup/sidepanel/offscreen HTML MUST keep modulepreload links (regression check)
grep -c 'rel="modulepreload"' dist/src/popup/index.html       # → 6
```

### Rule 5: Verify against the PUBLISHED artifact, not just the local dist

After `gh release upload --clobber`, download the asset from GitHub and re-verify. The local `dist/` and the published zip can diverge if the upload failed silently.

```sh
curl -sL -o check.zip "https://github.com/0Reliance/glassy-companion/releases/download/v2.14.0/glassy-companion-v2.14.0.zip"
unzip -q check.zip -d check
grep -c 'M\.call' check/assets/service-worker.js-*.js  # → 0
sha256sum check.zip  # must match local
```

### Rule 6: Keep `img-src` in lockstep with `connect-src` (learned from v2.16.0 CSP block)

The `extension_pages` CSP governs the popup, side panel, offscreen doc, AND the service worker. Chrome only enforces a *minimum* on `script-src`/`object-src`; every other directive (including `img-src`) is fully authorable. If `connect-src` allows `http://localhost:* http://127.0.0.1:* http://*` so the extension can talk to a self-host/dev server, then `img-src` MUST allow the same origins — because the server returns capture image URLs like `http://localhost:3010/uploads/captures/x.webp`, and the popup renders them via `<img src=...>`.

**Symptom of violation:** save succeeds (the POST is fine — `connect-src` allows it), but the image preview fails to load with `Loading the image 'http://localhost:3010/uploads/captures/...' violates the following Content Security Policy directive: "img-src 'self' https://* data: blob:".` The user perceives this as "save page throwing errors."

**Safe pattern:** whenever you add an origin to `connect-src`, add the same origin to `img-src`. Both manifests (`manifest.json` + `manifest.firefox.json`) must stay in sync:
```jsonc
"extension_pages": "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';
  img-src 'self' https://* http://localhost:* http://127.0.0.1:* http://* data: blob:;
  connect-src 'self' https://* http://localhost:* http://127.0.0.1:* http://*;
  style-src 'self' 'unsafe-inline'"
```

Also: every `<img src={remoteUrl}>` in popup/sidepanel JSX MUST have an `onError` handler that hides or swaps the element. Cross-origin hosts may set `Cross-Origin-Resource-Policy: same-origin`, returning `ERR_BLOCKED_BY_RESPONSE.NotSameOrigin` — which Chrome logs but the broken `<img>` stays visible without an `onError` fallback.

**Verify after every manifest change:**
```sh
grep -oE 'img-src [^"]*' dist/manifest.json   # must include http://localhost:* http://*
grep -oE 'connect-src [^"]*' dist/manifest.json  # must match
```

### Rule 7: og:image previews MUST use `object-fit: cover` (learned from v2.16.0 layout bug)

A page's `og:image` is **not guaranteed to match its declared `og:image:width`/`og:image:height`** — those meta tags are advisory hints for crawlers and are never validated against the actual file. Sites routinely serve a square or portrait image while declaring 1200×630 (Glassy's own `og-default.png` is 1024×1024 while declaring 1200×630).

If a popup image preview only constrains one dimension (e.g. `style={{ height: 110 }}` with no width and no `object-fit`), a non-16:9 image renders at its scaled natural width, leaving most of the container empty. The user perceives this as a "broken image" even though the image loaded successfully.

**Safe pattern for any header/preview `<img>` rendering a remote og:image or capture image:**
```jsx
<img
  src={pageMeta.og_image}
  alt=""
  style={{ width: '100%', height: '100%', objectFit: 'cover', objectPosition: 'center' }}
  onError={e => { e.currentTarget.style.display = 'none' }}
/>
```
Plus the container's `background` should be a brand gradient (not solid `#000`) so a hidden/failed image degrades gracefully to the empty-state rather than a black box.

Also: always guard favicon `<img>` with `{favicon_url && (<img .../>)}`. An empty `favicon_url` producing `<img src="">` renders Chrome's broken-image icon and `onError` does not reliably fire for an empty src. (See `NoteView.jsx` for the established pattern; `SaveCard.jsx` was migrated to match in the v2.16.0 layout fix.)

### Rule 8: Normalize server response envelopes before type-checking (learned from v2.17.1 release-gate review)

Server endpoints are free to wrap payloads (`GET /api/capture-rules` responds `{ rules: [...] }`). Extension code that type-checks the RAW response — e.g. `Array.isArray(await fetchCaptureRules())` — silently fails when the shape is a wrapper object, because `Array.isArray({rules:[...]})` is `false`. The capture-rules pre-population feature was dead this way from v2.2.0 to v2.17.0: no error, no log, just a feature that never fired.

**Safe pattern:** normalize at the boundary with a tiny, unit-tested helper, then consume the plain shape:
```js
// lib/rules.js — tested in rules.test.js
export function toRulesArray(payload) {
  if (Array.isArray(payload)) return payload
  if (payload && Array.isArray(payload.rules)) return payload.rules
  return []
}
```
Whenever wiring a NEW server endpoint into the popup, assert the exact response shape in a test (fixture from the real route contract), never assume bare arrays/objects.

### Rule 9: Queue-flush outcomes — one place decides (rewritten for v2.21.7)

The service worker does the whole flush (`flushOfflineQueue`): it sends each due item for the current server, asks `planQueueFailure` (savePolicy.js) what a failure means, and then applies every outcome in one `applyFlushOutcomes({ remove, increment, now })` call under the queue lock, so saves queued during the flush are kept.

| Outcome | Policy action | Worker action |
|---|---|---|
| Synced | — | remove |
| Refused for good (duplicate, entitlement, gone, other errors) | `drop` | remove, then one notification (`notifyDroppedSaves`) |
| Retryable (5xx, network, 429, no status) | `retry` | only this item: `attempts + 1`, `nextAttemptAt = now + retryDelayMs(attempts)` (1, 2, 4 … 60 min); stop this pass |
| Signed out / wrong server address (401, `INSECURE_SERVER_URL`) | `pause` | stop this pass, nothing changed |

There is no attempt limit: a retryable save is never dropped for failing (the 2.21.6 bug dropped it after 5 tries). Items made for another server wait until that server is set again; each item is sent with the account it was made for (`accountId`), whichever account is active. If you add an outcome, extend `planQueueFailure`, the flush, and the tests in `service-worker.test.js` and `savePolicy.test.js` in the same change.

Related parity rule: **every save entry point must queue through `planBackgroundSaveFailure`.** Popup saves joined this contract in v2.17.1 (`popupSaveWithQueue`); a save path that surfaces a raw network error instead of queueing silently loses captures when the user is offline.
