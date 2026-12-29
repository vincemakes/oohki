# 0038 — What they write goes before a card

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29
- Amends: 0013, point 5 (while a card waited, the card came first)

## Context

A Bot asked for a yes, and the person wrote to it instead: a question about it, a change to it, or simply "yes". The words
waited until a button was pressed. So one had to say yes or no to something one had just asked about, to be heard at all.

## Decision

1. **Their words put the card down.** What the person writes into the work under way (0013, point 6) is read at once, and
   every card open in that work is answered with: not done, they wrote instead, read that first, what they decided in it
   holds, ask again only if it is still needed. Whether a new card comes is for the Bot to see. Only what the person writes
   does this: no report of another Bot, no schedule and nothing of Oohki's own.
2. **A plain yes or no is the button.** It does all that the button does and is not read as a line besides. Plain is a short
   list in one file (`src/app/yes.ts`), in English and Chinese, and nothing but that in the message. It counts when just one
   card is open there, it is of the Bot that the message goes to, and the page says that this card was in view when they
   began to type. In all other cases it is words, as in point 1.
3. **Nobody guesses.** No model and no rule decides that somebody has agreed. "Yes, but at nine" is words: the Bot reads
   them and asks anew.
4. **The words are stored first, given to the run next, and the card is put down last.** Wherever Oohki goes down in
   between, the card is open still or the words are brought again, and the Bot is told both together.
5. **On the page the card becomes one line where it stood**: "Did not ... You wrote instead". It stays among the steps.
6. **The same whatever a Bot runs on**, in the team chat, in a task for another Bot and after a restart.

What stays: a card of a program that work was handed over to (0006) stops nobody and is left as it is. An answer to a
question (0028) puts no card down.

## Consequences

- Tested with `kill -9` when the words were stored, when the card was put down and when the program had been told, on Claude
  Code and on Codex with a stand-in for the model: the words were read once, and nothing was done without a yes.
- Words that were said while a step ran put down a card that follows in the same answer too: they are not read yet.
- What was picked on a card for a goal is not carried over to the next one.
- In the team chat a yes without a name goes to the chief, as all words do. "@Builder yes" answers a card of Builder's.
- A page or phone that does not say which card was in view has its yes read as words. The Bot then asks once more.
- A yes from the phone to a card that wants Face ID (0031) is given with the button. The phone names no such card with what is
  written, so a yes written there is words. That is a rule and not a gap: nobody gets around Face ID by typing.
- A yes that is written to a card for an upload (0036) is for that one upload. "From now on" is only ever a button.
- Whether a real model answers first, and asks again only when it has to, **has not been tried**.
