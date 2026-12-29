# 0014 — They take so much of the computer and no more

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24, the processor and simulators 2026-12-25
- Changed: Bots are told of a limit when they meet it (0034). Simulators are looked after from outside of the limits, and
  one is a Bot's only if it was named just before it came up (0037)

## Context

Several Bots can work for days while nobody is there. Each program they run on takes memory, and what they start takes
far more: a build, a browser, a server that was started to try something and forgotten. Each project they make brings
its own packages. The person wants to go on using their computer, and finds out too late when it is slow or its disk is
full.

## Decision

1. **Three limits, in the settings: memory, disk and processor, for all Bots together.** A quarter of the memory there
   is, but between 4 and 16 GB, 20 GB of disk, and a third of the cores, but at least two. Each can be changed or taken
   away, and holds from the next second on. No limit for each Bot: the person has one computer.
2. **Memory is what runs for them holds**: everything that Oohki began, and whatever that began, also when it has left
   its parent. It is looked at every five seconds while a Bot is at work.
3. **Over it the largest command is ended**, and then the next, until it fits. A program that a Bot runs on, or has
   handed work to, comes last, because that breaks off a line. The line then says why and is kept.
4. **From four fifths on no further Bot begins** while another is at work. It waits its turn. One that only waits for a
   card is not at work: that can last for days. When it is answered it goes on, also beside another.
5. **What a program leaves behind is ended after it.** Of Oohki's own commands that was so already.
6. **Disk is what is in Oohki's folder.** Over the limit, or with less than 5 GB left on the disk, every command is
   ended for as long as that folder still grows. Which of them writes cannot be seen from outside. Who deletes is left
   alone, for that is the way out.
7. **Over the processor nothing is ended: all commands get slower together.** Each stands still for a part of every
   second, as large as it takes to come down to the limit. What a Bot runs on, and a simulator, count but are left
   alone. A quarter of the limit is always left for commands, or a Bot would wait for ever.
8. **An iPhone simulator of theirs counts too, and there is one at a time.** The system runs it, so nothing says whose it
   is but this: a command of a Bot had named the device before it was there. One that was there before is the person's
   and is never touched. A second one of theirs is shut down, and so is one that no command has used for five minutes.
   Its memory is what the system counts for it: what `ps` says is ten times that.
9. **The Bots are told**: the limits in their instructions, and when the disk gets tight whoever leads a goal is told to
   delete first what can be made again. Oohki deletes nothing by itself.

## Consequences

- Between two looks more can be taken than is allowed. A command can fill a few gigabytes in five seconds; that is what
  the 5 GB are for.
- To count a folder with many files takes seconds. It is done once a minute at most, for a twentieth of the time at
  most, and at once when a gigabyte has gone since the last time.
- Memory that two processes share is counted twice, so the limit comes too early rather than too late.
- A command that is ended looks to the Bot like any that was killed. It knows the rule and not that it was this one.
- What commands write outside of Oohki's folder, into the system's temporary folder, counts for the 5 GB only.
- A command with a time limit of its own may run into it when it is slowed down. The Bots know that they are.
- Held back is what is seen for a second or longer. Many short commands, one after the other, are slowed down through
  the one that begins them.
- If Oohki itself is killed at that moment, a command can stay where it stood. When it ends in order all go on.
- A simulator that a Bot started before Oohki was opened again counts as the person's.
