# 0003 — The page is a stranger until it shows the token

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-23

## Context

Oohki is used through a page served from the person's own computer. Every website open in the same browser can send requests
to that address, and so can every program on the computer. What a Bot writes is shown on the page, and part of it comes from
text the Bot has read elsewhere. The person's model key costs money when it leaks.

## Decision

1. **The server listens on 127.0.0.1 only**, and answers a request only with the right `Host`, no foreign `Origin`, JSON
   as its type, and the token. The token is made once, lies in a file only this user can read, and reaches the page
   behind the `#` of the address, which browsers do not send. The page takes it out of the address at once.
2. **The server shows itself first.** Before the page sends its token it asks for a proof that only a server with the
   same token can give. So a program that takes the address while Oohki is not running is not handed the token by an
   open page, and a link from another website cannot put a wrong token in the place of the good one.
3. **The page can load and call nothing but its own server** (content security policy). A Bot's text is shown as text
   with marks: no markup, no pictures, links only to elsewhere.
4. **One stream tells the page what changed**, always as the whole changed line and at most 25 times a second. The page
   never puts a line together from pieces, so a missed message cannot leave it wrong. After a break it is told
   everything anew.
5. **A key goes from the page into the system's keychain** and is read from there when a stretch is opened. It is in no
   file, log, answer or command line of ours; where a service repeats it in an error, it is taken out. It belongs to one
   address: another address is not sent it, nor is a redirect. Without a keychain we know, a key is kept until Oohki
   ends, and the page says so.
6. **No model source is preferred or chosen beforehand.** A key is tried by asking for the list of models, which costs
   nothing, before it is kept.

## Consequences

- A page opened without the full address can do nothing until it is given one.
- Loading the page anew while another program holds the address loads that program's page, and that page could read what
  this one kept. Such a program already runs on the person's computer; the page cannot guard against it.
- A redirect of the conversation itself is followed by the provider packages. The key does not go along.
- Sending the whole line repeats text while a long answer grows. On one computer that does not matter; for a phone far
  away it will have to be measured.
- Reaching Oohki from another device needs its own way in. Loosening these checks is not it.
