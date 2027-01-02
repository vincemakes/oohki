# 0009 — A limit in money, looked at before every request

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

A Bot takes as many steps as a line needs, several Bots work at once, and a line that failed is tried again. All of that is
paid by the person. Until now the only bound was 40 requests for one line, which says nothing about money: with one model
that is a cent, with another it is dollars. What a request costs is known only when its answer is there, and the services
do not tell how much is left.

## Decision

1. **There is one place for it: right before the model.** Every request to a model that costs money goes through it, also
   the repeated ones and those that shorten a conversation. A Bot does not know of it and cannot get around it.
2. **Before a request the limit is looked at, after it what it took is written down**: per day, Bot and model, in a file of
   its own. A restart changes nothing.
3. **Two limits, for a day and for a month, for all Bots together.** There are some from the beginning, 5 and 50 dollars.
   The person changes them or takes them away. Days and months are those of their own calendar.
4. **At the limit a line stops and is kept**, with what was already done for it. It says so on its card. It goes on by itself
   when the person allows more, and not when a new day begins: nobody may be there then.
5. **Prices are in the program, with their date and where they are from.** What a service itself says in its list of models
   goes before them. A model is found by its whole name, never by a part of it.
6. **When something is not known, too much is counted rather than too little.** A model without a known price costs as much
   as a dear one, and the settings say so. An answer that was cut off, or came without its use, is guessed from its length.
7. **What runs on the person's own computers or network is free. Claude Code and Codex are not counted**: they draw on a
   plan that has its own limit (0006, 0007).
8. **It takes the place of the 40 requests.** Bigger work needs more of them, and a Bot that is cut off cannot say what it
   has found, so that all is done again. What ends a line is that it is done, the person, the time of its goal, or this
   limit, as with Claude Code (0007, point 9).

## Consequences

- The limit can be passed by what is under way when it is reached: one answer for each Bot at work.
- What is counted is near the bill and is not the bill. Prices change, and some plans and discounts are not known here.
- With a cheap model that has no known price the limit comes much too early. The person sees why, and can raise it.
- A paid service behind an address on the person's own computer is taken for free.
- A Bot on a free model that goes round in a circle does so until the person stops it, or its goal's time is over.
- There is no limit for one Bot yet. What each spends is written down, so it can be added.
