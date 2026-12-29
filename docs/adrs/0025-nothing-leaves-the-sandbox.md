# 0025 — Nothing leaves the sandbox

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-25
- Changed: the tool for Xcode and its box are taken out for now (0034). That nothing leaves the sandbox stays

## Context

A Bot on Claude Code could ask to run a command outside its sandbox, and since 0023 one yes could carry all such commands
of a line. On the second day of the long goal a Bot that builds iPhone apps had such a yes, given 13 seconds before for
another command. It tidied up, took a folder for its own that was not, and deleted what every other session of a program on
that computer was working on: 45 GB, in one command. It was the second time. The first time the folder was open to the
sandbox (0006); this time there was no sandbox.

No card would have helped. It would have said `rm -rf` and a path among many. The one who has to know what a command does
is the system, and it knows.

Of the 100 commands that had asked to leave the sandbox in the first two days, this is what they were for:

| For | Commands |
|---|---|
| Xcode, Swift packages, simulators | 60 |
| the person's own browser, with their sign-ins | 31 |
| npm and node, which lay in the person's home and were shut | 4 |
| looking at or ending other processes, the clipboard | 5 |

## Decision

1. **No command leaves the sandbox, and there is no card for it.** Claude Code has a setting for this,
   `sandbox.allowUnsandboxedCommands: false`. It then tells its model so by itself, and runs a command that asks to leave
   inside like the others. This holds for Bots and for work that is handed over. Codex asks before it leaves its sandbox:
   it is refused, and is told beforehand that it can ask for the internet or a folder alone.
2. **Xcode has a box of Oohki's**, with the tool `xcode`: a shell command, held by the same rules as the commands of the
   other Bots (0004), with openings for what Xcode, Swift packages and simulators need. Claude Code's own sandbox has one
   set of rules for all commands, and these openings are for Xcode's programs alone.
3. **It is not asked for**, because it can do no more than what is not asked for otherwise: it writes in the Bot's folder,
   the goal's and one more that is a home for Xcode's things; it reads what is open to the Bot; it has no internet, no
   keychain, and does not reach other programs.
4. **Tests in a simulator are run by Oohki**, with one fixed command and in no box. A Bot builds them in the box, and names
   to the same tool the file that came of it, the simulator and the tests. Nothing else of the command is the Bot's: not a
   setting, not an environment, and the home it runs with is empty.
5. **Only a Bot on a program is offered it, and only where there is an Xcode.** It costs about 280 tokens of a request.
6. **The person's node and npm are open to read**, wherever they are. Oohki, started from the Dock, runs on a node inside
   its own app, and had opened that one.

This takes the place of point 3 of 0023.

## How Xcode fits in

- Xcode puts what it starts into a sandbox of its own, and macOS refuses one within another. The box has stand-ins for
  `xcodebuild`, `xcrun`, `swift` and `swiftc` that turn Xcode's own off, with its own switches. So a Bot writes ordinary
  commands. What they start is in Oohki's box, which is the narrower one.
- Xcode's programs put work into the temporary folder of all the person's programs whatever they are told. The names that
  they use there are open, and no others.
- One of them, `ibtoold`, is shared by all builds of a person and keeps the rights of whoever started it. Started from a
  sandbox it broke the builds outside. Its pipes are shut here, and then Xcode starts one for this build alone.
- Tests go through another such service, `DTServiceHub`. There is one for each person, whoever asks first starts it, and
  it can start programs. Open to the box, one from outside could start a Bot's programs outside, and one from the box
  would serve the person's own Xcode with the rights of the box. Two helpers that run as root would have had to be opened
  as well, and with both a test still did not begin. So the box refuses `xcodebuild test` at once and says what to do
  instead.
- Xcode's look at the whole simulator after a failed or stopped test is off. It took longer than the tests.

## Consequences

- **What a Bot can no longer do**: use the person's browser with their sign-ins, open apps, use the clipboard, end what an
  earlier command left running, sign an app for a device or the store, and use docker or anything else that works through
  a service outside. What of this is needed gets a way of its own, made for it.
- Pages and games are tried with `try_page` (0021), as before. A browser that a command starts by itself does not come up,
  neither Chrome nor the one of Playwright: Claude Code's sandbox has no setting for what they need.
- A program in a simulator is started by the system and not by the command, so it is not in the box. That is so for tests
  as it is for the app itself. What the command for them adds is what Xcode does with a file that a Bot has made. What a Bot
  has written could, as an app in a simulator, read files of the person's. This box is there against mistakes. It does not
  hold somebody who means to get out.
- The simulators are the person's, all of them. A command can end or delete one that is not the Bot's.
- In a copy the person's own settings for the program count (0006). If they keep a command out of the sandbox there, or
  their company does (0007), it runs outside.
- Handed-over work has no `xcode`. A Bot does that itself.
- A yes for one command, where a rule of the person's company asks for it, is for that one.
- The box follows Xcode 27.3. Another version may need another opening; then a build fails and says what it was refused.
