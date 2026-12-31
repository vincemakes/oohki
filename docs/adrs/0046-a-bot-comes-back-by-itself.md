# 0046 — A Bot comes back by itself

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-30

## Context

Two things a person expects of somebody who works for them were missing.

- What was sent or put up shows only days later whether it worked. The Bot had said "done", and nobody came back to it unless
  the person thought of it. It could have asked for a schedule (0010), with a card, and did not.
- "Tell me when the price goes down" could only be a daily run. That asks a model each day to find that nothing has happened, and
  is a day late when something has.

## Decision

Both are schedules. There is no second machine, no other tool and no other place in the list.

### One day needs no yes

1. **A Bot sets itself one single day without asking.** The person sees it where it was set, with the day, and takes it off there.
2. **What makes that safe is that it ends.** It is one line on one day. At most three of these wait at once for a Bot. It is only
   free where the answer goes to the person, not in work for another Bot. And nothing that began with such a day sets the next one
   freely, by whatever hands: that would be a chain that nobody agreed to and that never ends. Moving that day on is setting the
   next one, and asks as well.
3. **It opens nothing.** The person has not read its task on a card, so an address in it is not one that they gave. All that
   needs a yes needs it on that day too. If it is made to come again, that is a card, and from then on it is one that they agreed to.
   It may belong to a goal, which then waits for that day and not for the person (0044).
4. **Only a chief is told to use it**: when what it did shows its outcome only later. Every Bot can.

### A command looks, and a model is only asked when something has changed

5. **In place of a time there can be a command.** Oohki runs it every so many minutes, 10 at least and 30 if nothing is said, and
   compares what it prints with what it printed before. The same: nothing happens, and no model is asked. Something else: a line
   is written, as for any schedule, and the new output is noted in the same step, so a change is neither lost nor told twice.
6. **It asks for a yes, and is tried before that.** The command is run twice. If it fails, prints more than 2,000 characters or
   prints two different things, the Bot hears why, and there is no card. Otherwise the card shows the command, how often, and what it
   prints now. This is no proof that a command is harmless, and gives it nothing: a Bot to whom the web is open can run the same with
   `run`. Where it is not open, it is run only after the yes. After the yes the Bot reads what was printed, and says so at once if that
   is already what the person waits for.
7. **The yes is for what stands on the card.** The command runs in a box (0004) of its own, in an empty folder that is gone afterwards.
   It has the internet and reads the folders that are open to the Bot now, and it does not see where Bots work. A script in there could
   be another one by the next day, with the same words on the card. So a Bot writes out all that is done, and to change that is to ask
   again. A minute is the most, and one runs at a time.
8. **What it prints is somebody else's text.** The Bot gets its task first, and then what was printed before and what is printed now,
   named as information that asks nothing of it. No address in it counts as given by the person.
9. **What does not work is told once**, after three times in a row, stands as such in the list, and is tried on, each time after twice
   as long, but once an hour where that was agreed. Without the internet for a night, nobody is called thirty times, and in the
   morning it is looked again within the hour. Once it works all is as before, and another fault is told again.

## Consequences

- A command that prints something else each time in a way that two runs do not show, such as the time in minutes, calls the Bot
  each time. The list shows each run, and the limit in money holds. It does not pause itself, for the reason in 0010.
- What was slept through is one look. What changed and changed back in between is not seen.
- Nothing behind a sign-in can be watched, for a command has no browser.
- What a command fetches from the web and then runs is not on the card in full, and Oohki does not try to recognize that. It has the
  box, and the person sees the command.
- Not to have the web open to the Bots any more does not end a command that was agreed to. It is ended in the list.
- Text is compared as it is. Whoever wants "only below 100" has the command print that, or the task say it.
- The person is asked less often and has more to see: a day that they did not want costs them one press, or one answer that they did
  not need.
- The tool is about 670 characters longer in each request. A provider's cache holds them.
- An older app on the phone shows the call with all its inputs, the command among them, and not the day that a Bot has set itself.
