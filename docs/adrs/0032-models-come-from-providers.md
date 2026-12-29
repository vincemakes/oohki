# 0032 — Models come from providers that are connected

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-28

## Context

Until now a model was chosen together with its service, its address and its key, in one form, and for one Bot at a time. Which
services were connected could be seen nowhere. A key could be neither changed nor taken away. With several Bots on several
models the person had to open each to see what it runs on.

Some services pass requests on to many makers with one key. Command Code and OpenCode are two of them. They could be typed in as
an address, and then did not work for a part of their models: they list more than a hundred, some are asked in OpenAI's way and
some in Anthropic's only, some only draw, and some requests are refused without a number for the conversation.

## Decision

1. **To connect a provider and to choose a model are two things.** A provider is connected once, in the settings, and that is the
   only place where a key is typed. Everywhere else one list has all models of all that are connected.
2. **The settings say who runs on what**, one line for each Bot, and first the default. A Bot has a model of its own or goes with
   the default. What is chosen beside a Bot's box is for that Bot, the chief too.
3. **A key is tried before it is kept.** The list of models tells whether it is good. Where anybody is given that list, a request
   with nothing in it is sent as well: a wrong key is refused, and no model runs.
4. **Taking a provider away says first whom it concerns.** Those Bots go on with the default. What the default runs on cannot be
   taken away.
5. **A relay is one entry in a table**: its address, where each of the two ways is, and what it wants to be told. Which way a
   model takes is read from the relay's own list, never guessed from its name. Models that do not write are left out, and so are
   those a relay gives away for its own program only.
6. **A relay that wants to know the conversation is given a number that says nothing else.** It is made from a secret of this
   computer. No other service is given one.
7. **What a plan pays is not counted, everything else is.** OpenCode Go is a plan. Command Code sells both with the same key, so
   it is counted.
8. **The key of an address goes with the address.** Who had typed a relay's address before finds it under its name, with its key.

## Consequences

- With "Use balance" on, OpenCode Go takes real money once the plan is used up. Its answers do not say so, and Oohki does not
  count it.
- Command Code lists no prices. Models that are not in our own table are counted as dear ones, so the limit can come too early.
- The lists are asked for when the settings or the list of models is opened. A model that is gone stays chosen until then.
- A new relay with other ways than these two needs more than an entry.
