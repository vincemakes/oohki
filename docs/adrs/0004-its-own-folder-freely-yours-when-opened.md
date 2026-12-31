# 0004 — Its own folder freely, yours when opened

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

A Bot that can only talk is of little use. One that works needs files and commands, and what it does with them is decided
by a model that also reads text from strangers. Asking for everything makes people press yes without reading. Asking for
nothing hands the computer over.

## Decision

1. **Three rules a person can remember.** In its own folder a Bot does as it likes. Into one of the person's folders it
   looks once they have opened it, until they close it. Reading in a shut one is the question itself: the card names the
   folder, and after a yes the same call goes on. To change something there, or to use the internet, it asks each time,
   with the change or the command on the card.
2. **What would be refused anyway is not asked.** The home folder as a whole, `~/Library`, everything there that begins
   with a dot, and Oohki's own folder are never opened. Folders are told apart by where they really are on the disk, not
   by how the name is written.
3. **One place decides.** File tools and commands ask the same object what can be reached.
4. **A command runs in macOS's sandbox with everything shut**, and only what ordinary commands need opened. The first
   try was the other way round, everything open and files and network shut: a command could then still open an address
   in the browser, read the clipboard, use the keychain tool and end the person's programs.
5. **The internet does not include this computer.** A command that may go out still cannot reach what listens to this
   computer only.
6. **A command does not outlive its reason.** A guard inside the box holds a line to Oohki. When the time is up, when the
   person says stop, or when Oohki is gone, also after kill -9, the line breaks and the guard ends everyone in the box.
   The same happens when the command has ended. From outside this cannot be done: a process that left its group and its
   parent is not found again.
7. **No box, no commands.** On other systems the Bot has files only.
8. **What Oohki itself works in cannot be exchanged.** A command may write in a folder but not move the folder away and
   put a link in its place, for Oohki is in no box and would follow it. What a command leaves in its temporary folder is
   cleared from inside a box.
9. **The file tools are kiso's**, let loose on one folder at a time. A file that was not read, or that changed since, is
   not written over; the model is not shown the bookkeeping for it. Commands do not use kiso's shell tool, which ends a
   command from outside.

## Consequences

- `sandbox-exec` is marked deprecated by Apple. It works today, and one file would have to change.
- The guard ends everyone in the box by a signal to everyone, which the sandbox keeps inside. If it ever did not, that
  would end the person's programs. So Oohki first tries it with a signal nobody minds, and each run makes sure that it
  cannot reach Oohki. If either fails, there are no commands.
- A command that ends its own guard, and has sent a child into a session of its own, can go on after its time or a stop.
  It is still in its box, and can do what that one command was allowed to: with the internet or a folder to change, that
  is something. Nothing outside the box can find it. The step says that something may still be running.
- An opened folder is read as a whole, secrets in it included. The card says so.
- A command with the internet can send out whatever it can read. It is asked for each time and says so; nobody can tell
  from the command alone what a program it starts will send.
- A program the Bot has made is held only while the Bot runs it. Opened by the person, it runs like any other.
- Commands see neither the person's own settings for git and npm nor programs kept in their home folder. The one
  exception is the Node that Oohki runs on.
- A long job on the person's own files means many cards. If that turns out to be a nuisance, the answer is a yes for one
  job, not for ever.
- The system's `/bin/sh` puts the text after a `<<` through a file in `/tmp` or `/var/tmp`, else where the command stands,
  and does not look at `TMPDIR`. Shut out of all three it failed as soon as a command stood in a folder that is only
  read. So a file named as that shell names them may be made, read and taken away in `/tmp`, and nothing else there. In a
  box one could see or remove such a file of another box in the moment it exists; the person's own shells use `/var/tmp`.
- The tests of the box need a Mac. CI runs on Linux and skips them; the pre-push hook runs them.
