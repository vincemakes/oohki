# 0012 — A goal can have a time

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context
A person wants something larger done while they are away, for a night or for three days. As goals were (0008), such a
run stopped after a few hours at the latest: after 24 tasks, at the first card nobody answered, at the first limit of
the plan, or when the chief had asked a question. Each of these is right when the person is there, and each ends the
work when they are not.

## Decision

1. **The person gives a goal a time, and the time takes the place of the number of tasks.** 1 to 168 hours, on the same
   card as before. Without one, everything is as in 0008. The chief gives a time only when the person did.
2. **Until then nobody is waited for.** When nothing goes on, the chief is told so and asked for the next tasks. After
   three such answers in a row in which it did nothing, it is the person's turn: more of the same would only cost.
3. **A card that nobody answers for ten minutes is answered with that**, and not with a yes. The Bot is told that the
   person did not answer, does without it, and says at the end what it needed. The page tells a no from no answer.
4. **What could not go on is tried again by itself**, on the same model or plan. A limit is tried again when the program
   says that there is more, and without such a time after 15, 30 and then every 60 minutes; anything else after 1, 5, 15
   and then every 60. What only the person can change is not tried: no model, a program that is not there or not signed
   in, their own limit for the month.
5. **Sites that are needed again and again are agreed to with the goal**, by name, 40 at most. They are open to those
   who work on it, for as long as it is open, to read and to load from. A site is that exact name and not what is below
   it.
6. **When the time is over, no more tasks are given.** What is under way is finished, what had not begun is not begun,
   and what stands still is ended after five minutes, or ten when it waits for a card. Then the chief is asked once to
   look at each condition and to end the goal. The person can give it a day more.
7. **The time is a point on the clock and is stored with the goal.** One look every 30 seconds sees what only time
   brings. So a crash, a restart or a computer that slept changes nothing about it.
8. **The person is called when the time is over, for a card, and when only they can help.** Not for each round.

## Consequences

- A yes can cost a great deal of a plan or of money. The limit in money (0009) holds as before. For a plan there is no
  bound but the plan's own, and what a person has set there for use beyond it.
- Up to eight Bots can be on a goal, where it was five: who builds, who tries it and who tells others of it are not the
  same.
- What a Bot can read it could send to a site that was agreed to. The card says so.
- A yes that comes after ten minutes is too late. The Bot may ask again in a later task.
- The terms of a plan speak of ordinary, individual use. This is one person's work, begun by their yes, in the
  unmodified program, but days without a pause are more than most people use. A maker may slow it down or say no. One
  more reason to ask before the first release.
- In its own window Oohki keeps the computer from falling asleep by itself while such a goal goes on, and only then. It
  still sleeps with its lid closed or without power.
- What commands take of the memory and the disk is bounded for all Bots together (0014).
- Measured with a model that answers at once: a round takes as long with 380 tasks behind it as with 20.