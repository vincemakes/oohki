# 0037 — Building apps is a folder beside the core

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

With 0034 the tool for Xcode went, because every Bot carried it and few used it. So Bots cannot build for an iPhone. They
should be able to again, without the core learning what an iPhone is. In four days there had been 57 calls of the tool,
and six of them failed.

Two things stood in the way. The sandbox had its openings for Xcode written into it, and the limits had simulators written
into them, because the system starts a simulator and nothing says that it is a Bot's.

## Decision

1. **All that Oohki knows of Xcode is in `src/xcode/`**: the tool, when there is one, the stand-ins for Xcode's programs,
   what the sandbox is given for them, the tests in a simulator, and whose simulators run. It is joined in one place, where
   Oohki puts the tools together. `src/bot` names no such platform, and a test holds that.
2. **A box can be handed further rules and environment.** There is still one sandbox and no copy of it. Only code hands
   something over: no Bot and no setting can. A box that is given nothing has the rules it had, and a test holds them word
   for word.
3. **What the system begins for a Bot can be named to the limits from outside.** It counts for memory and processor. It is
   ended after the commands and before a program that a Bot runs on. The limits do not know what it is.
4. **It is offered only on a computer with Xcode, and only to a Bot on a program**, Claude Code or Codex. It has the name
   from the start and fetches the rest when it is wanted. A Bot on a key does not have it.
5. **What 0025 and 0014 say of it holds again**: all runs in the box, without internet and without signing, but for one fixed
   command that runs tests which a Bot has built. They have one simulator at a time. It is shut when nobody has used it for
   five minutes, and the person's own are left alone.
6. **Changed against before**:
   - A simulator is a Bot's only if a Bot had named it within the 30 seconds before it came up. Before, one that a Bot had
     used on any earlier day counted as its own when the person started it, and was shut.
   - The tool itself says which simulator a command names. Before, a command that ended between two looks was missed.
   - Whoever names a simulator that Oohki has shut is told why, in the result of that call.
   - Tests run only from a folder that the Bot works in, not from one that is only open to it for reading.
   - Commands find the person's node, as all others do since 0034.

## Consequences

- The next platform is a folder like this one, and may need neither of the two openings.
- What 0025 says of an app in a simulator is still so: the system starts it, so it is in no box.
- A simulator that the person starts within 30 seconds after a Bot has named the same one is taken for the Bot's.
- One that comes up before Oohki has looked for the first time after a rest, five seconds at most, counts as the person's.
  So does one that a Bot starts by its name and not its id: it is neither counted nor shut.
- The Bot is no longer told of simulators in its instructions. That there is one at a time is said with the tool.
- The rules follow Xcode 27.3, as before.
