# 0015 — They play what they make

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-24

## Context

Bots that make a game or a page can write it and build it, and then say that it works without ever having seen it. A person
notices in ten seconds that nothing moves. When nobody is there for days, nobody notices. What they lack is what the person
has: to open it, to play, and to look.

## Decision

1. **One tool, `try_page`.** It opens an .html file, does one thing after another on it (keys, a click, a drag, typing,
   waiting, a script) and gives back pictures, the errors, and what can be read on it. It is no browser for the web.
2. **In a hidden window of the desktop program.** Electron is there already, so nothing has to be installed, and nobody's
   screen is taken. Without the window, as with `npm start`, there is no such tool.
3. **The game stands still while the Bot thinks.** A model needs seconds for a step, and a game would be lost by then. So the
   page has a clock of its own for timers, frames and dates, and it goes only while something is done, at the usual speed.
4. **What a Bot has written is not trusted.** The page has a session of its own, gets only the files beside it or below, and
   no internet, no dialog, no sound, no download, no other window, and nothing of Oohki's.
5. **It asks nobody.** It changes nothing but the pictures in the Bot's own folder, of which the last 24 are kept.
6. **Two minutes in one call, and four pages at once.** Others wait their turn. What does not fit is not refused: the page
   stops there, and the Bot is told how far it came and goes on. The same holds for more than 12 pictures. There was a limit
   of 30 seconds that refused the whole call, mostly for a few seconds more. A Stop
   ends it at once.
7. **Slow is not stuck.** A page that says nothing for a minute is closed, and the Bot is told. It was 15 seconds of the clock
   on the wall, and that was wrong again and again: when many Bots worked at once, when a page drew something big, and when
   the computer slept. So its time passes in parts of four seconds, and only the time in which Oohki itself goes on is counted.
   A page that nobody used for ten minutes is closed too.
8. **A key is called as the Bot or the page calls it**, p or KeyP, and the page is told which others are held. A key there
   is not is said before anything is done.

## Consequences

- Only a model that can look at pictures sees them. A Bot on Claude Code does. One on a plain model has the errors, the
  text and the scripts.
- What needs something from the internet does not run in it. The Bot is told what was missing. A site with a server of its
  own: 0020.
- Sound, video and CSS animations go on by the real clock.
- The window is hidden and not offscreen: Electron 45 breaks down in an offscreen one when a finger leaves in the middle of a
  move, and Oohki would go down with it.
- Whether a game is fun it cannot say. It says whether it can be played.
- A page with a loop that never ends is found out after a minute, and not after 15 seconds.
- The memory of these pages is not in the limit for what the Bots run (0014).
