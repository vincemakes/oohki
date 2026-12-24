# 0019 — How something is done is kept in a file, after a yes

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

What a Bot has learnt to do well has to be said again the next time, and to every other Bot. Memory was looked at first
and does something else. It keeps the person's own whole sentences, up to 500 characters each, puts them into every
request, and belongs to one Bot. How a report is put together, in which order, and what went wrong before is not a
sentence that the person said, and it is needed once a week and not in every request.

Other programs keep this in a folder with a `SKILL.md`, and there is a reader for it among kiso's packages.

## Decision

1. **A skill is `~/.oohki/skills/<name>/SKILL.md`**: a name, a line that says when it is wanted, and how it is done. It
   is for all Bots.
2. **A request has one line for each**, in the description of `read_skill`; the Bot reads the rest when it is wanted.
   All lines together stay under 1,700 characters. After that there are only names, and then a part of the names.
   Without a skill there is no `read_skill`.
3. **A Bot suggests one with `keep_skill`, and it is written after a yes each time.** The card shows all of it, 8,000
   characters at most, because it is read as the person's word from then on. If it takes the place of another, the card
   says so. Bots have no other way to that folder.
4. **The person sees them in the settings**, reads what one says, removes it, and opens the folder to put one there. One
   that cannot be used is named with the reason.
5. **Nothing is deleted.** What is removed or replaced lies in `~/.oohki/skills-removed`. Where a skill is a link, the
   link is moved and what it leads to stays as it is.

## Consequences

- Measured with `gpt-tokenizer`: `keep_skill` is about 140 tokens in every request, also when nobody has a skill. One
  skill adds about 90, ten about 330, a hundred about 600.
- A yes to a card that was not read lets a text in that every Bot follows. The card is the only guard.
- With very many skills a Bot no longer sees what each is for. That is left until somebody has so many.
- Only `SKILL.md` is read. Other files and programs beside it, which some skills from elsewhere bring, are not.
- What the person changes in the folder by hand is seen when Oohki begins or when they open the skills in the settings.
- Whether Bots suggest one at the right moment, and not too often, only real use can show.
