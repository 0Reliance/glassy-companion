# Developing Glassy Capture

What used to live in the README for people working on the extension itself. The README is now for people installing and using it.

## Integration Surface

- **Canonical capture API:** `POST /api/captures`, `GET /api/capture-rules`, `PATCH /api/items/:id`, `POST /api/items/:id/promote`
- **Supporting extension API:** `/api/ext/*` remains in use for auth, bookmarks, notes, tags, collections, search, documents, and reminders (`/api/ext/calendar/events`).
- **Account-aware requests:** extension calls include `X-Account-Id` when an active account is selected.
- **Offline replay:** queued bookmark, note, capture, and page/document saves retry automatically when connectivity returns.


## Development

**Prerequisites:** Node.js 20+, npm 9+

```bash
npm install
npm run dev              # Watch mode (Chrome)
npm run build            # Production build → dist/
npm run build:firefox    # Firefox build → dist-firefox/
npm run zip              # Package Chrome → glassy-companion-v*.zip
npm run zip:firefox      # Package Firefox → glassy-companion-v*-firefox.xpi
npm test                 # Unit tests, then the release pre-flight
```



## Releases and compatibility

The current release and what changed in each are in [CHANGELOG.md](../CHANGELOG.md); the store
paste-from sheet is [STORE_SUBMISSION.md](../STORE_SUBMISSION.md). This page keeps no dated
state, so it cannot go out of date.

- **Which Glassy it works with.** Any current Glassy: the cloud, or a self-host that runs a
  released version from [glassy-selfhost](https://github.com/0Reliance/glassy-selfhost/releases).
  The server contract reads `capabilities.mcp.mounted` and `capabilities.vault` from
  `/api/capabilities`; against an older server both fail closed, so the AI Tools and Vault
  surfaces stay hidden rather than guess.
- **Server-only features.** The knowledge base, MCP and the agent gateway live on Glassy, not in
  the extension. Read what a person saved through Glassy's own tools, not through the extension.
- **Store status.** A local build is not proof of store publication. Chrome Web Store, Firefox
  Add-ons and Edge Add-ons uploads are a separate step that uses the owner's developer accounts.

## License

AGPL-3.0 — see [LICENSE](../LICENSE) for details.

Glassy Capture is a product of Poziverse, LLC. To use it outside the AGPL-3.0, ask at hello@glassy.fyi.
