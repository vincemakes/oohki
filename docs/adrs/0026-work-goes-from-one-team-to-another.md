# 0026 — Work goes from one team to another, and is the other's then

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-25
- Changes 0024, points 2 and 3. Changed 2026-12-31: who hands over sees how it stands

## Context

A chief who leads one team was told to give what it had found to another. It answered that only the person can do that:
they should copy the text, look up the files, and tell the other chief themselves. So the person did the errand, and the
first team still had the goal, so both would have gone on with the same work and paid for it twice.

Two things are meant by "give it to the other team", and they need different answers. Either one asks the other for
something and goes on by itself, or one is done with it and the other goes on. Here it was the second. Nobody has needed
the first yet.

## Decision

1. **A chief hands work over to another chief, and has nothing to do with it any more.** What the other makes of it is
   said to the person and not to the one who gave it. There is still no chief above the chiefs.
2. **There is no new tool.** `give_task` takes the name of another chief, or of its team, where it takes that of a Bot. A
   chief that is not the only one is told what the others are called, and nothing else about them. Their Bots are not
   told, and cannot hand anything over.
3. **The goal goes along as it is**: its conditions, its time, its folder, and all that the person agreed to for it. They
   agree to nothing a second time, for nothing new is asked for. In the same step the tasks for it end, and so do the Bots
   and programs that were at them. A goal is led by one chief at any time, also when the computer goes off in between.
   When its number of tasks is used up or its time is over, it gets the same again as after a click on "Go on".
4. **The person's word is the yes.** When their own line, the one the chief is answering, has the name of the other chief
   or team in it, nobody asks them again. The program looks for the name in what they wrote, and not in what the model
   says they meant. A name in an address, in a file, on a page or in what another Bot said does not count. In every other
   case there is one card, with all that would go over.
5. **It is a text and files.** What lies in the goal's folder stays where it is. Anything else is copied, into the folder
   of the goal or of the other chief, since no team can look into the folder of another. No link is followed on the way.
6. **A chief with open goals says which one it is for**, or that it is for none. Otherwise it could give the work away
   and keep the goal, and there would be two teams at it again.
7. **Who handed it over sees how it stands.** The person went back to where they had said it, and nothing there told them
   whether it was done. Now the row in that conversation says whether it is worked on, waits for the person, or has
   ended, and when it has ended one more line says so and leads to what was said about it. When a goal went along, that is
   the goal's end. The program writes this from what it knows. No model is asked, the one who handed over is not woken
   and gets no say in it, and in the list it makes nothing new: that is with the team that did it.

## Consequences

- One chief cannot ask another something and wait for the answer. If that is needed, it is another decision.
- The person's line can name the other chief and mean something else. Then a chief that wants to hand over does not ask.
  It is seen in the conversation at once, with a way to where it went, and the other can hand it back.
- What is handed over without a goal ends nothing. Tasks that were given for no goal go on to their own end.
- The chief who gets it knows what it was told, the goal and the files, and not the conversation that led there. What is
  missing it has to ask the person.
- The team chat of the first team still says that the goal was begun there, and nothing about where it went.
- A chief that is not the only one is told a few more words: the names of the others and what the tool can do with them.
  With one team nothing is added.
- Not yet seen with a real model: whether what is handed over is enough for the other to go on without asking again.
