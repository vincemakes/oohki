# 0016 — They upload what they make

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24
- Changed: a goal names no repositories any more (0034). The tool is back beside the core, and a yes can hold from now on
  (0036): points 1 and 2 are replaced by that, the others hold

## Context

What Bots make for a goal often belongs on GitHub. A Bot's commands run in a box that hides the person's sign-in, so
`git push` cannot work there, and every way around it needs a card. In a goal with a time a card that nobody answers is
answered with no after ten minutes (ADR 0012). For three days nothing would get out of the computer.

The sign-in could be let into the box. Then whatever a Bot has read, a page or a package, could use it for everything
that the person can do on GitHub. And git outside the box, run in a Bot's folder, runs what that folder tells it to:
hooks, `core.fsmonitor`, `core.sshCommand`, filters.

## Decision

1. **A goal can name repositories**, `owner/name`, ten at most. Its card shows each one and whether it is private or
   public. The yes is for uploads to these, by whoever is in on the goal, and ends with it. Any other upload is a card.
2. **Whether it can work is found out before the card**: signed in, the repository there under that name, not archived,
   writable. Then the person is still at the computer. After the yes this is not asked for the goal again.
3. **One tool, `upload`**: a folder of the Bot's own or of the goal, the repository, a folder in it, a message. It
   becomes one commit on the default branch. Oohki makes it, with the person's own `git` and `gh`. The Bot is told what
   came of it and never sees the sign-in.
4. **A Bot's folder is only read, and in a box.** For each upload Oohki makes a git folder of its own and throws it away
   afterwards. Git takes the files in inside a box like the one for commands: it can read that folder and nothing else of
   the person's, has no internet, and cannot write where the git outside reads its settings. What is in the folder's own
   `.git` is not used. The git outside sees only what was taken in, and no hooks.
5. **There is nothing to say it with**: no force, no branch, no deleting or making of a repository, no change to who can
   see it. The tool has no words for them, and Oohki no code.
6. **A folder is there as it is here.** What is gone here is taken away there only if it was uploaded from this folder.
   What somebody else changed there stays. What both changed is said once and not uploaded; the next upload goes over
   it, and theirs stays in the history.
7. **Some things are refused, the whole upload with every reason at once**: files in `.github/workflows`, for they run
   on the account's minutes; files that are there to hold keys, such as `.env`, and what looks like a key in others;
   links that lead out of the folder; a git repository within it; files over 100 MB. What `.gitignore` names,
   `node_modules`, and the pictures of pages that were tried (ADR 0015) stay here without a word.
8. **When it does not get through, the Bot hears why in a sentence**, and its files are where they were. An upload whose
   answer was lost on the way is recognized the next time by its commit.
9. **The commits are the account's**, with the address that GitHub gives for it instead of an email.

## Consequences

- Public is public: what a Bot puts into its folder and what does not look like a key can be read by everybody. The card
  says so, and the person names the repositories.
- Keys are recognized by the shape of the common ones. Some that are often meant to be seen, such as Google's for a page,
  are let through.
- A workflow that a repository has already runs after an upload as after any push.
- Private or public is what GitHub said for the card. When that changes while a goal goes on, nobody is asked again.
- It needs `gh`, signed in. Oohki does not sign anybody in.
- A protected default branch takes no upload, and the Bot is told what GitHub says. There is no other branch to choose.
- Without a box, on other systems than macOS, git takes the files in without one. It follows no links and runs nothing
  from the folder, but something that is swapped for a link at that very moment is not held.
- To choose branches, open pull requests or make repositories was left out: none of it is needed for what is made to get
  there.
