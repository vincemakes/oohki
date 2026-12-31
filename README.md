<p align="center"><img src="assets/icon.png" alt="" width="112" height="112"></p>

<h1 align="center">Oohki</h1>

<p align="center">
  A personal agent for your Mac, with an app for your iPhone.<br>
  You talk to Oohki. It puts Bots to work, and asks you before what matters.
</p>

<p align="center">
  <b>English</b> · <a href="README.zh.md">Chinese</a>
</p>

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/hero-dark.webp">
    <img src="docs/readme/hero-light.webp" width="100%" alt="Oohki on a Mac, with its Bots, a team and a goal under way. In front of it the iPhone app, where a Bot asks for a yes.">
  </picture>
</p>

> Status: v0.6.0, early. There is a [download](#start-it) for Macs with Apple silicon. It has not been used with a real model
> for long.

[What you can do](#what-you-can-do) · [Mac and iPhone](#mac-and-iphone) · [What it asks](#what-it-asks-and-what-stays-with-you) · [Start it](#start-it) · [Contributing](#contributing)

## What you can do

### Say what you want to reach

Small things Oohki does itself. For something larger it puts a goal to you: what there will be, how one can tell that it is
done, and which Bots work on it. After your yes they go on by themselves, for up to 24 tasks. Then it waits for you. You
can stop it at any moment.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/goal-dark.webp">
    <img src="docs/readme/goal-light.webp" width="100%" alt="Oohki waves and puts a goal to the person: what it is about, when it is reached, who works on it, and the buttons Yes and No.">
  </picture>
</p>

### Give a long matter its own team

Oohki has Bots of its own, each with a job, a conversation, a memory and a folder. What goes on for weeks gets a team: a chief
with whom you talk, its Bots, its goals, and a team chat where you see who is on what. Make one with the + beside Oohki, or
just say so. Oohki can look up what was said there, and hands something over to it when you ask.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/team-dark.webp">
    <img src="docs/readme/team-light.webp" width="100%" alt="The team chat: three pieces of work are done, the chief shows the plan of a kitchen, and two Bots are at work.">
  </picture>
</p>

### Have the last word

What needs your yes comes as a card that shows what would be done. It keeps you from nothing: write something else, and the card
is put down and your words are read first.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/ask-dark.webp">
    <img src="docs/readme/ask-light.webp" width="100%" alt="A Bot wants to write a file into a folder of the person. The card shows the whole text, with the buttons Yes and No.">
  </picture>
</p>

### And also

- **At a set time.** Every morning, on some days of the week, or once on a date.
- **Remember.** It keeps your own sentences. What holds for all your work, every Bot knows. You can change or drop each of them.
- **Open what was made.** Pages, games, documents and pictures are listed beside the conversation, one click away.
- **Send anything along.** Pictures, PDFs, Word, Excel, slides and other files.
- **Connect services** that speak the [Model Context Protocol](https://modelcontextprotocol.io): issues, notes, a calendar.
- **Correct a Bot.** Tell it so in its own conversation. Whoever gave it the work is told as well.

## Mac and iPhone

The Mac is where the Bots work and where everything is kept. The iPhone app is the way there when you are not at your desk.

<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/readme/iphone-dark.webp">
    <img src="docs/readme/iphone-light.webp" width="100%" alt="Three pages of the iPhone app: Chat with Oohki, its Bots and the teams, Now with what waits and what is under way, and Made with what the Bots have made.">
  </picture>
</p>

- **Chat.** Talk to Oohki, to the chief of a team or to one Bot.
- **Now.** Answer what waits for you, and see what is under way.
- **Made.** Open the pages and papers they made.

No Bot runs on the phone, so your Mac has to be awake. The phone reaches it through [Tailscale](https://tailscale.com), on
both devices. Nothing of Oohki is open to the internet.

Its own words are in English for now. You can talk to it in your language.

## How it works

1. You say something. It is written to the disk before anything else, so it is not lost.
2. Oohki does it, gives it to a Bot, or puts a goal to you.
3. The Bots work on your Mac, in folders of their own, and tell Oohki what came of it.
4. Oohki tells you. What was made is one click away.

Each Bot runs on what you choose for it:

| Runs on | What you need |
|---|---|
| [Claude Code](https://code.claude.com) or [Codex](https://developers.openai.com/codex) | The program on your Mac, signed in by you. It counts against your own plan. |
| A model with a key | A key from Anthropic, OpenAI, DeepSeek, OpenRouter or another service that speaks OpenAI's API. |
| A model on your own computer | Its address. |

Bots search the web only when they run on Claude Code or Codex. With a key they read the pages they are given or find links to.

## What it asks, and what stays with you

| Without asking | Only after your yes |
|---|---|
| Work in its own folder | Look into a folder of yours, and each change there |
| Read public websites, unless you turn that off | Upload to GitHub |
| Remember what you have just said | Read in a service you connected, the first time (Oohki and the chiefs may), and change anything there |
| Give a piece of work to another Bot | Begin a goal, or add a Bot |
| Set itself one day to come back to what it did | Do something again and again, or whenever something has changed |

If you give a goal a time, three days for example, they do not wait for you: what gets no answer within ten minutes they do
without.

- **On your Mac.** Conversations, memory and files are in `~/.oohki`. Keys are in your Mac's keychain.
- **What leaves it.** What a Bot works with goes to the model you chose for it, and to the sites and services it uses.
- **In a box.** Commands run in macOS's sandbox, whoever says yes. There is none for other systems yet.
- **Within limits.** You say how much memory, disk and CPU they may take, and how much money models with a key may cost. At
  first that is $5 a day and $50 a month.
- **Before an update.** A new version first puts a copy of what is kept aside, without the files the Bots made. The last three
  are in `~/.oohki/copies`.

## Start it

**[Download it](https://github.com/vincemakes/oohki/releases/latest)** for a Mac with Apple silicon and macOS 13 or later: open the file
`Oohki-….dmg`, drag Oohki into Applications, and open it from there. It is signed, and Apple has looked it through. Then open
Settings, Models, and choose what your Bots run on: one of the three things from the table above. Oohki does not look for newer
versions by itself; the next one is in the same place.

Should a new version not work for you, quit it, put the copy back that it made, and install the earlier one again. What was said since
then is gone. With the name of that copy in the place of `NAME`, in Terminal:

```sh
cd ~/.oohki/copies/NAME && rm -rf ../../sessions ../../*.sqlite* && cp -R . ../..
```

Or start it from the source, with [Node](https://nodejs.org) 22.18 or later:

```bash
git clone https://github.com/vincemakes/oohki.git
cd oohki
npm install
npm run desktop
```

- **A program to keep:** `npm run app` makes `dist/Oohki.app`, signed for your own Mac only.
- **Without a window:** `npm start` prints an address to open in a browser. Only one Oohki at a time works on a folder.
- **The iPhone app:** build it with Xcode 26 or later from [`ios`](ios/README.md). It is not in the App Store. Then open Settings,
  Phone, and scan the code.

## Where it stands

- **Oohki on your Mac:** works, and is early.
- **Oohki from your phone:** works, and is new.
- **Oohki while your computer is off:** not begun.

Oohki is built on [kiso](https://github.com/vincemakes/kiso), which has the agent loop, the tools and the record of every step.
Why things are as they are stands in the [decisions](docs/adrs).

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). In short: plan before building, tests go red before they go green, and commits are in
English. For a security problem, see [SECURITY.md](SECURITY.md).

```bash
npx install-electron   # once, for the tests of the window
npm run check          # types, layers, private names, language
npm test               # needs Chrome for the tests of the page
```

## License

[Apache License 2.0](LICENSE). The name "Oohki" and its logo are not licensed for use by forks or derived products; see
[NOTICE](NOTICE).
