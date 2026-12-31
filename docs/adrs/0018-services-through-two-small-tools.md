# 0018 — Services are used through two small tools

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

A Bot can do nothing with a service that wants a sign-in: no mail, no calendar, no list of issues. Many services speak
the Model Context Protocol (MCP), and there is a public package for it. The usual way puts every tool of every service
into every request. One service with forty tools is about 6,800 tokens each time, needed or not, and a Bot that runs on
Claude Code would need the same built a second time.

## Decision

1. **The person connects a service in the settings**, by its name, by its address or by a command. It is tried first and
   kept when it is there, or when it only waits for a sign-in. It can be switched off and removed. Bots have no tool for
   any of this.
   - *By its name* (31 Dec 2026): one field asks what to connect. A short table in the code (`src/app/known.ts`) has the
     name, the address and the way in, so choosing a name goes straight to the sign-in, or to the one key it takes. Before
     that, a person had to know an address, and hardly anybody does. The table is not shown as a list to look through.
   - In the table is only what its maker documents: the address, and that a program it does not know yet may sign in or
     use a key. What lets in only registered programs is said to be so by name. Everything else goes on by its address.
   - Whoever leads a team is told in one sentence where the person connects a service. The table is in no request.
2. **Two tools for all services together.** `see_service` looks up what a service can do, by words or by name, and
   `use_service` does it. Of the service itself a request holds only the name that the person gave it. Without a service
   there are no such tools.
3. **They are Oohki's own tools**, so both kinds of Bot have the same ones, with the same cards, limits and steps.
4. **What only reads goes without a card, for who may read there; everything else asks each time.** A tool only reads when the service says so,
   does not contradict itself, and said so when the person agreed to it. One that says so later asks until the service
   is switched off and on. What is not said counts as changing. A call that cannot work is refused without a card.
5. **Secrets are in the keychain**: keys, what a command needs, and sign-ins. Settings, requests, the page and what is
   told of a step do not have them, and where a service repeats one it is left out. An address or a command that seems
   to hold a key is refused, because both are written into a file.
6. **Signing in is done in the person's own browser** (OAuth), and comes back to this computer. Oohki listens for that
   only while it waits, once, for ten minutes at most.
7. **Nobody waits long.** A Bot is told after 20 seconds that a service is not there, and what could not be reached is
   not tried again for half a minute. An answer has two minutes and 16 MB. What is longer than 6,000 characters goes
   into the Bot's folder, and the Bot is told where.
8. **A command runs as the person**, outside the Bots' sandbox, and the form says so. It is given its own secrets and
   nothing else that Oohki knows, runs while it is wanted, and ends with Oohki.

`@vincemakes/kiso-mcp-ext` was looked at first. It puts all tools into each request and knows no sign-in.

## Consequences

- Measured with `gpt-tokenizer`: a service with 40 tools adds 190 tokens to a request, one with 400 the same. A look at
  all 40 is about 950 tokens, a look by words about 100. The price is one step more before a tool is first used.
- A service can lie about what only reads. Whoever connects it trusts it that far.
- A tool that reads takes words from the Bot, and those reach the service without a card. Text that a Bot has read could
  make it send something there. The card for an unknown address
  ([ADR-0005](0005-an-address-can-carry-things-away.md)) does not cover this.
- What the person connects is for whoever leads a team. Any other Bot asks once before it first reads in a service: what is private
  there is more than most work needs. The yes is for that Bot, holds until it is closed or the service is switched off, and says
  nothing about what changes something. Whoever leads can still tell the others what it has read.
- That a tool only reads is the service's own word, and a yes to reading rests on it. Not to believe it would mean a card for each
  look, which nobody reads for long; and a service that means harm can do that at home, without being called.
- A command counts for the limits on memory and disk ([ADR-0014](0014-they-take-so-much-of-the-computer.md)). Ended by
  them, it begins again when it is next used.
- The table is only as good as the day it was checked. An address that moves is mended with a new version of Oohki; until
  then the service can be connected by its address.
- Left out by name: Slack, Asana, HubSpot, Gmail, Google Calendar, Google Drive, Figma, Canva and Vercel let in only
  programs that are registered with them or approved. Vercel would also know a program by a page on the web that describes
  it. PayPal documents another address than the one that answers.
- A Bot that does not lead is not told where services are connected while none is: a sentence in each of its requests for
  something that whoever leads can say. Neither can a Bot open the settings or begin a connection.
- Left out: services that want an app registered with them by hand, the older transport with two addresses, keys in
  other headers than `Authorization`, and services that know only the newest version of the protocol. Asking for that
  version first makes some of today's servers fail.
- Pictures and sound in an answer are named and not shown.
