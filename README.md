# Glassy Capture

**Save anything from the web into your Glassy, in one click, from the page you are already on.**

Pages, highlights, screenshots and quick notes land in your Glassy, tagged and searchable, where
you and your agents can find them. Free, for your Glassy on [our cloud](https://glassy.fyi) or on
[your own machine](https://github.com/0Reliance/glassy-selfhost).

<img src="store/screenshots/01-save.png" alt="Glassy Capture open over an article, “How to keep a sourdough starter alive”: the page’s title, the Baking collection, the tags sourdough and bread, and a Save button" width="100%">

[![Version](https://img.shields.io/badge/version-2.22.0-6366f1?style=flat-square)](https://github.com/0Reliance/glassy-companion/releases/latest)
[![Chrome, Edge, Brave, Opera, Firefox](https://img.shields.io/badge/browsers-Chrome%20·%20Edge%20·%20Brave%20·%20Opera%20·%20Firefox-0c0c14?style=flat-square)](#install)
[![For AI agents](https://img.shields.io/badge/for%20AI%20agents-AGENTS.md-6a82ff?style=flat-square)](AGENTS.md)
[![Privacy](https://img.shields.io/badge/privacy-policy-38bdf8?style=flat-square)](PRIVACY_POLICY.md)

[Install](#install) · [What it does](#what-it-does) · [Shortcuts](#shortcuts) · [Your own Glassy](#on-your-own-glassy) · [Privacy](#privacy) · [For AI agents](AGENTS.md)

## Install

You need a Glassy account. A free one is enough: [sign up at glassy.fyi](https://app.glassy.fyi/#/register),
or [run Glassy on your own machine](https://github.com/0Reliance/glassy-selfhost).

**Chrome, Edge, Brave, Arc or Opera:** install it from the
[Chrome Web Store](https://chromewebstore.google.com/detail/dbdmdlnpfingmednklnecjicldfinjlh). It updates by itself.

**Firefox 140 or newer:** download `glassy-companion-v2.22.0-firefox.xpi` from the
[latest release](https://github.com/0Reliance/glassy-companion/releases/latest), open `about:debugging`, choose
**This Firefox**, click **Load Temporary Add-on** and choose the `.xpi`. It stays until Firefox restarts; it isn't
in Mozilla's store yet.

**By hand, if you can't use the store:** the same release has `glassy-companion-v2.22.0.zip`. Unzip it, open
`chrome://extensions`, turn on **Developer mode**, click **Load unpacked** and choose the folder. A copy installed
this way doesn't update by itself.

Then click the Glassy icon in your toolbar, choose **Connect**, and choose **Allow** in Glassy. An older
Glassy asks for your email and password instead. For Clear, Glassy
Desktop or your own server, choose **Change** under **Saving to** first. Glassy Desktop shows its
address under **Apps**. A Glassy you run with Docker is at `http://localhost:3000` unless you chose
another port. Capture checks that a Glassy answers there before it uses the address.

<img src="store/screenshots/05-sign-in.png" alt="Glassy Capture over an article before it is connected: a Connect button, and where it will save, app.glassy.fyi, with a Change button" width="100%">

## What it does

<table>
<tr>
<td width="33%"><img src="store/screenshots/02-search.png" alt="The Bookmarks tab: a search of your saved pages beside the page you are reading"></td>
<td width="33%"><img src="store/screenshots/03-note.png" alt="The Note tab: a quick Markdown note linked to the page you are on"></td>
<td width="33%"><img src="store/screenshots/04-side-panel.png" alt="The side panel after a save: Saved, with Undo and Remind me to read it: Tomorrow, Next week"></td>
</tr>
<tr>
<td><b>Find what you saved</b> without leaving the page, by meaning when your Glassy has a search model.</td>
<td><b>Write a quick note</b>, linked to the page you are on. Markdown works; Ctrl+Enter saves.</td>
<td><b>Saved, with undo</b>, and one tap to put "Read: this page" on your Glassy calendar.</td>
</tr>
</table>

<img src="docs/media/capture-a-passage.webp" alt="A saved page in Glassy, tagged extension, opened to the passage that was highlighted on the web page, with the page's picture beside it" width="100%">

*What you save lands in Glassy with the passage you chose and the page it came from.*

- **One save card.** Pick what it is (article, video, repo, bookmark) and the details for that kind of page are filled in: the author of an article, the channel of a video, the stars of a repo.
- **Highlights and screenshots.** Select text and highlight it in Glassy, or capture what you can see and attach it. What you highlight and the notes you add are searchable too.
- **Tags added for you**, using only the AI your Glassy is set up with: your device, your server, your key, or AI you bought. With none, nothing is sent.
- **Saving a page you already have** offers to add the tags and note you just chose to the saved page.
- **Never loses a save.** Offline, or while your Glassy restarts, saves wait in the browser and go through once when it is back.
- **Stays connected.** A browser you connected with **Allow** stays connected until you turn it off in Glassy, or until 90 days pass without using it. If you signed in with a password, it lasts up to 90 days from when you typed it. Changing your password signs it out.

## Shortcuts

| Do this | Windows and Linux | Mac |
|---|---|---|
| Save this page | `Ctrl+Shift+G` | `⌘+Shift+G` |
| Open Glassy Capture | `Ctrl+Shift+B` | `⌘+Shift+B` |
| Write a note | `Ctrl+Shift+N` | `⌘+Shift+N` |
| Side panel (Chrome) | `Ctrl+Shift+P` | `⌘+Shift+P` |

Change them at `chrome://extensions/shortcuts`.

## On your own Glassy

Glassy Capture works the same with a Glassy you run yourself. Set its address in the extension's
settings and connect there. A few things are at their best at home:

- **Your Obsidian vault** in the popup: browse it, add to today's daily note, and send saves to the vault as Markdown. **Test connection** in the settings says whether Obsidian answers and whether the bridge to your Glassy is connected, so you can see which side to fix.
- **Your agents.** What you save is there when they work. Glassy's own **Settings → Connections → Connect your AI** gives a named key per agent and the setup for each app (Claude, Codex, Cursor, OpenCode and more). [Connect an agent](https://docs.glassy.fyi/02-core-features/integrations/mcp-server/#connect-an-agent).
- **Other devices.** With [Tailscale](https://tailscale.com/), point the extension at your Glassy's tailnet address (`https://glassy.<tailnet>.ts.net`) and save from any computer you use. [How to reach it from other devices](https://github.com/0Reliance/glassy-selfhost/blob/main/docs/reach-it-from-other-devices.md).

Not running your own yet? [Hand the guide to your agent](https://www.glassy.fyi/self-host): it installs
Glassy for you, free with any account. Want our cloud and your machine in step, or room to grow?
[See plans](https://www.glassy.fyi/pricing).

## Privacy

Glassy Capture talks to your Glassy and nothing else. It reads a page only when you open it or
save, collects no browsing history, and sends nothing to anyone else, including us when you run
your own Glassy. Search results show the icon Glassy saved, never one fetched from a third party.
The whole policy: [PRIVACY_POLICY.md](PRIVACY_POLICY.md).

## Questions

**Is it the same on Firefox?** Yes, except the side panel: Firefox opens the popup instead.

**Do I need AI?** No. Saving, searching by words and everything else work without it. Tags and
search by meaning use the AI your Glassy is set up with.

**Something isn't working.** Open the extension's settings and check the server address, then sign
in again. Still stuck? [Open an issue](https://github.com/0Reliance/glassy-companion/issues).

## Learn and watch

- New to Glassy? [The ten-minute introduction](https://www.youtube.com/watch?v=2ZkxaVQ7yVs).
- Watch it done, in 80 seconds: [Save anything from the web](https://learn.glassy.fyi/lessons/capture/save-from-the-web).
- Step-by-step lessons: [Glassy Capture on Glassy Learn](https://learn.glassy.fyi/tracks/capture).
- Films of Glassy at work: [glassy.fyi/watch](https://www.glassy.fyi/watch) and [YouTube](https://www.youtube.com/@ZeroReliance).
- What Glassy is and what it costs: [glassy.fyi](https://www.glassy.fyi).
- Run Glassy on your own machine: [glassy-selfhost](https://github.com/0Reliance/glassy-selfhost).
- Things to do with what you save: [self-reliance templates](https://learn.glassy.fyi/templates) and the [skills library](https://github.com/0Reliance/glassy-skills), with the prompt your agent follows for each.

## For developers and agents

- Agents helping someone install or use it: [AGENTS.md](AGENTS.md).
- Using it with Glassy, page by page: [Glassy Capture in the Glassy docs](https://docs.glassy.fyi/02-core-features/companion/).
- Building it, the API it uses and its history: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md), [CHANGELOG.md](CHANGELOG.md).

## License

AGPL-3.0. See [LICENSE](LICENSE) and [NOTICE.md](NOTICE.md). You may use, change and share it, including for work, as long as any changed version you share or run for others is released under the AGPL-3.0 too. Glassy Capture is a product of Poziverse, LLC; the Glassy name and logo are not covered by the licence.
