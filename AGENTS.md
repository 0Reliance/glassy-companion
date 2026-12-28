# For AI agents

You are reading the Glassy Capture repository: the browser extension that saves pages,
highlights, screenshots and notes into a person's Glassy. You can get it ready for them and
check it works. Loading an extension into a browser takes the person's own clicks (browsers
require it for an extension that is not from their store), so your job is to make those clicks
the only thing left.

## Install it for a person

**Done when:** the extension shows in their browser, they have signed in, and a test save is in
their Glassy.

1. **Ask, in one message:**
   - Which browser: Chrome, Edge, Brave, Arc or Opera (one build), or Firefox 140 or newer (another).
   - Where their Glassy is: `https://app.glassy.fyi` (our cloud), `https://clear.glassy.fyi`
     (Clear), Glassy Desktop (its address is shown in Glassy under **Apps**), or their own server
     (`http://localhost:3000` for Docker unless they chose another port). If they have none yet, stop:
     they sign up free at https://app.glassy.fyi/#/register, or you install one with
     https://github.com/0Reliance/glassy-selfhost/blob/main/AGENTS.md first.
2. **Check their Glassy answers:** `GET <address>/api/health` returns `"status":"ok"`. If not,
   say so and stop; the extension cannot sign in to a Glassy that isn't running.
3. **Download the latest release** into a folder that will stay (not a temporary one, because
   Chrome loads the folder in place). For example:

   ```bash
   mkdir -p ~/glassy-capture && cd ~/glassy-capture
   gh release download --repo 0Reliance/glassy-companion --pattern 'glassy-companion-v*' --clobber
   unzip -o glassy-companion-v*[0-9].zip -d chrome    # Chromium browsers
   ```

   Without `gh`, take the two assets from https://github.com/0Reliance/glassy-companion/releases/latest.
   Check the unzipped `chrome/manifest.json` carries the release's `"version"`.
4. **Hand them the clicks**, with the real path filled in:
   - Chromium: open `chrome://extensions` (or `edge://`, `brave://`, `opera://extensions`), turn
     on **Developer mode**, click **Load unpacked**, choose `~/glassy-capture/chrome`.
   - Firefox: open `about:debugging` → **This Firefox** → **Load Temporary Add-on**, choose the
     `.xpi`. Tell them this copy stays only until Firefox restarts; the one from
     [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/glassy-capture/) stays and updates by itself.
5. **Connect.** They click the Glassy icon. For Clear, Glassy Desktop or their own server, they
   choose **Change** under **Saving to**, pick it and choose **Use this Glassy**. Then they
   choose **Connect** here and **Allow** in Glassy, after checking that both show the same four
   letters. An older Glassy asks for their email and password instead. Never choose Allow for them,
   and never ask for their password.
6. **Prove it.** Ask them to open any article and press `Ctrl+Shift+G` (`⌘+Shift+G` on a Mac).
   If you have your own key to their Glassy, find the save yourself (`glassy_search` with the
   page's title); otherwise ask them to look in Keep.

**Stop and ask** before installing `gh`, `unzip` or anything else on their machine, and before
changing any browser setting yourself.

**Hand-back:** which browser and build you prepared, the folder, which Glassy it signs in to,
whether the test save was found and how you checked, and anything you could not check.

## Update it

**Done when:** the extension reports the newest version and still signs in.

1. Find the newest version: `gh release view --repo 0Reliance/glassy-companion --json tagName -q .tagName`
   (or https://github.com/0Reliance/glassy-companion/releases/latest). Compare it with the version
   on their browser's extensions page. If they match, stop: nothing to do.
2. Download and unzip it **over the same folder** they loaded before (step 3 above), so the
   browser keeps the same extension and its settings. Check `chrome/manifest.json` carries the new
   `"version"`.
3. Hand them one click: on `chrome://extensions` (or the Edge, Brave or Opera page), press the
   reload arrow on Glassy Capture. Firefox: load the new `.xpi` again as in step 4.
4. Prove it as in step 6.

## Check what you downloaded

- The unzipped `manifest.json` `"version"` equals the release tag without the `v`.
- It came from `github.com/0Reliance/glassy-companion/releases`, not a mirror.
- Its `permissions` and `host_permissions` match the table in
  [PRIVACY_POLICY.md](PRIVACY_POLICY.md). If they differ, stop and tell the person.

## Remove it

**Done when:** it is gone from the browser, and the person knows what stays.

1. Hand them the click: on the extensions page, **Remove** on Glassy Capture. (Firefox: it leaves
   when it restarts, or **Remove** on `about:addons`.)
2. Delete the folder you made (for example `~/glassy-capture`), after asking.
3. Tell them: removing the extension does not delete what they saved. Everything is in their
   Glassy, and a save still waiting offline on that browser goes with the extension.
4. If they gave the extension a key to their Glassy, they can revoke it in Glassy under
   **Settings → Connections → Connect your AI**.

## Using it alongside them

- What they save is yours to read through Glassy's own tools (your named agent key, the Glassy
  MCP endpoint), not through the extension. Saved pages arrive as bookmarks; a highlight and the
  note on it are part of the page's searchable text.
- The extension's settings give a key and one setup, in the `url` and `headers` shape Cursor and
  similar clients read. For your own named key and the setup for your app, the person uses
  Glassy's **Settings → Connections → Connect your AI**. Connecting yourself is covered
  in the self-host guide: https://github.com/0Reliance/glassy-selfhost/blob/main/agents/CONFIGURE.md,
  and every app's setup is at https://docs.glassy.fyi/02-core-features/integrations/mcp-server/.

## When it doesn't work

| They see | It means | Do this |
|---|---|---|
| "Server URL must use HTTPS…" | The address is plain `http` on a public host | Use `https`, or a local, LAN or `*.ts.net` address. |
| "No Glassy is answering at this address" | That Glassy is closed, or the address is wrong | Open it, then compare the address with the one it shows under **Apps**. |
| "… isn’t answering" above the save form | They are signed in, but their Glassy can't be reached | Start it and choose **Check again**. Saves wait and then send. |
| "Glassy can’t confirm this is Glassy Capture" | They loaded it by hand, so it has no store id | Normal. They can allow it if they just started connecting it. |
| Sign-in fails | Wrong address or account | Check `GET <address>/api/health`, then the email. Their own Glassy has one account: theirs. |
| A save says "Saved on this device" | Their Glassy isn't reachable right now | Nothing is lost; it goes through when the Glassy is back. Check it is running. |
| Firefox: the add-on is gone | Firefox restarted | Install it from [Firefox Add-ons](https://addons.mozilla.org/firefox/addon/glassy-capture/), which stays. |

Problems with these instructions: https://github.com/0Reliance/glassy-companion/issues.
