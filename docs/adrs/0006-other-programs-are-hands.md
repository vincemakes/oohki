# 0006 — Other programs are hands

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

A long piece of work on code is done better by a program made for it, and many people have one and pay for it: Claude
Code and Codex first, others later. Each has its own tools, its own sign-in and its own way of asking. It works for minutes or
hours, longer than a conversation stands still and longer than Oohki may be running.

## Decision

1. **Work is handed to such a program as to a pair of hands.** The person's own original program runs, with its own tools
   and its own sign-in. Oohki does not sign in for them, does not pass their plan on, and does not take a program's tools
   away to use it as a model. That a Bot itself may run on one is another matter: see 0007.
2. **A Bot hands work over with one tool, and nothing begins without a yes to that very call.** The card shows the whole
   task, the folder and whose ground it is. The yes is read from the log when the work begins, not remembered.
3. **Whose ground it is decides how freely it works.** A git repository is copied as a worktree on a branch of its own:
   there it works freely, and the person's files, branches and unsaved changes are out of its reach. In the Bot's own
   folder it works freely too, unless something lies there that would make it run what nobody has seen. Any other folder
   is worked in directly, and every change is asked for, whatever the person's own settings for the program allow.
4. **It never pushes and never merges.** It is told so, and every address to push to that git knows leads nowhere.
5. **What it asks is a card in the same conversation.** Its own sandbox for commands is off unless one asks for it: it is
   switched on, and where there is none the work does not begin.
6. **A work is written down before it begins**, with the program's name for its session. Whatever Oohki dies of, the
   program ends with it, by the same kind of guard as for commands. Then the same session is gone on with and told to look
   at what is there first. That it has ended is told to the Bot once.
7. **The program is told little and tells little.** A short list of Oohki's environment is passed on, so no key goes along.
   Oohki's folder is shut to it. Whether it is signed in is asked, and who with is not read. The Bot gets its report as a
   report: nothing in it is a wish of the person, and an address in it is not one they gave.
8. **The interface is thin and of no one's protocol**: start, what it is doing, what it asks, stop, go on, an end. What a
   program speaks stays in its own file.
9. **What the makers of these programs forbid is a limit too.** [Anthropic's](https://code.claude.com/docs/en/legal-and-compliance)
   and [OpenAI's](https://developers.openai.com/codex/app-server) pages were read on 2026-12-23. The program runs as its
   maker published it, and the person signs in there. Oohki reads, keeps and sends no sign-in, also not to ask how much of
   a plan is left. It does not pay for anyone's use or pass it on, and does not change accounts when a limit is reached.
   Plans are meant for one person's ordinary use: each work begins with a yes, and few run at once.

## Consequences

- In a copy, the person's own settings for the program count, and so do the repository's: what they allow is not asked
  for, and hooks in them run at once. The card says when a repository brings such settings.
- The sandbox is the program's, not Oohki's. It holds commands; the program's own file tools are held by its rules. It can
  read what the person can read, Oohki's folder aside, and what it reads goes to its maker as always.
- Each run has a temporary folder of its own, for its programs and for a Bot on Claude Code (0007) alike, and it goes with the
  run. By itself Claude Code gives the commands of all its sessions one folder, `/tmp/claude-<uid>`, open to its sandbox, and
  keeps there what its sessions work on. A Bot that tidied up in it by name took the files of other sessions along. Codex
  opens the temporary folder of all the person's programs. The path has to be short: with a long one Claude Code was seen
  (2.1.358) to go back to the common folder without a word. A command with a yes to leave the sandbox still reaches
  everything the person does.
- Codex is given a sandbox of its own making for each ground, for one run and without touching the person's settings. It is
  also told not to trust the folder: otherwise it writes into those settings that it does, and runs what a repository
  brings for it. So with Codex a repository's own settings do not count; what its AGENTS.md says is pointed out to it.
- Codex asks for the internet as a whole and for one command, not site by site; the card says so. That way of asking is
  marked as under development. Without it a command would stay without the internet, not get it unasked.
- Three works at most run at once, for all Bots together. Each takes from the person's plan.
- A copy has what is committed. Changes that are not, files git ignores and submodules are missing in it.
- Copies are kept, in `~/.oohki/work`, and nothing clears them away yet. `git worktree remove` does.
- The Bot cannot look into a copy. It knows what it was told, and which files changed.
- A push to an address the program types itself is held by its sandbox, which asks before it reaches a site, and by what
  it was told. A rule for such addresses in the person's own git settings can win over Oohki's.
- Without git, a deleted file is not noticed as a change.
- Who signs in through a variable of the environment, or through a setting where every change is asked for, is signed out
  here.
- That Claude Code asks through its output is what its own SDK uses, and is not in its handbook. It was seen to work with
  version 2.1.303, and Codex's app-server with 0.169.0. If they change, the work fails; it does not go on without asking.
- All this is for an Oohki on the person's own computer. OpenAI lets local and open-source apps use the sign-in of Codex
  this way, advises them to move to its sign-in for apps, and has never allowed it to commercial or hosted ones. A paid
  Oohki, or one in the cloud, needs another way.
- Open until the first release: Anthropic asks whoever runs Claude Code in a product to accept its commercial terms, and
  not to restrict any of its ways to sign in. That a key in the environment is not passed on may count as that. Whether
  its rule on using plans on behalf of others touches Oohki is to be asked in writing.
- Terms change. That a plan covers `claude -p` is [said for now](https://support.claude.com/en/articles/15036540). They are
  read again before each release.
