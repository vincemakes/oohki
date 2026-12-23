# 0007 — A Bot may run on Claude Code

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

A Bot needs a model, and until now that meant a key and an address. Many people pay for a plan with Claude Code already and
would rather have their Bots, the chief too, work on that. Its sign-in is for Claude Code and not for other programs, so it
cannot simply be used as an address (0006, point 9). But the program can be run for them, as it is, one line after another.

## Decision

1. **The person's own program stands in the place of the model, and is not made into one.** It runs unmodified with its own
   tools, takes its own steps and signs in by itself. Oohki gives it the Bot's role and speaks with it through its input and
   output. Nothing is taken from it to be used elsewhere.
2. **The log stays Oohki's.** Each step the program takes is told to the Bot's log as a call, one after another, as if a model
   had made it. So the page, the cards, recall and what happens after a crash are the same as for every Bot.
3. **What a Bot may do does not depend on what it runs on.** Its own folder freely, the person's when opened, a card for the
   rest (0004). The program's own sandbox for commands is always on, and without it a line does not begin. The person's own
   settings for the program do not count here: what they allow there was not said to a Bot.
4. **Oohki's tools are offered to it**: recall, remember, opening a folder, reading a page, handing work over. They ask as
   they always do. What needs somebody at a terminal, or goes on after the answer, is switched off with the program's own
   options.
5. **One session for a stretch.** The program runs while a line is worked on and ends after it; the next line goes on with the
   same session. Its name follows from the stretch, so there is nothing to lose. If the session is gone or broken, a new one
   is told what was said. Another choice of program begins a new stretch.
6. **A yes is for one step.** If Oohki goes down between the yes and the step, the very same step may be done once without
   asking again; anything else asks.
7. **Each Bot can have its own choice**, and has the common one without it. Nothing changes over by itself: at a limit, or
   signed out, the line stops, says so, and is kept until the person tries again or chooses otherwise.

## Consequences

- All of 0006, point 9, holds here too, and so do its open questions on terms. A Bot on a plan answers one person's lines; a
  timetable or many Bots at once would be another kind of use, to be looked at when Oohki has them.
- Claude Code keeps its own record of these conversations where it keeps all of them. Letting a Bot go does not remove it.
- It brings its own long instructions, so a short line costs more of a plan than it would cost with a plain model.
- It searches the web by itself, without a card: what it looks for goes to its maker, as the whole conversation does.
- A command asks for the internet site by site. A yes to a site holds until the line is answered.
- A helper of its own is shown as one step. What the helper asks for is a card; what it need not ask for is not shown.
- The log keeps the first 2,000 characters of what a step gave back. Claude Code has the whole.
- What starts with a slash, or names a file with an @, is a command to the program. A person's line is sent so that it is
  neither: it would read the named file without asking, also in a folder that is shut.
- Its sandbox can be had on macOS, and on Linux with what it needs there. Elsewhere such a Bot does not begin.
- That it asks through its output, and takes tools over the same pipe, is what its own SDK uses and is not in its handbook. It
  was seen to work with version 2.1.303, with a stand-in for the model. If it changes, a line fails; it does not go on
  without asking.
- Codex can be handed work, and cannot be what a Bot runs on yet.
