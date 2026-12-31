# 0047 — A new version puts a copy aside first

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-31

## Context

What Oohki keeps is written in the way of the version that runs. A newer one adds to the database the moment it opens it. There was
no way back: whoever installs a version that does not work for them has the data of that version, and an earlier one has never seen
it. Here a copy was made by hand before each exchange. Whoever downloads Oohki has no such hand.

## Decision

1. **Before anything is opened, the version is compared with the last one that was here**, which stands in `~/.oohki/version`. The
   same: nothing happens. Another, newer or older: first a copy is put aside, in `~/.oohki/copies`, named by the moment and by the
   version that the data is from.
2. **Copied is what Oohki keeps**: the databases, the conversations, memory, the Bots, settings. Left out is what no version changes
   and what can be large: the files that Bots work with and make, pictures and files that were sent, what is made anew by itself.
3. **A copy is whole or it is none.** A database is copied by the database, so a step that was half written when Oohki went down is
   not in it. The folder has its name only when all of it is there.
4. **Without a copy the data is not opened.** If there is no room, Oohki says so and ends. The next time it tries again.
5. **The last three are kept.** On a Mac's disk a copy shares its space with what it was made of. With 900 conversations and 760 MB
   it took 0.7 seconds and 20 MB.
6. **Going back is one line in the README**, which a test runs as it stands there. There is no button: an earlier version could not
   have one, and this one is what does not work.

## Consequences

- What was said after the copy was made is gone when one goes back to it. The files that were made since are still there.
- A fact that the person has taken back is still in the copies until three newer versions have come.
- It is no backup: it is on the same disk, and it is made only when the version changes.
- Keys are in the keychain and not in the copy. They stay as they are.
