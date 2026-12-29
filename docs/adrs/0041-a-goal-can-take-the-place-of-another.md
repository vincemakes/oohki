# 0041 — A goal can take the place of another

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29
- Adds to: 0008 (Bots work on a goal together)

## Context

In a run of several days the person changed their mind twice about what they wanted. Each time the chief put a new goal to them,
and nothing in the tool let it say that the new one was meant instead of the old. So the old ones stayed open. Days later they still
stood above the conversation with "Needs you", though nobody had anything to do for them.

A Bot that came in with the new goal was to go on from what the old one had found. It was refused the folder, for it had never been in
on that goal, and wrote down that it worked from what had been said in the chat instead.

Several goals at once are ordinary too. That a new one ends the others, or cannot begin before they have ended, would be wrong here:
one chief leads all of them.

## Decision

1. **A goal that is begun leaves the others open.** Only one that is named ends: `begin_goal` has `instead_of`, as `give_task` has.
2. **The card says what the yes does to the others**: which one ends, and which stay open beside the new one. A phone shows the same.
   When nothing else is open, it says nothing.
3. **With the yes both happen at once**, in one write. The old one is `replaced`; what is under way for it is stopped as with Stop,
   and the chief is told which tasks those were. What the person wrote for it and nobody has read yet is read for the new one.
4. **Whoever is in on the new one is also in the folder of the old one**, and of the one before that. Nothing is copied or moved.
5. **Oohki does not ask the chief whether it forgot.** The person sees on the card what stays open, and can say no.

## Consequences

- One field more in a tool that only a chief has, some 60 tokens.
- A chief that forgets to name the old goal leaves it open, as before. Now it can be seen before the yes.
- One goal takes the place of one. Any other is ended with `end_goal` or with Stop.
- A real model named the right one of two open goals the one time it was tried, on 2026-12-29. That is no measurement.
