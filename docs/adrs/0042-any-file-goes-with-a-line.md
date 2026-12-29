# 0042 — Any file goes with a line, and what it says lies beside it as text

- Status: **Proposed** (only the owner marks an ADR accepted)
- Date: 2026-12-29

## Context

Since 0027 a picture can be sent. A contract, a bill or a table could not: the person had to say where it lies and open the whole
folder. Even then most Bots could not read it. To a model a PDF or an office file is no text, and an ordinary Mac has no program
that a Bot could get the words out with: no `pdftotext`, and `python3` only for who builds programs. Claude Code reads a PDF by
itself; a Bot on a key cannot, and a table is read by none of them. Every Bot that tried would pay for finding a way anew.

Measured on a Mac with made-up documents: its own PDF reader gives the words of 600 pages in 0.7 seconds, also inside the sandbox
that commands run in. A letter, a table and slides are zipped XML, and take a few milliseconds.

## Decision

1. **Any file goes with a line**, in the same ways as a picture and from the phone too. Eight pictures and files together, and
   28 MB. What cannot be drawn as a picture is sent as the file it is.
2. **It is a file of the team, like a picture**, and keeps the name that the person knows it by. The name is cleaned: nothing in it
   leads elsewhere, and nothing in it is unseen.
3. **What it says is read once, when it is sent, and lies beside it as text**: of `.pdf`, `.docx`, `.xlsx` and `.pptx`. It is the same
   for every Bot, whatever it runs on. There is no tool for it and no word in the prompt of who sends none.
4. **The Bot is told where the file and its text are, and not what is in them.** It reads what it needs, a part at a time, so a long
   document costs what is read of it. When no text could be taken from one, it is told that as well.
5. **Pages, sheets and slides are marked in the text**, and rows have their numbers, so that a Bot can say where something stands.
   A day in a table is written as a day; in the file it is only a number.
6. **A PDF is read in the sandbox of the commands**, without the internet and without the person's folders: whoever made it may have
   made it to break its reader. The other three are read by Oohki itself, held to 40 MB when unpacked.
7. **A click on its name opens it** in the program that the Mac has for it. A page or anything that could run is shown in Finder and
   not opened: only a page that a Bot made is played.

## Consequences

- A scanned page has no words in it. A Bot on Claude Code can still look at the pages. The others can only say that they cannot. The
  Mac could read the writing in a picture too, but not in the sandbox.
- Of a letter the notes and the lines at the top and the bottom of the page are left out, of a table the formulas: it has the values
  that were there when it was saved last. Charts and pictures inside a document are not seen.
- `.doc`, `.xls`, `.pages`, `.numbers` and sound go along as they are. The Mac's `textutil` reads the first, and a Bot may use it.
- On other systems than macOS there is no text of a PDF, as there are no commands either.
- The phone shows the names of what was sent, and does not open it.
- What was sent stays when the line is taken back, as with pictures. Nothing cleans that folder up yet.
