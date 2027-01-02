# 0007 — A Bot may run on Claude Code

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23
- Changed: it is given few tools from the start and fetches the rest (0034); Codex can be what a Bot runs on (0035)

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
4. **Its own tools stay as they are, and Oohki's are offered beside them**: recall, remember, opening a folder, handing work
   over. For files, commands and web pages it uses its own. Thirteen of its tools are switched off with the program's own
   option, because here they cannot work or would leave the conversation: `AskUserQuestion`, `EnterPlanMode` and
   `ExitPlanMode` need somebody at a terminal; `CronCreate`, `CronDelete`, `CronList` and `ScheduleWakeup` are for later, and
   the program ends with its answer; `EnterWorktree` and `ExitWorktree` leave the Bot's folder; `ListAgents`, `SendMessage`,
   `Workflow` and `ReportFindings` reach beyond the conversation or have no place to be shown.
5. **It reads web pages with its own `WebFetch`, and the person is asked as with every Bot** (0005): only if they have
   shut the web, then not for an address they gave, but for one the Bot made up, once for a site. This computer and the
   network it is in are refused before it asks.
6. **One session for a stretch.** The program runs while a line is worked on and ends after it; the next line goes on with the
   same session. Its name follows from the stretch, so there is nothing to lose. If the session is gone or broken, a new one
   is told what was said. Another choice of program begins a new stretch.
7. **A yes is for one step.** If Oohki goes down between the yes and the step, the very same step may be done once without
   asking again; anything else asks.
8. **Each Bot can have its own choice**, and has the common one without it. Nothing changes over by itself: at a limit, or
   signed out, the line stops, says so, and is kept until the person tries again or chooses otherwise. For a goal with a
   time it is tried again by itself, on the same plan, when the program says there is more of it (0012).
9. **It ends when it is done, not after so many steps.** There was a limit of 200. In the first long goal it met 5 lines of
   121, with 18 % of all steps. None of them went round in a circle. They were cut off before they had said what they found,
   so whoever had given the work knew only that it was not finished, and gave it again. What ends a line now is the person,
   the time of its goal, or the plan.

## Consequences

- All of 0006, point 9, holds here too, and so do its open questions on terms. A Bot on a plan answers one person's lines; a
  timetable would be another kind of use, to be looked at when Oohki has one. Several Bots on one goal: see 0008.
- Claude Code keeps its own record of these conversations where it keeps all of them. Letting a Bot go does not remove it.
- It brings its own long instructions, so a short line costs more of a plan than it would cost with a plain model.
- It searches the web by itself, without a card: what it looks for goes to its maker, as the whole conversation does.
- Its `WebFetch` differs from Oohki's own reading. It has a list of sites, mostly of documentation, that it reads without
  asking, also at an address the Bot made up. It gives the Bot a smaller model's answer about the page and not the page, on
  the person's plan. Oohki does not see the links on it, so each new site they lead to is asked for. A name that leads into
  the person's own network is not noticed by Oohki; it was seen to use https there too, which such a device can hardly answer.
- A command that stays in the sandbox is no card. The program asks about one that it cannot read, such as one with a
  variable in it; Oohki says yes, for a yes opens nothing there. It was tried with 2.1.303: writing or reading outside, in
  another Bot's folder or in the program's own settings fails also after a yes. No command leaves the sandbox (0025). What a
  rule of the person's company wants asked is a card. In a command of several parts the program does not say that a rule was
  the reason, so there it is not asked; the sandbox holds it all the same.
  **Known limit.** A company can keep commands out of the sandbox with `sandbox.excludedCommands` in the settings it manages
  (the person's own do not count here). Those run outside it, and since they cannot be told apart from the others by what
  the program asks, they are no card either.
- A command in the sandbox cannot ask the system whom to trust, and Python has no list of its own. So every command is told
  of the list that Node goes by, unless the person has set one. The program itself is not told: whom it trusts is a matter
  of how the person, or their company, has set it up. The same with Codex (0035), and with a helper of either (0006).
- With the web shut, a command asks for the internet site by site. A yes to a site holds until the line is answered.
- A helper of its own is shown as one step. What the helper asks for is a card; what it need not ask for is not shown.
- The log keeps the first and the last 1,000 characters of what a step gave back: what went wrong is often said last. (Until
  31 December 2026 the first 2,000, and in a week of real use 47 % of the commands gave back more.) Claude Code has the whole.
- One that does go round in a circle outside a goal with a time goes on until the person stops it or the plan is used up.
- What starts with a slash, or names a file with an @, is a command to the program. A person's line is sent so that it is
  neither: it would read the named file without asking, also in a folder that is shut.
- Its sandbox can be had on macOS, and on Linux with what it needs there. Elsewhere such a Bot does not begin.
- That it asks through its output, and takes tools over the same pipe, is what its own SDK uses and is not in its handbook. It
  was seen to work with version 2.1.303, with a stand-in for the model. If it changes, a line fails; it does not go on
  without asking.
