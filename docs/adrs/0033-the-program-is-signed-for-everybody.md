# 0033 — The program is signed for everybody

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-28

## Context

`npm run app` made a program that was good on the computer it was made on. A Mac does not open such a program when it was
downloaded: the person has to go into the system's settings and allow it there.

A program is also somebody to the Mac. What the person allows it, and what it keeps in the keychain, hang on its name and its
signature. Electron can be started as a plain Node, with any code. Whoever did that with Oohki was Oohki to the Mac.

## Decision

1. **`npm run release` makes the file that people download**: a disk image, signed with the "Developer ID" of whoever publishes
   it, looked through by Apple, with Apple's word attached. It stops with a reason when one of these is missing. It publishes
   nothing.
2. **Only a commit with the version's tag is called by the version alone.** Any other has the commit in its name.
3. **The program for one's own computer is held by the same rules** (Apple's hardened runtime). What does not work under
   them shows there, and not first in a release. It has one permission more, since without a signature it cannot tell its own
   libraries from others.
4. **It may make code while it runs**, as every program with JavaScript, and nothing else that the rules forbid.
5. **It is no Node, takes no `NODE_OPTIONS` and lets no debugger in.** Oohki starts no program in that way.
6. **It is `app.oohki.mac` from now on**, as the one for the phone is `app.oohki.ios`. After a release this cannot change
   without the Mac forgetting what it was allowed.

## Consequences

- The certificate and the sign-in for Apple's service are in the publisher's keychain and nowhere else, so a release is made on
  their Mac and not by GitHub.
- It is for Macs with Apple's own processors. Electron brings one kind at a time.
- `NODE_EXTRA_CA_CERTS` no longer reaches Oohki itself; the programs it starts still get it.
- What is in the program's folder is looked at when it is opened first, not each time a file is read. macOS asks before another
  program changes it. Electron has a check of its own for this, which wants all in one archive; that can come when Oohki keeps
  sign-ins.
- Oohki does not look for a newer version by itself.
