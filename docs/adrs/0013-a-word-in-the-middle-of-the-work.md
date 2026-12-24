# 0013 — A word in the middle of the work

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24
- Amends: 0001, point 2 (lines are done in order, one at a time)

## Context

A Bot did its lines one after another. Who saw it go the wrong way could stop it, or wait until it was done and then ask
for the change. "Make it blue" belongs into the work, not behind it. kiso can put a word into a run: `steer`. It is read
when the step under way is done and no card is open, and kept in memory until then. After a crash or a stop nobody would
know of it any more.

## Decision

1. **kiso's `steer` does it.** Oohki has no mechanism of its own beside it.
2. **It is a stored line first.** It is written down like any other, then given to the run, and stays queued. Being given
   is not being read, and nothing is stored about it.
3. **Read is what is in the log.** Each line goes into the run with its number under it. When the log has that number and
   those words, the line is noted as read in the line that is under way. That is looked up whenever something was read,
   when a run ends, and at every start before anything goes on. So it is done once, wherever Oohki went down.
4. **What was read is a part of the work it was read in.** It ends with that line and as that line does, is stopped with
   it and taken back with it, and has no answer of its own. What was not read when the work ends or is stopped is the
   next line.
5. **Only a step under way takes it in.** A Bot that is thinking or about to answer goes on, and brings it in with its
   next step, or does it next. A step runs to its end, also a long one: who cannot wait has Stop. While a card waits, the
   card comes first.
6. **A word goes only where its answer belongs.** While a Bot answers the person alone, what is said in the team chat
   waits, and the other way round. In a task for another Bot it may come from both. A word for one goal does not go into
   work for another. What is done at a set time (0010) takes none, for its answer may be that there is nothing to tell.
7. **With a word from the team chat comes what the Bot has not heard there**, within the same bounds as ever (0011), once.
8. **A Bot that runs on Claude Code (0007) does one line after another as before**, and the page says so.

The page says of each line that waits when it will be read: after the lines before it, after this step, or once the card is
answered. Until then it can be taken back. What was read stands at the place where it was read, and in the team chat
it is said who has read it.

## Consequences

- Tested with `kill -9` when the line was stored and not given, given and not read, and read and not noted: it is done
  once each time.
- It makes no request of its own: it goes along with the one that follows the step.
- The Bot may understand it as a new job and drop the old one, or the other way round. It is told to take it in and go
  on. Whether a real model does has not been tried.
- A long command makes the person wait. kiso can move one to the background; Oohki does not do that yet.
