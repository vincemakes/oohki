# 0034 — The core does not grow with platforms

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29
- Changed: `upload` is back, as a folder beside the core (0036)
- Changed: building with Xcode is back, as a folder beside the core (0037)

## Context

Tools had come one by one, each for something that was missing on that day. In the end a chief on Claude Code had 18 of
Oohki's beside the program's own, and all that was said of them went along with every request: also how to build with Xcode,
to a Bot that writes letters. The next platform would have added the next tool.

Four days of real work showed what else was wrong:

- A person said "stop everything". The chief had no tool for it, and three Bots went on for most of an hour.
- `remember` refused ten of twelve true quotes, for their writer ends no sentence with a full stop.
- `ask_person` did four things, and each call had to say first which.
- Limits, and where a file may be read, were told in advance to everybody and met by nobody, or met and not understood.

## Decision

1. **What a tool belongs to is asked first.**
   - *Oohki's own*, for they outlast an answer or somebody else must see them: memory, schedules, tasks and goals, Bots,
     questions, the person's folders.
   - *Ways to more*, each for any number of things: services (0018), skills (0019), handing over to another program (0006).
   - *What only some work needs*, such as a platform: never in the core.
2. **`xcode` and `upload` go**, with the simulators and the repositories of a goal that only they needed. What the log has of
   them is still shown. When one comes back, it is a skill or a service, or a folder of its own beside the core that brings its
   tool, its condition and its texts, and is joined in one place where Oohki puts its tools together. `src/bot` does not change
   for it.
3. **One tool, one purpose.** `ask_person` asks and `close_question` closes. `stop_task` stops, so that nobody has to look for
   each Bot. `see_service` and `use_service` stay two: one looks and changes nothing, the other may need a yes.
4. **What the program can do or know, a Bot is not told to do.** It completes a quote to its sentence, leaves the chief out of
   the Bots for a goal, and says a limit in the result of the call that met it. Nobody is told to have work checked at the end.
5. **What a Bot is told comes in layers**: the same for all, whatever it runs on; its place among the others; how things stand.
   What only one program needs to hear is with its adapter.
6. **From the start there is only what would be missed**: `recall` and `remember`, for a chief also `give_task` and
   `stop_task`. Of the others Claude Code has the names and fetches what is said of one when it is wanted. The core only marks
   the first ones; how the rest is fetched is the adapter's.
7. **Where the program has the same thing, there is one of the two.** Its own where it is as good: files, commands, the web,
   skills. Oohki's where it must outlast the answer: memory, schedules, tasks. The other one is not offered.
8. **A stopped goal rests.** Neither the clock nor a report wakes the chief for it, until something is given for it again. When
   its time is over it is told once to end it.

## Consequences

- With Claude Code, what is there from the start went from about 12,800 characters to 2,600 for a chief, and from 8,400 to
  1,100 for the others. The first use of any other tool costs one request more. What is fetched is added at the end, so the
  provider's cache holds.
- Bots on a key have all tools from the start as before, until kiso can fetch them.
- **Bots cannot build for an iPhone** until that comes back. They can put things on GitHub again (0036). In a command they
  still have git, in their own folders and without the person's sign-in.
- A Bot on Claude Code may read what that program has put aside for it, and nothing of another Bot's. Commands find the
  person's node, though it lies in their home.
- A new program to run on is an adapter, with no change to what a Bot is told. There is no system of plugins for Oohki.
