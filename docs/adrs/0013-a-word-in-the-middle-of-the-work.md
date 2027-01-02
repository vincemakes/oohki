# 0013 — A word in the middle of the work

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24
- Amends: 0001, point 2 (lines are done in order, one at a time)
- Changed: a card that is open is put down for what they write, or answered by it (0038); since 2 January 2027 nobody who
  wrote waits for a step (point 10)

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
   it and taken back with it. What was not read when the work ends or is stopped is the next line.
5. **Only a step under way takes it in.** A Bot that is thinking or about to answer goes on, and brings it in with its
   next step, or does it next. An open card does not hold it up: the card is put down (0038). Nor does a step that takes
   long (point 10).
6. **A word goes only where its answer belongs.** While a Bot answers the person alone, what is said in the team chat
   waits, and the other way round. In a task for another Bot it may come from both. A word for one goal does not go into
   work for another. What is done at a set time (0010) takes none, for its answer may be that there is nothing to tell.
7. **With a word from the team chat comes what the Bot has not heard there**, within the same bounds as ever (0011), once.
8. **They are answered first.** Who puts in a word waits for one. The Bot is asked to begin its next message with a
   sentence or two for them and to go on with the work in that same message, for a message without a step ends the work.
   What it first says after the word is taken for that answer. It is seen at once, where the word was said: in the team
   chat as an answer under the Bot's name, or in its own conversation. Nothing is stored of it but that it was given: the
   text is the one in the log. What was read together has one answer. A Bot that says nothing on its way answers at the
   end, as before.
9. **The same with a Bot that runs on Claude Code (0007).** The word goes into the run as with any Bot, and as it is to the
   program, over the pipe it is on. The program reads it when the calls under way are done, which is where the log has it
   too. Should it have ended a moment before, it answers it as the next thing, and the line ends after that. What it has
   not read is taken from it again when the person takes the word back or stops the work; it would go on with it by itself.
10. **Nobody who wrote waits for a step.** From the word on, until the Bot has said something after it, a command that
    takes longer than five seconds goes on without the Bot, and so does a helper. That holds for the command the word came
    upon, and for the next one of a Bot that has read the word and gone on in silence. What is over sooner is waited for,
    and once something is said all is as ever. Whether they still wait is read from the log, and nothing is stored of it.
    kiso decided for itself that a word waits for the command, because leaving one at every word lost what came of it, made
    a remark into an interruption and filled the conversation with entries. So here:
    - **Nothing is lost.** What goes on keeps the time it was given, ends when the work is stopped, and the work is not done
      before it is. A Bot that has nothing more to say waits for it, and that is a step one can see.
    - **Each does it in its own way.** Claude Code is told to put the step aside, and tells by itself what came of it. Codex
      reads a word when its first wait for a command is over, ten seconds as a rule and thirty at most; if it waits once more
      after that, the turn is broken off, which leaves the command alone, and goes on with the word. A Bot on a key gets
      the answer that its command goes on, and the command `wait` gives it what came of it: that is the shell's own word, and
      costs nothing in what it is told beforehand.
    - **Only then.** By itself no Bot has anything beside its work: Claude Code's own wish to put something in the background
      is refused for a command and set right for a helper. It would have to be watched, and nobody has asked for it.

The page says of each line that waits when it will be read: after the lines before it, or after this step.
Until then it can be taken back. What was read stands at the place where it was read, and in the team chat
it is said who has read it.

## Consequences

- Tested with `kill -9` when the line was stored and not given, given and not read, and read and not noted: it is done
  once each time.
- It makes no request of its own: it goes along with the one that follows the step.
- Tried with Claude Code 2.1.358 itself, whose model was a stand-in on this computer. It read the word right after a step,
  after a yes, after a no and after one of Oohki's own tools, answered, and did the work to its end. Stopped or taken
  back, the word was not read. On the pipe 2.1.204 does the same. Should Oohki go down, the program is told what was said
  together with the rest of what it was at.
- The Bot may understand it as a new job and drop the old one, or the other way round. It is told to take it in and go
  on. Whether a real model does, and begins with an answer each time, has not been tried.
- Putting a step aside was tried with Claude Code 2.1.358 and Codex 0.169.0 themselves, with a stand-in for the model: the
  word was read, the command went on, and what came of it was told. That Claude Code can do it is in its handbook as a key
  for the person; that a program can ask it to is not. If that changes, a word waits as it did before.
- That a real model then says something first is not shown. One that stays silent is reminded with its next long step.
- What still makes the person wait: one of Oohki's own tools that takes long, such as a build with Xcode, and Codex where it
  goes back to an earlier command after doing something else.
- Claude Code tells its model about the background now, about 400 tokens that are read from the cache after the first time.
