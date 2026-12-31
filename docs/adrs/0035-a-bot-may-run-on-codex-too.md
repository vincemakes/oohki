# 0035 — A Bot may run on Codex too

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

A Bot could run on Claude Code or on a model with a key, and Codex could only be handed work. Those who have a plan with
Codex and none with Claude Code had no Bot on it. What a Bot is, its memory, its tasks and what it may do, does not hang on
what it runs on (0007, 0034); so this has to be one more adapter, and nothing for the core to know.

## Decision

1. **Codex stands in the place of the model as Claude Code does.** It runs unmodified, with its own tools, instructions and
   sign-in, through its app-server, as with work that is handed over (0006). Points 1 to 3 and 6 to 9 of 0007 hold for it.
2. **What is the same for both is there once** (`src/harness/talk.ts`): the steps in the log, what waits for an answer, words
   said meanwhile, how a line begins, is taken up again and is stopped. An adapter has only what goes over its own pipe. The
   app holds a list of programs. There is no system of plugins.
3. **Oohki's tools are offered over the same pipe**, in a namespace of their own. Those that would be missed are there from the
   start; of the others Codex has the names and fetches the rest itself.
4. **Its sandbox is made of what is open.** Every top folder of the computer but those with people's files, the Bot's own
   folder, what it shares for a goal, and what they have opened. A folder that they open meanwhile is open at once. Nothing
   runs outside: a command that asks to is refused, and the Bot is told that nobody was asked.
5. **What more a command needs it asks for with the command**: the internet, or changing something in a folder that is open for
   reading. That is one card with the command on it. With the web open for all Bots, the internet is no card.
6. **A change outside its own folder is for one file.** Codex asks once for a change of many, and each is for the person to
   see. So it is told to make them one by one.
7. **What the person has set up in Codex is for their own work with it**: their servers, skills, hooks, notifications and the
   rules in their projects are off for a Bot, for this run only and without a word written into their settings. The model that
   they have chosen there is what a Bot runs on when nothing else is chosen.
8. **Going from one program to another begins a new conversation** that is told what was said and what is kept. The private
   context of a program is not carried over, and nobody is told that it was. A line that can go on ends where it began. One that
   broke off goes on with the other program, which is told what was done, by the same short list as a new stretch (0002).

## Consequences

- What 0006 says of OpenAI's terms holds here too: an Oohki on the person's own computer, open and not sold.
- The name of a conversation is Codex's to give. It is written down beside the Bot's folder, where the Bot does not get, with
  what the conversation was made with. If it is gone, or Oohki has other tools by now, a new one is told what was said.
- Codex keeps its own record of these conversations where it keeps all of them, and may list them there. Letting a Bot go does
  not remove it.
- **Known limits.** What the person has written into `AGENTS.md` in Codex's own folder is read by a Bot too, and so is an
  instruction file that they have named in its settings. Codex has no switch for either.
- Codex asks for the internet as a whole and for one command, not site by site. Such a command reaches services on this
  computer too; Oohki's own answers nobody without its key. The sites of a goal open no command here.
- What it opens by an address could carry something out. With the web shut it searches only what was put by for all.
- A command that Codex does not wait for has no end that it tells. Its step says that it goes on. It ends with the answer.
- A command that the sandbox stops at once Codex does not tell of, though the Bot knows. So it is not among the steps.
- What was said to it and taken back before it was read cannot be fetched back. It is told that it does not count.
- It brings long instructions of its own, some 35,000 characters with its tools. They stay the same, so they are mostly kept.
- Seen with version 0.169.0 and a stand-in for the model, older and newer models alike. On 2026-12-29 also with a real one
  (`gpt-6.1-terra`): its tools, a goal with two Bots, Stop, and taking over in the middle from another program and back.
