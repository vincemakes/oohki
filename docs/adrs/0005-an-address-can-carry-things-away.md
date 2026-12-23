# 0005 — An address can carry things away

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

Reading a web page looks harmless, but the request itself tells the site its address, and an address can hold anything
the Bot knows. A page can also ask for that: "now open this address with what you know at the end". On the other side,
the Bot runs on the person's computer, from where routers and local services can be reached that trust whoever is there.

## Decision

1. **An address somebody else wrote opens at once**: one the person typed, also without `https://`, and a link that can be
   seen on a page that was opened this way. It has to be that address, letter for letter. Behind the name only what
   addresses are written with counts: in languages without spaces the sentence goes on right there. One in a file, in
   what a command printed, or as plain words on a page does not count.
2. **For one the Bot made up the person is asked.** The card shows all of it. A yes is for that site, until it is closed
   again, as with folders: without a search the Bot will often have to guess, and a card for each page would be
   pressed away unread. It is not for other sites: where such an address leads on to, and what links the site answers
   with, may be made of what was in the address, so they are asked for too.
3. **Only the web is read.** This computer and the network it is in are refused by number, whatever name leads there, at
   the moment of connecting and again after every redirect. The person cannot allow it.
4. **Behind a proxy that answers for all names itself**, the number says nothing. Then only https is used: a device in the
   house cannot show the certificate of a site.
5. **A page becomes text, by code.** Its scripts do not run. Menus, the foot of the page, what is hidden and addresses
   that tell little are left out; the result says so, and `find` looks through all of it. On pages tried, addresses were up to two thirds
   of the text.
6. **No cookies, nothing of the person's in the request.** A page has limits in size, in time and in what its addresses
   may take, for a site can answer with anything.

## Consequences

- Pages that show nothing without their scripts cannot be read, nor those behind a sign-in or a check for robots.
- A page can still learn a little: it can offer many links and see which one the Bot opens.
- An allowed site sees every address the Bot makes up for it. If it also shows what others were looking for, and turns
  that into links, an address made up earlier can come back as one that somebody else wrote. This is not closed.
- From a page on an allowed site, each new site is asked for. That is a card more than strictly needed.
- After a restart, links on pages read before are asked for until the page is read again.
- There is no search. It needs a service and a key of the person's.
