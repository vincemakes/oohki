# 0023 — Asked is what cannot be taken back

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

In the first three hours and a quarter of a goal that is to go on for three days, 350 cards waited for the person:

| For | Cards |
|---|---|
| a website | 289, for 238 sites |
| a command outside the sandbox | 28, in 4 pieces of work |
| an upload | 17, all to repositories that were on the goal's card |
| keeping something | 11, 10 of them in the very line that it was said in |
| a folder | 4 |
| a schedule | 1 |

The Bots stood still for about an hour and a half because of them. More than half of the cards for websites were answered
within a second, 14 of them in 16 seconds: nobody reads at that rate. A card that is pressed away unread protects from
nothing, and teaches to press away the one that matters too.

Claude Code can be told not to ask at all. That lets through what should be held as well: the person's folders, their
keys, their network. Another model could judge each step. It costs tokens at every one of them and can be wrong, and
what it reads may have been written to fool it.

## Decision

1. **Not asked**: reading any public website, commands in the sandbox, changes in the Bot's own folder and the goal's,
   uploads to the repositories of a goal, and keeping what the person has just said. The websites can be shut again in
   the settings; then each is asked for as before (0005). A choice made before this one stays.
2. **What a goal opens is open to its Bots, whatever they are asked and by whom.** It went by the task before. But the
   person also speaks to one Bot by itself, and that one gives work on, and nobody says that this is for the goal too. All
   17 cards for uploads came from there.
3. *(Replaced by 0025: nothing leaves the sandbox.)* **One yes to leave the sandbox can hold until the line is answered**, or until work that was handed over ends. It
   covers the same kind of command only, also of a helper and what waits already. Beside it stands "Only this once". A rule
   that the person's company has set is asked each time all the same. After a restart nothing is left of such a yes.
4. **What they have said just now is kept with the Bot's own words beside it.** They see it at once, with an undo. Beside
   an older sentence the Bot's words are still put to them, for by then it may be a page that speaks through the Bot.
5. **Asked as before**: opening or changing a folder of theirs, an upload anywhere else, a schedule unless it is for one single day (0046), a connected service
   that may change something, letting go of what is kept.
6. **Never, whoever says yes**, for anything that stays in the sandbox: settings, keys and Oohki's own files (0004), and
   reading a page in their own network (0005).

## Consequences

- Of the 350 cards about ten would be left. That is counted from the log, not yet lived through.
- With all websites open, whatever a Bot can read could be carried away in an address by a page that talks it into that.
  What it can read is its own folder, the goal's, and what was opened to it. The person's other files are not among it.
- *(Until 0025.)* The yes for all commands outside the sandbox covers whatever they do. In the person's browser that is every button on
  every page they are signed in to, payments too: Oohki sees a command and not what it presses. The card says so.
- A command with the internet, of a Bot on a model service, reaches the other devices in the person's network without a
  card now, though not this computer itself: macOS's sandbox cannot tell them from the web. It takes a proxy of
  Oohki's own to close this. A Bot on Claude Code asks host by host, and there it is closed.
- When the websites are open, a goal does not name any, which makes its card and each request shorter.
