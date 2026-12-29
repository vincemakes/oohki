# 0036 — GitHub is a folder beside the core

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

`upload` was taken out of the core with the repositories that a goal could name (0034). In four days of real work Bots had
used it 892 times. Without it nothing they make gets out of the computer by itself, for their commands have no sign-in (0016).

A goal carried the yes for its repositories. Now no goal holds any, and a card for each upload would be 892 cards.

## Decision

1. **All of it is in `src/github`**: the tool, its condition, what the Bot is told, and the yeses. It is joined where Oohki
   puts its tools together. `src/bot` knows nothing of it. The page has the words of the card and a line in a list.
2. **It is there only when `gh` is on the computer**, which is looked for when Oohki starts. It is not marked as one of the
   first tools, so a program such as Claude Code has only its name until it is wanted.
3. **A yes is for one upload, or from now on.** From now on is for this repository, for the chief and all Bots of the team
   whose card it was, those that come later too. What waits for the same in that team goes on. Another team is asked for itself.
4. **The person takes it back beside the conversation**, under what a Bot may do. An upload that is being prepared then does
   not go out, unless it had a yes of its own.
5. **The card says whether everybody can see the repository.** A yes from now on to a private one ends when an upload finds
   that it is public: that is not what was agreed to, and the next upload is a card.
6. **A repository that cannot be reached is no card.** The Bot is told why.
7. **A phone answers yes or no**, for one upload. It reads there if the repository is public. From now on is said, and taken
   back, at the computer only.
8. **How something is uploaded stays as it was** (0016, points 3 to 9): Git takes the files in inside the sandbox, settings
   for git in a Bot's folder are not read, keys, workflows and files over 100 MB are refused, nothing that somebody else
   changed is overwritten unseen, one upload goes after another, and no sign-in reaches a Bot.

## Consequences

- The yeses are in `uploads/open.json` in Oohki's folder, by team. What was put where is still in the same folder, so a copy
  that is exchanged for this one knows its earlier uploads.
- The repositories of goals from before are not taken over: each is a card once. In a goal with a time that card is
  answered with no after ten minutes, like any other, and the next upload asks again.
- A yes from now on lasts longer than one to a goal did. Whatever a Bot of that team puts into its folder, and does not look
  like a key, can go there while nobody watches.
- Who installs `gh` while Oohki runs has to start Oohki again.
- For the first moments after a start it may not be known yet whether `gh` is there. The tool is offered then, for an upload
  that was cut off is taken up at once, and says so when it is not.
