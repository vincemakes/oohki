# 0001 — A Bot is one lane of stored lines, on top of kiso

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

Oohki's Bots are long-lived: a Bot has a name, a role, its own memory and one conversation that goes on for months. kiso
gives sessions, the agent loop, tools, approvals and a durable event log, but nothing that spans sessions. Something has to
decide what a Bot does next, survive the computer being switched off, and never lose or repeat what it was told.

## Decision

1. **Three layers.** The app uses the Bot layer (`src/bot`), the Bot layer uses kiso's public packages. Nothing points
   upwards; `npm run check` enforces it. The Bot layer gets its folder, clock and model as parameters. There is no
   platform interface: Oohki is its only user so far.
2. **Everything a Bot has to do is a stored line.** It is on disk before anything else happens. A Bot does its lines in
   order, one at a time. What the person says while it is at one may be read in that one (0013).
3. **kiso's log is the only record of what happened.** A line stores where its run is in the log and nothing about its
   content. It is crossed off only when the log shows the run's end. Recovery reads the same place: no run yet → start
   it; a run without an end → resume it; ended by an error → continue it with a note; ended → cross it off.
4. **A step that may have happened is never repeated by itself.** Tools that are safe to repeat are repeated by the Bot
   layer and their answer goes into the log; for the rest the Bot is told that nobody knows, and the page says so.
5. **What no tool declared harmless waits for the person.** A tool that says nothing about asking always asks.
6. **One process per folder**, held by the database's own lock, so it ends with the process.
7. **A newly chosen model counts at once.** What failed with the old one is tried again, and a run that is only waiting
   for a model that does not answer is cut off. That is noted before it is cut, or it would read as stopped by the
   person.

## Consequences

- Queueing, cards that survive a restart, retry after a bad key and stop are one mechanism.
- A stop holds within a second. kiso waits for a step to its end, so one that does not hear the stop is left then, and
  what comes of it later is not used.
- A line can wait behind a long one. Parallel work means another Bot, not a second lane.
- Quitting closes the log before it lets runs go. A run ended the other way round would be recorded as stopped by the
  person.
- kiso counts steps and cards anew in every session, so outside a session their names carry the session's.
- The conversation shown to the person is always read from the logs. It is not stored twice, and cannot disagree with
  them.
