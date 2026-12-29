# 0040 — A phone sees to one Bot

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

Somebody who is away wants to know what a Bot remembers, pause what it does every morning, give it a stronger model for a hard task,
or make a new Bot. 0031 keeps models off the list of what a phone may ask for, with the keys. But a model and a key are not the same
risk: to choose among what is connected opens nothing new, and to connect something sends a key or the person's words to a new place.

## Decision

1. **Five things more on the list of 0031**: `about` (what a Bot keeps, what it does at set times, and the models that are
   connected), `time`, `connect`, `share` and `hire`.
2. **From a phone, `connect` and `share` are for one Bot, and only for a model that is offered now.** With a key, a card, an address
   that is not connected or a model that is not in the list they are refused as not from a phone. So no request of a phone can
   connect a service. The server checks this, not the app.
3. **What all Bots use by default is chosen on the computer**, as are keys, services, skills and limits.
4. **What a Bot remembers is read on the phone and not changed there.** To change it, they tell the Bot.
5. **It is asked for when the page of a Bot is opened**, and not sent along with everything else.

## Consequences

- Whoever holds a paired phone can put a Bot on a dearer model that is connected. The limits on money hold as before.
- They can read all that a Bot remembers. They could have asked it.
- The phone shows no problem of a service. A model that cannot be used says so when it is chosen, or in the conversation.
- What changes on the computer while the page is open is seen when a line of that Bot ends, or when the page is opened again.
