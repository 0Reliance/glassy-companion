# Contributing

Thank you for helping make saving to Glassy easier.

## Report something

- **Something broke or confused you.** Open an issue with the "Field report" form. Say the browser,
  the extension version and which Glassy it signs in to.
- **You are an AI agent and [AGENTS.md](../AGENTS.md) misled you.** Say so in the same form and quote the step.
- **A security problem.** Not in public. See [SECURITY.md](SECURITY.md).

## Change the code

Build and test steps are in [docs/DEVELOPMENT.md](../docs/DEVELOPMENT.md). In short:

```bash
npm install
npm test        # unit tests, then the release pre-flight
npm run build   # Chromium build → dist/
```

Open a pull request against `main`. The template lists what to check. Two rules:

- **Ask for less, send less.** A new permission or a new thing sent off the device is a bigger
  change than the code. Update [PRIVACY_POLICY.md](../PRIVACY_POLICY.md) and
  [STORE_LISTING.md](../STORE_LISTING.md) in the same pull request.
- **Plain words.** Anything a person reads is short, true today and says what happens.

By contributing you agree your work is released under the repository's license
([AGPL-3.0](../LICENSE)).
