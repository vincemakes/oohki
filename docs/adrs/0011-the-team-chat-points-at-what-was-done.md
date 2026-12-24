# 0011 — The team chat points at what was done

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

Bots work on a goal together (0008), but what they say to each other could be read only in the conversation of each. A
person who wants to follow the work, or to put in a word, had to know whom to ask and where to look. They want one place
where they and all their Bots talk. The easy way to build that is one long conversation that every Bot reads and may
answer. Then each line is paid for once per Bot, Bots answer each other without end, and two of them do the same thing.

## Decision

1. **There is one team chat**, beside the conversation with each Bot, as soon as there are two Bots.
2. **Only who is named answers.** Code reads the names from the person's line: `@Name` is that Bot, several names are all
   of them at the same time, no name is the chief. Nobody else is asked anything. An `@Name` that a Bot writes calls
   nobody: between Bots there is `give_task`, with its bounds (0008).
3. **A Bot has one conversation, not one for the chat and one for the person alone.** What is said in the chat is a stored
   line of that Bot like any other (0001). What it learnt here it knows there.
4. **What was asked in the chat is answered in the chat; what was asked alone stays there.** So do the answers that
   follow from it, after a report for example. Tasks, reports and goals are seen in the chat wherever they began. What is
   done at a set time (0010) is answered where it was asked for: set in the chat, each run is answered in the chat; set
   alone, it stays there. To change it elsewhere does not move it. A run with nothing to tell says nothing in the chat.
5. **The chat is a list of pointers.** A post says: this line was said, this one answered, this task given or ended, this
   goal begun or ended. It is written in the same step as what it points at, once for each. It holds no text. What is
   taken back is gone from the chat because it is gone.
6. **A Bot that is named is told what is new since it last read the chat**, with who said it and to whom: at most 4,000
   characters under the person's line, the person's own words first, what a Bot said at most 600 each. What is left out
   is named by its lines, and `recall` finds it. A stretch that has just begun (0002) is told once more what had been
   read, marked as read, if there is room.
7. **Read is what is in the log.** A line keeps up to which post it was told. That counts only once the line has ended
   with that text in the log; otherwise the next line is told again.
8. **It is told as news and never as the person's word to this Bot.** Nothing of it can be kept as their sentence, and no
   address in it counts as given by them. What the person said to a Bot alone is not posted, and the Bot is told not to
   repeat it.
9. **What the person asks of a Bot that is in on an open goal is a part of that goal**, if they do not say otherwise. It
   is a task of the goal, on top of the number they agreed to. So the goal is not ended meanwhile, it goes when the goal
   is stopped, and the chief hears what came of it.
10. **A card that waits is shown in both places and is one card.** So is Stop.
11. **No two Bots have one name**, for a name is now an address. Two that had one before keep it until one is renamed.

Two boundaries follow. The chat is where one speaks; how the work stands is said by tasks and goals, not by what
somebody writes in the chat. And shown, read and done are three things: the page shows a post, a Bot has read it when it
was told, and a task is done when it has ended.

## Consequences

- Watching costs nothing. A request does not grow with the chat: with 10, 100 and 1,000 posts the part that is told has
  the same bound.
- Tested with `kill -9` while something is said, right after, when a Bot has begun and not been asked, and while its
  answer is written: nothing is lost, said twice, or taken for read.
- A Bot does not know of a decision in the chat before it is next named. Who must know now has to be named.
- A Bot can still carry what it was told alone into the chat. The sentence in its prompt is a request and not a lock.
- A word for a Bot that is at work waits in its queue, and the page says so. To put it into the work under way is a step
  of its own.
- What was done before there was a chat is not in it.
