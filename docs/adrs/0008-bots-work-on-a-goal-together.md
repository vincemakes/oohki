# 0008 — Bots work on a goal together

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23
- Changed: "Stop" has a goal rest, and "End" ends it (0044)

## Context

Some things a person wants are too large for one line and one pair of hands: to build something, try it, and tell others
of it. They want to name the goal and not each step. So Bots have to give each other work, hear what came of it, and go
on without being told to. That is also how a computer can work through a night for nothing, or go round in circles.

## Decision

1. **A task is a stored line of the Bot that gets it** (0001). `give_task` writes down the task and that line in one
   step and comes back at once; nobody waits with a run open. There is no second queue, and no message that is not a
   line.
2. **A task lasts until the last line it led to has ended**: also the end of work it handed to another program (0006),
   and of what it gave on. What came of it is the Bot's own last answer, in at most 2,000 characters; longer things are
   files.
3. **What was given in one answer is told of together, once.** The one who gave it is asked to think once and not once
   for each. A question to another Bot is a task too, so discussing and dividing work are one mechanism.
   **What stands still does not hold that back.** When nothing has gone on for five minutes on all that is left of it,
   because a service said no or a card is not answered, the one who gave it is told what there is, who stands still, since
   when and why: in Oohki's words, such as no credit left, and whether only the person can change it. That is told once. It may then go on without it, or give it to another in the place of the first
   (`instead_of`): the first task ends in the same step, with its card, and the page says who has it now. A card alone,
   with nothing else to tell, wakes nobody: the person has been called for it.
   **What does not mend by itself is told at once**: no credit left, a key that is refused, no model, a program that is
   not signed in or not there. That is not held back for five minutes, nor for the others that are still at work, and
   the one who gave it is told to find another way and not to ask which. In a first run with a real model the chief
   asked the person three times, and nobody worked meanwhile. A limit that the person has set is not such a thing: it
   holds for all, and a way around it is not wanted.
4. **Bounds are kept by code.** A task may be given on once. It is never given to somebody who waits for it. One line of
   the person's leads to six tasks at most, counting those that follow from the reports.
5. **For more than that there is a goal, and the person agrees to it.** The chief puts it to them on a card: what is
   wanted, up to six conditions by which one can tell that it is reached, who works on it, and how far a yes goes. A yes
   makes the Bots that are new, and allows 24 tasks without another question. After that it rests until the person lets
   it go on. A goal can have a time (0012), and then more tasks; and the chief can work on one alone (0043).
6. **Nobody who gets a task sees the conversation it came from.** It is told the task, the goal, and who gave it. Bots
   have their own memory, their own folder, and what was opened to them, as before.
7. **A goal has a folder**, and those who are in on it work there as in their own. It is the only place they share.
   Since 2 January 2027 it is called by four letters and digits, chosen by chance, and a Bot names the goal by them too.
   Before, both went by a running number, as tasks, questions and lines do, so "1" could be any of them. Goals from before
   keep their number. Names made from the title were not chosen: it can be in any script, and a path with spaces or other
   letters goes wrong in many a command.
8. **A task is not the person's word.** It says from whom it is. No sentence of it can be kept as theirs, no address in
   it counts as given by them, and every step that needs a yes needs it as before, on a card in the conversation of the
   Bot that takes it.
9. **A goal is ended by the chief, condition by condition**, with how each was checked. Code refuses that while
   something is under way or has not been heard of, when a condition is left out, and when a file that is named is not
   there. With one condition not met it has ended, and is not reached.
   What stands still, and was told of as such, does not hold it open. It ends with the goal as not finished, with its
   card, and the chief says which part that is. The goal stays open when a condition is not met and that can still come:
   a card may be answered, or the Bot is tried again by itself.
10. **When nothing goes on, it is the person's turn, and the page says so.** The chief may ask them one question and
    stop. Their answer is an ordinary line; what is given for the goal in it, or begun in its folder, belongs to the goal
    again. Nothing wakes the chief to try again by itself, unless the person gave the goal a time (0012) or the chief works on it
    alone (0043).
11. **Stop is for the whole goal**: every line and every program at work for it ends, and nobody is told, since telling
    would begin new runs. The goal rests then and stays open; at rest, "End" ends it (0044). The chief learns of it when it is next spoken to. It is written down in one step, and looked at
    before any line or program is taken up, so it holds as well when Oohki goes down in the middle, or when a line could
    not go on just then. Who stops only the line of one Bot stops that task, and what was given on for it.
12. **A Bot has a job from the start, and a nickname if the person gives it one.** The job is what the chief called it when it
   was made, and it stays. The nickname is the person's to set and to take back; without one the Bot is called by its job.
   The chief is told both and finds the Bot by either, so a tester with a nickname is not made a second time.

## Consequences

- A crash at any moment leaves lines and rows that say what is to be done next. Tested with `kill -9` after each kind of
  row.
- The bound is a number of tasks, not of tokens or money, and one task can be as long as a line can. What the Bots spend
  together is bounded by the limit in money (0009). At that limit each stops where it is and is kept, the goal stays open,
  and all of them go on when the person allows more. What runs on a plan is not counted there.
- Code cannot tell whether a condition is really met. It sees to it that each has an answer, and the page shows that
  answer.
- On a plan (0007) several Bots draw on the same limit, and each brings the program's own instructions. At the limit
  they stop one by one and are kept; "Try again" on the goal takes them all up. It stays one person's work, begun by
  their yes, on their computer, in the unmodified program. That is how we read the terms today, and one more reason to
  ask before the first release.
- One long task holds up the report on the others given with it, as long as something goes on for it. That one waits for
  a yes or for a service to come back beside it is not told until then either.
- The five minutes are counted from when Oohki first sees it, looked at every half minute, and anew after a restart. If
  the chief uses the service that said no, it cannot go on either, and the report waits in its own line.
- A folder that is opened to one Bot is still shut to the others, but that Bot can carry what it read into a report or
  the shared folder. Who opens a folder to a Bot on a goal opens it, in effect, to that goal.
- The chief's list of tools is longer by about 700 tokens, that of the others by 160. They are the same in every
  request, so a provider's cache holds them.
- What they give each other and report is seen in the team chat (0011).
