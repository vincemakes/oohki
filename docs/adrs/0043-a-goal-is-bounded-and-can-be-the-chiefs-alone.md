# 0043 — A goal is bounded, and can be the chief's alone

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

A goal is what goes on until something is reached. Until now it was two more things as well: work for several Bots, since a goal
without another Bot was refused (0008), and without any bound on its tasks once it had a time (0012). So the chief had to have a Bot
made for what it could do itself, and a yes to three days was a yes to whatever a loop would cost.

## Decision

1. **Every goal has a bound in tasks, and with a time the bound grows with it:** 24 without a time, 24 for each hour with one, 24 at
   least. It is worked out from the time and not stored, so a day more is more tasks too. The same 24 for all was looked at: a real
   run of three days needed many times that, and would have waited for the person on its first afternoon. The bound is there against
   a loop, not to ration the work.
2. **Used up, it waits for the person, as any other.** The chief is not woken for it again. When they let it go on it can take as
   many as one that begins now, with the time that is left.
3. **Nobody else has to be named.** Without other Bots the chief works on it itself. The card and the page name nobody then.
4. **Alone it goes on piece by piece.** It does a piece, keeps in the folder what is done and what is still to do, and ends its
   answer; then it is told to go on. Each time counts as a task. A piece can begin with a short conversation (0002) and need not carry
   all that came before.
5. **After an answer in which it did nothing it is the person's turn**, and they are called. With a time it is after three (0012).
   What it then does for the person in the folder of the goal is for the goal, and it goes on by itself again.
6. **Whoever is given a part of it is in on it** from then on, and reads and writes in its folder. From there it is a goal of several:
   the reports wake the chief, and nothing else does, unless there is a time.
7. **What is to be stopped is said.** `stop_task` wants the names, or `all`. With nothing named it stopped everything before, and a
   name that was only forgotten would have ended work that the person wants.

## Consequences

- A goal alone can cost up to 24 answers of the chief without a word of the person's. The card says so.
- What the chief does for something else in the folder of a goal has that goal go on once more. It finds nothing to do and rests.
- "Stop" that is typed is read by the chief at its next step, and not before: only the button and Esc stop at once. To guess from the
  words what the person wants stopped was looked at and left out.
