# Oohki

An open-source, local-first personal agent built on [kiso](https://github.com/vincemakes/kiso).

Oohki runs on your own computer. While the computer is on, it keeps working on what you handed it: it remembers its
commitments, wakes for a reason, and says plainly what it did and what it did not. When the computer is off, it
sleeps; when it starts again, it catches up and continues.

> Status: v0.3.0, early. A chief and as many Bots beside it as you want, each with its own conversation, memory and folder; a
> window to talk to them; and hands: files, commands, web pages, and your own Claude Code or Codex for longer work.
> They can work on a goal of yours together, and do things at a set time. They search the web only when they run on
> Claude Code or Codex. It has not been used with a real model for long.

## Try it

Node 22.18 or later, and something to run on: a key for a model, a model on your own computer, or your own
Claude Code or Codex.

```bash
npm install
npm run desktop
```

On a Mac, `npm run app` makes `dist/Oohki.app`, a program to keep. It is signed for your computer only. Closing the window
ends nothing: Oohki goes on, and a click in the Dock brings it back. When something waits for your yes or has ended and
you are not looking at it, your Mac tells you, and the number in the Dock is how many things wait. The Mac asks once
whether it may. What it shows, a locked screen shows too, unless you have set your Mac otherwise. In Settings
you can have Oohki open when you log in: it then waits in the Dock, without a window, until you want it.

Without a window, `npm start` prints an address to open in a browser, all of it. Use one or the other: only one Oohki at a
time works on a folder. Everything it keeps is in `~/.oohki`; keys are in your Mac's keychain.

In Settings you say how much memory, disk and CPU your Bots may take together. Over the memory the largest command is ended
first, over the disk every command that still writes, and over the CPU all of them get slower. The Bot is told when a command
of its was ended. Oohki deletes nothing for it.

In the desktop program a Bot can open a page or a game that it has made, play it and look at it. You see nothing of that; the
page has no internet and no files but its own. A site with a server it can try as well: the server runs held like any
command of a Bot, and only that page reaches it.

What your Bots have made is listed beside the conversation and with the goal, and a file that they name can be clicked. A
page or a game opens in a window of its own, also without internet; a document, a picture or a video opens in the
program your Mac has for it, and everything else is shown in Finder. A site with a server is listed once a Bot has tried it: a click starts its server for
you, and closing the window ends it. With `npm start` there is no such window, and a page is shown in Finder too.

What a Bot remembers are your own sentences, each in a file of its own. Beside the conversation you can put one in other
words or drop it; from your next line on, the Bot goes by that.

You need not wait until a Bot is done to say something. It reads it after the step it is at and goes on with that in mind;
under your line you see when it will be read, and you can take it back until then. Stop, or Escape, ends what it is at.
A card that asks for your yes keeps you from nothing: write what you like, and the card is put down and your words are read.

You can send pictures and other files along: paste them, drop them on the window or pick them with the plus. All Bots of that
team can look at them later, except that a Bot on a model with a key sees only those pictures that were sent to it. What a PDF,
a Word letter, an Excel table or slides say is read on your Mac, without a model, and any Bot can read it as text. Bots show you
pictures and videos the same way: under their words, large with a click, and as they were when they were shown.

The Bot works freely in a folder of its own, and reads any public website; in the settings you can have it ask for each
site instead. It looks into a folder of yours once you have opened it, and asks each time before it changes something
there. Its commands run in macOS's sandbox and never outside of it, whoever says yes; on other systems it has none yet.
On a Mac with Xcode, a Bot on your own Claude Code or Codex can also build iPhone apps and test them in a simulator, without signing.

If you have [Claude Code](https://code.claude.com) or [Codex](https://developers.openai.com/codex) and are signed in to it,
a Bot can hand it a longer piece of work, after your yes: open a folder to the Bot and say what is to be done, and by
whom. A git repository is copied and gets a branch of its own, so your files stay as they are; nothing is pushed or
merged. It works on your own plan. You can go on talking meanwhile, and you are told what came of it.

Models come from the providers you connect in the settings, under Models: a maker such as Anthropic, OpenAI or DeepSeek, a
service with many makers for one key (OpenRouter, Command Code, OpenCode), a model on your own computer, or any address that
speaks OpenAI's API. The same page says who runs on what: there is a default, and each Bot can have a model of its own.

A Bot, the chief too, can also run on your own Claude Code or Codex instead of a model with a key. It is the program as you
installed it, signed in by you; Oohki does not see your sign-in. The Bot keeps its role, its memory and its cards, also when
you put it on another. It counts against your plan, and when that has reached its limit the Bot stops and says so.

In the settings you can connect services that speak the [Model Context Protocol](https://modelcontextprotocol.io), by
their address or as a program on your computer: issues, notes, a calendar. The chief can use them then. What only reads there,
by the service's own word, it uses without asking; any other Bot asks once before it reads there. Anything else gets a card
each time.

When a Bot has learnt how you want something done, it can suggest a skill: a file that says how, which all your Bots read
when it is wanted. It is written after your yes. You see your skills in the settings, and can put your own there.

For something larger, tell the chief what you want to reach. It puts a goal to you: how one can tell that it is reached,
and which Bots work on it, or none beside itself. After your yes they give each other tasks, tell each other what came of
them, and go on by themselves, for up to 24 tasks; then it waits for you. You see who is on what. "Stop" on its line has
it rest at once, and "Let it go on" takes it up again; "End" ends it. What needs your yes otherwise still does. Several Bots
use more of your model or your plan than one.

There can be several goals at once. One that waits says so until you turn to something else; then it only stands there. When
you want something else than before, say so: the new goal takes the place of the old one, and goes on from what was made for
that. What you say yes to names the goal that ends and those that stay open.

What only you can decide, and nobody has to wait for, stands with the goal as a question: what the chief suggests, and what
they do until you answer. Pick one of its choices, reply in your own words, or say it in passing in the conversation; there
you see what was taken as your answer, and can take that back. When only questions are left, it says that it needs you.

Give it a time, three days for example, and they may take 24 tasks for each hour and do not wait for you. What needs your yes and gets no
answer within ten minutes they do without. When your plan has reached its limit they go on once there is more of it. Oohki
keeps your computer awake meanwhile; leave it open and on power. When the time is over the chief tells you what there is.

If the program `gh` is on your computer, they can put what they make on GitHub, signed in as you; they never see the
sign-in. Each repository is a card that says whether everybody can see it. Say yes once, or yes from now on: then the whole
team uploads there without asking, until you close it beside the conversation. There is no way for them to overwrite
history, delete a repository or upload a workflow.

With several Bots there is a team chat. What you say there goes to the Bots you name with @, or to the chief, and only they
answer. What they did between two things said there is one line, which opens to each piece of it, and beneath it stands
what the chief said last of how far they are. What waits for your yes is there too. A Bot reads what was said meanwhile
when you next name it, so following along costs nothing. What you say to a Bot alone stays between you two.
Say something to a Bot at work, and it answers as soon as the step it is at is done, takes it in, and goes on.

For another part of your life make another team: it has a chief of its own, with its own Bots, team chat and goals.
Teams see nothing of each other. A chief can hand work over to the chief of another team, with its goal and its files;
you are asked first, unless you have named that other yourself. What you have connected, your skills and your limits are
there for all of them. Behind the three dots beside a Bot or a team you change or delete it. A team goes with its Bots,
and the files are kept in Oohki's folder.

Tell a Bot what it should do every morning, on some days of the week, or once on a date. It shows you what it will do and
when, and after your yes it does that by itself, while your computer is awake and Oohki is open. What it sleeps through it
makes up for once. If you want to hear from it only when there is something new, say so. Beside the conversation you see
when each is next and what came of it, and can run it now, pause it or remove it.

There is an app for the iPhone too, in [`ios`](ios/README.md). It is not in the App Store: you build it with Xcode. No Bot
runs on the phone; it talks to the Oohki on your computer, which has to be awake. There you talk to your Bots, answer what
waits for you, see what is under way, and open what was made. In the settings, under Phone, you let a phone in with a code.
It gets there through [Tailscale](https://tailscale.com), on both; nothing of Oohki is open to the internet.

Models with a key cost money. In the settings you say how much may be spent in a day and in a month, for all Bots together;
at first that is $5 and $50. Oohki looks at it before every request, and at the limit your line waits until you allow more.
It counts with the prices the services list, so your bill can differ a little, and what is under way when the limit is
reached is still finished. What runs on a plan (Claude Code, Codex, OpenCode Go) is not counted.

## Route

1. **Oohki Local** (first): runs on your machine and proves the agent itself is useful.
2. **Oohki Remote** (begun, with the app for the iPhone): your phone or another browser controls the Oohki running at home.
3. **Oohki Cloud** (last): a second runner for the same agent, for when your computer is off.

## Built on kiso

Oohki uses kiso's published packages (`@vincemakes/kiso-*`) through their public APIs only. The agent loop, tools,
approvals and the durable event log live in kiso. Oohki owns what makes a Bot: one conversation that goes on, what it
remembers, and the work it has been given.

## Develop

Node 22.18 or later.

```bash
npm install
npx install-electron   # once, for the tests of the window
npm run check          # types, layers, private names, language
npm test               # needs Chrome for the tests of the page
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: plan before building, tests go red before they go green, and commits
are in English.

## License

[Apache License 2.0](LICENSE). The name "Oohki" and its logo are not licensed for use by forks or derived products; see
[NOTICE](NOTICE).
