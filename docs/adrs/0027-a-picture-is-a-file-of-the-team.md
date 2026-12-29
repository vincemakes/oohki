# 0027 — A picture that is sent is a file of the team, and the model sees it once

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-25

## Context

A person could only write to a Bot. Whoever wanted to show a page that looks wrong had to describe it, or save the
picture somewhere, look up its path and have the folder opened. Often it is not the Bot they write to who needs the
picture: the chief is shown it and gives the work to another.

A picture is also large. It is sent to the model again with every request as long as it is part of the conversation, and
some models refuse a request that has one in it.

## Decision

1. **A picture goes with a line**, up to eight of them. One pastes it, lets it go over the window or picks it with the
   plus. It waits in the box until the line is sent. A line may be nothing but pictures.
2. **It is kept as a file, in a folder of the team**, and the line keeps its name. All Bots of that team can read there
   without asking, and no other team can. The name is made from what is in it, so the same picture is one file.
3. **The Bot that is written to is given the picture itself, and is told where the file is.** So it can name the file in
   a task, and look at it again later. A new stretch of the conversation begins without the picture and with that path:
   it is paid for only as long as it is what one talks about.
4. **The page makes it smaller before it is sent**: 2,000 points on the longer side at most, and 3.5 MB. The models do the
   same with larger ones. What the browser cannot open is refused there, in words.
5. **What it is, its first bytes say**, not its name: PNG, JPEG, GIF or WebP. The server takes nothing else.
6. **Whether a model takes pictures is tried, not looked up.** No list says it for all services. When a service refuses a
   request that has pictures in it, the same request goes there once more with a sentence in the place of each. If that is
   taken, the rest of that stretch is done in this way, and the Bot can say that it did not see the picture.

## Consequences

- *(Replaced by 0042: any file can be sent.)* Only pictures can be sent. Other files still go the old way: say where they are,
  and the folder is opened.
- A service that takes pictures and quietly drops them is not found out. Its model will say that it sees none.
- A Bot that does not run on Claude Code cannot look at a picture by its path: it sees those that it is sent, and no
  others. A chief that gives it a task has to say what is in the picture.
- What was sent stays when the line is taken back, and when a Bot goes. Nothing cleans that folder up yet.
- With a refused picture a stretch costs one request more, which the service does not charge for.
