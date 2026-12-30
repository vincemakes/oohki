# 0010 — A schedule only writes a line

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24, points 2 and 8 and the second consequence changed on 2026-12-30 by 0046

## Context

A person wants some things done without asking each time: look for news every morning, settle something in three days. The
computer sleeps at times, and nobody is there when the work is done. What goes wrong then is known: the same work is done
twice or not at all, three missed mornings come back as three runs at once, a job begins without anybody having wanted
it, or it says every day that there is nothing to say.

## Decision

1. **When it is time, that becomes a stored line of the Bot (0001), and nothing else.** The queue, what happens after a
   crash, the cards, the limit in money and the way to stop are those of every line. The line, and the note that this time
   is done with, are written in one step, so a time is neither lost nor done twice.
2. **Nothing that comes again is on a schedule without a yes.** The Bot puts it on a card: what will be done, in full, and when. Another
   time, another task and going on after a pause want a yes too. To pause or to end one does not. What the person does in
   the list is their yes. One single day a Bot may set by itself, within the limits of 0046.
3. **Once on a date, every day, or on chosen days of the week, at a minute of the person's clock.** Where the clock is
   moved, a time that is there twice is done once, and one that is not there is done as much later. What comes again can have a
   last day (added on 2026-12-29: "every morning until Sunday" had become a card for each morning).
4. **What was slept through is made up for once**, and the run is told how many there were. It is left out when the next
   one is nearer than the missed one, or the same work would be done twice in a row.
5. **One run at a time.** While one is under way, or waits for the person, no second is begun. One that could not go on is
   tried again when the next is due.
6. **A run is told all it needs**: the task, whether it is late, and what the Bot answered the last time. So it does not
   depend on the conversation in which it was set. Its answer is in the Bot's conversation, and the person can talk
   about it.
7. **Whether silence is right is part of the task.** With nothing to tell, a run answers with one word that Oohki knows,
   and the person is not called. Any other answer calls them: a mistake is a call too many, not one too few.
8. **An address in a task counts as given by the person**, since they have read it on the card. Otherwise the run would
   stop in front of a page at nine in the morning, with nobody there to say yes. One that it has set by itself, nobody has
   read, so its addresses do not count. Everything else that needs a yes needs it
   as before.
9. **One timer looks at most a minute ahead**, and there is none while nothing is set. A timer for tomorrow stands still
   while the computer sleeps and knows nothing of a clock that is moved.

## Consequences

- It runs only while the computer is awake and Oohki is open. The card says so. It does not keep the computer awake.
- A model is asked at most daily for one schedule by the clock. What has to be looked at more often is looked at by a command (0046).
- A schedule does not pause itself after failures. Each failure is told, the limit in money bounds what it can cost, and
  one that had stopped by itself would be missed when the network was only gone for two days.
- A run that waits for a yes holds up the lines behind it, as any line does.
- When the computer is taken to another time zone, the times follow once Oohki is started again.
- Every Bot has one tool more, which is about 1,060 characters in each request. A provider's cache holds them.
- Tested with `kill -9` after the yes is written, after the line, after both, and during the run.
