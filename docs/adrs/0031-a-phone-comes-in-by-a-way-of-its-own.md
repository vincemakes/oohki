# 0031 — A phone comes in by a way of its own

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-28

## Context

Bots work for days, and what they need from the person cannot wait until the person is back at the computer. An iPhone app is to
answer, give a task, look and stop. No Bot runs on it. 0003 says that reaching Oohki from another device needs a way in of its
own, and that loosening the page's checks is not it.

Whoever holds a paired phone can give a Bot a task and say yes to a card. That is enough to have things done on this computer. So
what matters is who can become such a phone, and how fast one stops being it.

## Decision

1. **Off until switched on, and Oohki still listens on 127.0.0.1 only.** Another program on this computer leads to it over
   HTTPS. Today that is `tailscale serve`. One file, `src/app/way.ts`, knows this. It asks the program how it stands and changes
   nothing there: the settings show the command that is missing, and the person types it. The app knows an address and a code.
2. **What comes from outside is told apart by the marks that program adds**, and those cannot be left out by who is outside. Such
   a request must name the one address, have come over HTTPS, not from the open internet, and not from a browser. It gets neither
   the page nor the page's token accepted, also when it names 127.0.0.1. A request without marks is held to 0003 as before, and a
   phone's key opens nothing there.
3. **A code pairs, once.** 128 random bits, on the screen as a QR code, good for two minutes, the latest only. After ten wrong
   ones none is taken for two minutes.
4. **Each phone has a key of its own**, 256 random bits. Here only its SHA-256 is kept, in a file only this user can read.
   Removing a phone, or switching the way off, ends its stream at once and refuses its next request.
5. **What a phone may ask for is a list**, in the server. What is not on it is refused, also what the page learns later. Not on
   it: keys and models, services, skills, limits, the whole web, folders and files opened on this computer, letting a Bot go, and
   other phones. A Bot and a team can be made and named there, for that can be taken back with the same hand.
6. **A phone is sent little.** The last 12 lines of each Bot, then a page of 40 when it asks. Of what was done for a line it gets
   the few words the page would show; all of a step only while that waits for a yes. It is told of a line four times a second at
   most, and not at all when nothing it shows has changed.
7. **What a phone sends is done once.** It gives each request a name and sends it again when it heard no answer.

## Consequences

- One more package for the page, `qrcode-generator`, which has none of its own.
- Face ID before a risky yes is asked by the phone. The server cannot see whether that happened.
- The names of requests are held in memory. One that is sent again after Oohki was started anew can be done twice.
- Any phone in the person's own network that has a good code can pair, whichever account it is signed in to there.
- Only a program that adds the marks is supported. One that passes requests on without them makes a phone look like this computer.
  It still has neither the page's token nor a way to get it.
- The words a phone shows for a step are made on the computer. Another language for the phone has to be asked for there.
