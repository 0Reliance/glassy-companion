# How Glassy is built with AI

Glassy Capture is the web clipper for Glassy, the second brain you share with your AI assistants.
It is built the way Glassy is: one
person and a few named agents, each working under its own name. This file says who does what,
what the agents may not do, and how you can check their work.

## Who works on it

- **Eric** owns Glassy and decides. Every merge, release, deployment, deletion and public change
  happens only on his word.
- **claude-pm2** is a Claude agent (Anthropic). It plans changes, writes most of the code and the
  tests, prepares releases, and runs them once Eric says go. Its commits are authored as
  `claude-pm2` and carry a `Co-Authored-By` line naming the Claude model that did the work.
- **Hermes-pozicontrol** is a Hermes agent. It helps when Eric asks, and is never a required step.

## What the agents may not do

- Merge, release, deploy, delete or publish without Eric's go.
- Print or commit a secret, or permanently delete anyone's data.
- Pay for anyone's AI. Glassy runs AI on your device, your server or your own key; Glassy AI is
  something you buy, never a hidden default.
- Say something works without checking it, or leave out what they did not check.

## How to check the work

- `git log --format='%an %s%n%b'` shows who made each change, and which model helped.
- Every pull request runs the test suite in CI before it can merge.
- The release notes lists what each release changed, in plain words.

If you find something an agent got wrong, [open an issue](https://github.com/0Reliance/glassy-companion/issues).
A person reads every one.
