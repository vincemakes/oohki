# 0028 — A question that stops nothing

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-28
- Changed: a question is closed with `close_question` (0034)

## Context

While Bots work on a goal for days, things come up that only the person can decide: which server, which name, whether they can
try it on a phone. Until now there were two ways to ask. A card stops the step it belongs to, which is right for a yes to
something that cannot be undone, and wrong here: everything else could go on. A sentence in an answer stops nothing, and is
gone after the next report.

In a goal that ran for days the chief kept a list of its own in a file. The person answered in the conversation, in passing,
and the list did not always follow: one point stood open for two hours after it had been decided.

## Decision

1. **There are two kinds, and which one it is follows from what it stops.** What waits for the person is "Needs you", as
   before. What the chief goes on without is a question.
2. **A question belongs to an open goal, and only the chief asks.** It has the question, what is done until there is an answer,
   and up to three choices. A dozen may be open for one goal. It is one tool, `ask_person`: ask, change, close, withdraw.
3. **They stand where the goal stands**, first in it, and as a number in its line and beside the chief. There is no page of its
   own and no notification.
4. **Answered there, it is closed by the program.** The answer is a line of the person's in the conversation, with the question
   above it, and is for that goal.
5. **Answered in passing, it is closed by the chief.** With each line of the person's Oohki tells the chief which questions are
   open, in a few words, and only then. The chief can close one as answered only when there is such a line. What it took from it
   is written beneath the line, with a way to take it back.
6. **When nothing but questions is left, it is "Needs you".** That is worked out from how the goal stands, not said by the model.
7. **No answer is an answer too.** The work goes on as the question said. When the goal ends, what was never answered is listed
   with what was done instead.
8. **An answer is not a yes** to publish, pay or delete. Those have their cards.

## Consequences

- One more tool for the chief, some 200 tokens in each of its requests; nothing for the other Bots. Open questions add a line or
  two to what the person says, and nothing when none is open.
- The chief can take something for an answer that was none. It is seen at once and taken back with one click.
- Whether a real model asks when it should, and not too often, has not been measured.
