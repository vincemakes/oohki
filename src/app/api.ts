// What travels between the page and the server. Types, and one list both sides go by.
import type { Check, Fate, Goal, Meanwhile, Problem, Shown, Step, Turn } from "../bot/index.ts";
import type { Look, Running, Work } from "../harness/works.ts";

export interface PageStep extends Step {
	/** What this step did to memory; `undone` once the person took it back, `undoable` while nothing has changed it since. */
	readonly memory?: { readonly added?: string; /** Each in a line of its own. */ readonly removed?: string; /** All Bots know it. */ readonly all?: true; readonly undone: boolean; readonly undoable: boolean };
	/** The kept facts a waiting card is about, each in a line of its own. */
	readonly concerns?: string;
	/** Of a sentence to keep: it stands in a long text of theirs. */
	readonly inLong?: true;
	/** The file, folder or web address it is about, as the person would write it. Of work to hand over, what it is called. */
	readonly place?: string;
	/** The site that address is on. */
	readonly site?: string;
	/** The folder that a yes to this opens. */
	readonly folder?: string;
	/** A waiting card would write over a file that is there. */
	readonly replaces?: boolean;
	/** The folders a command would change something in. */
	readonly changes?: readonly string[];
	/** The new Bot is the chief of a new team, which is called this. */
	readonly leads?: string;
	/** Whether everybody can see what a yes to a waiting card would put there. */
	readonly isPublic?: boolean;
	/** A yes to a waiting card is for reading in this service from now on. */
	readonly first?: true;
	/** The goal that a waiting card is about: what a yes begins. */
	readonly plan?: PagePlan;
	/** What a waiting card would have it do at a set time; `was`: until now. */
	readonly sets?: PageWhen & { readonly title: string; readonly task: string; readonly was?: PageWhen };
	/** What a waiting card would have Oohki look out for by itself, and what the command prints now, when that is known. In a field of its own, so that whoever does not know it shows the call as it was given. */
	readonly watches?: PageWhen & { readonly title: string; readonly task: string; readonly command: string; readonly prints?: string; readonly was?: PageWhen };
	/** What the Bot has set itself here, and nobody was asked: when it comes back to it, and whether it still does. */
	readonly back?: { readonly id: number; readonly title: string; readonly at: number; readonly state: "on" | "paused" | "over" | "removed" };
	/** The goal that was ended here, and how it stood. */
	readonly ended?: PageEnd;
	/** Work for another team. `line`: where that chief has it now; not there while the card waits. `files`: as the person would write them. */
	readonly hands?: PageParcel & { readonly to: PageHand; readonly line?: number; readonly files: readonly string[]; /** How it is with it there. */ readonly fate?: Fate };
}
/** How something is opened: a page in a window of its own, a document by the program the computer has for it, and of everything else it is shown where it is. */
export type How = "window" | "program" | "folder";
/** A file or a folder: in that of a goal, or else in a Bot's own. Without `how` there is no way to open it here. */
export interface PageFile { readonly bot?: string; readonly goal?: number; readonly path: string; readonly how?: How }
/** One that is there and was named, `said` as it was written. */
export interface PageNamed extends PageFile { readonly said: string }
/** Something that was made. `at`: when it last changed. */
export interface PageMade extends PageFile { readonly title: string; readonly at: number }
/** The same for a phone, which opens it itself. A `site` has a server of its own and is seen on the computer only. `by`: whose it is; of a goal, who leads it, and `for` is the goal's title. */
export interface PhoneMade extends Pick<PageMade, "bot" | "goal" | "path" | "title" | "at"> { readonly kind: "page" | "file" | "site"; readonly by: PageHand; readonly for?: string }

/** What the person sent with their words, by the names it is kept under. That of a file ends in the name it had. */
export interface PageSent { readonly pictures?: readonly string[]; readonly files?: readonly string[] }

/** `settled`: the questions that the chief has seen answered in it. `names`: the files that its answer names. `work`: that has ended, when this is where it was told. `given`: another Bot gave this to it. `handed`: another chief handed this over. `receipt`: what this chief handed over has ended, and nothing was asked of anybody for this line; `line`: where it was told. `back`: what came of the tasks it gave, and which of them stand still. `goes`: the title of a goal that the person let go on here. `byItself`: a goal went on without them, or its time was over; `last`: and nothing comes after it by itself. `timed`: it was time for this. `chat`: what comes of it is seen in the team chat too. */
export type PageTurn = Omit<Turn, "steps" | "meanwhile" | "readIn" | "pictures"> & PageSent & { readonly meanwhile?: readonly (Meanwhile & PageSent & { readonly chat?: true; readonly question?: string; readonly settled?: readonly PageSettled[] })[]; readonly settled?: readonly PageSettled[]; readonly chat?: true; readonly byItself?: "alone" | "over"; readonly last?: true; readonly steps: readonly PageStep[]; readonly names?: readonly PageNamed[]; readonly work?: PageWork; readonly given?: PageGiven; readonly handed?: PageParcel & { readonly by: PageHand; readonly files: readonly PageNamed[] }; readonly receipt?: { readonly by: PageHand; readonly line: number; readonly fate: Fate }; readonly back?: readonly PageTask[]; readonly goes?: string; readonly timed?: PageTimed };

/** `time`: "09:00". `days`: "mon" and so on, none is every day. `date`: once, on this day. `every`: instead of all these, it is looked every so many minutes whether something has changed. `next`: when that is, or would be if it is paused; not there when it has passed. */
export interface PageWhen { readonly time: string; readonly days: readonly string[]; readonly date: string | null; /** The last day, of those that come again. */ readonly until?: string; readonly every?: number; readonly next?: number }
/** What a Bot does at a set time, and what came of it lately, the newest first. `command`: by which it is looked; `blind`: that does not work just now. `quiet`: there was nothing to tell. `chat`: what comes of it is said in the team chat. */
export interface PageTime extends PageWhen { readonly id: number; readonly title: string; readonly task: string; readonly command?: string; readonly blind?: true; readonly paused: boolean; readonly chat?: true; readonly runs: readonly { readonly line: number; readonly at: number; readonly state: PageTurn["state"]; readonly quiet: boolean }[] }
/** `due`: null when the person wanted it at that moment. `missed`: how many before it were slept through. `look`: something had changed, or it could not be looked at. */
export interface PageTimed { readonly title: string; readonly look?: "changed" | "blind"; readonly due: number | null; readonly late: boolean; readonly missed: number; readonly quiet: boolean }

/** A Bot as it is named and coloured where another speaks of it. */
export interface PageHand { readonly bot: string; readonly name: string; readonly colour: Colour }
/** `instead`: who has it now, when it was taken back from this one. `moved`: who leads the goal now, when it went to another team. */
export interface PageGiven { readonly by: PageHand; readonly title: string; readonly task: string; readonly goal?: string; readonly instead?: string; readonly moved?: string }
/** What goes over from one team to another. `goal`: the title of the one that goes along. */
export interface PageParcel { readonly title: string; readonly task: string; readonly goal?: string }
/** A task and whose it is. `line`: where it is worked on. `state`: `waiting` and `failed` want the person. */
export interface PageTask extends PageHand { readonly id: number; readonly title: string; readonly state: PageTurn["state"]; readonly line?: number; readonly says?: string; readonly names?: readonly PageNamed[]; /** Why it did not go on, as a code; */ readonly problem?: string; /** and when it is tried again without them. */ readonly again?: number }
/** `fresh`: the yes makes this Bot, in this colour. `model`: what one that is there has of its own. */
export interface PagePlan { /** The goal that ends with the yes, for this one takes its place. */ readonly instead?: string; /** Those that stay open beside it. */ readonly beside?: readonly string[]; readonly title: string; readonly what: string; readonly doneWhen: readonly string[]; /** So many tasks at most, */ readonly most: number; /** and so long, when they gave it a time. */ readonly hours: number | null; readonly sites: readonly string[]; /** To read in. */ readonly folders: readonly string[]; readonly team: readonly { readonly name: string; readonly job: string; readonly does: string; readonly colour: string; readonly fresh: boolean; readonly model?: PageModel }[] }
export interface PageEnd { readonly id: number; readonly title: string; readonly state: Goal["state"]; readonly doneWhen: readonly string[]; readonly checks: readonly Check[]; readonly names?: readonly PageNamed[]; /** What they were asked for it and never answered. */ readonly unanswered?: readonly Pick<PageQuestion, "ask" | "note">[] }
/** What the chief wants to know of the person, and goes on without. `note`: what it suggests, and what is done until there is an answer. */
export interface PageQuestion { readonly id: number; readonly ask: string; readonly note: string; readonly choices: readonly string[] }
/** One that the chief has seen answered in what they said. `open`: they can still say that it was not. */
export interface PageSettled { readonly id: number; readonly ask: string; readonly answer: string; readonly open: boolean }
/** What Bots work on, or the chief alone. `rests`: nothing goes on for it until the person says something. `used`: tasks so far, and what the chief went on with by itself, of `most`, which counts the hours `until` then. */
export interface PageGoal extends Pick<Goal, "id" | "title" | "what" | "doneWhen" | "state" | "line" | "at" | "most" | "until"> { readonly rests: boolean; /** Nothing goes on for it and it asks for nothing: they had it stopped, or have turned to something else since. */ readonly aside: boolean; /** Nothing goes on for it now, and it goes on by itself: at this time, or when something has changed that is looked out for. */ readonly comes?: { readonly title: string; readonly at?: number }; /** Whose it is. */ readonly chief: string; readonly used: number; /** Who is in on it, without the chief. */ readonly team: readonly string[]; /** What is open to them until it ends: to read in, to read from, and to upload to. */ readonly folders: readonly string[]; readonly sites: readonly string[]; readonly tasks: readonly PageTask[]; /** Put to the person, and not answered. */ readonly questions: readonly PageQuestion[]; readonly endedAt?: number }

/** One thing in the team chat. `to`: whom the person asked, and the line that each of them got. */
export type PagePost = { readonly id: number; readonly at: number } & (
	| PageSent & { readonly kind: "said"; readonly text: string; readonly to: readonly (PageHand & { readonly line: number })[]; readonly goal?: string }
	| { readonly kind: "answer"; readonly by: PageHand; readonly line: number; readonly text: string; readonly names?: readonly PageNamed[]; readonly shows?: readonly Shown[]; readonly state: PageTurn["state"]; readonly timed?: PageTimed }
	/** All that was done between two things said there, as one. `done`: so many tasks, and `left`: so many that ended before they were finished. `last`: when the latest of them ended. */
	| { readonly kind: "work"; readonly by: readonly PageHand[]; readonly done: number; readonly left: number; readonly last: number }
	| { readonly kind: "begun"; readonly by: PageHand; readonly title: string }
	| { readonly kind: "ended"; readonly end: PageEnd });
export interface PageChat { readonly posts: readonly PagePost[]; /** There are some before these. */ readonly more: boolean }
/** A chief and the Bots that work for it. No team sees anything of another; its chief can hand work over to another chief. `id`: of its chief. `name`: empty until the person gives it one. */
export interface PageTeam { readonly id: string; readonly name: string; readonly chat: PageChat }

/** Work that was handed to another program. `by`: its name. `folder`: as the person would write it. */
export interface PageWork extends Pick<Work, "id" | "title" | "ground" | "folder" | "state" | "halted" | "begun" | "ended" | "says" | "problem" | "used" | "changed"> {
	readonly by: string;
	/** For a line whose end is seen in the team chat. */
	readonly chat?: true;
	readonly branch?: string;
	/** What to type to go on with it without Oohki. */
	readonly byHand?: string;
}
export type PageRunning = PageWork & Pick<Running, "doing" | "asks">;

/** A service that models can come from. `many`: those of many makers, behind one key. `pays`: for what is used, by a plan, or with credits, which a plan may bring; not said where only the person knows. `key`: whether it wants one. `address`: where it is, when the person may say. */
export interface PageSource { readonly id: string; readonly label: string; readonly many?: true; readonly pays?: "use" | "plan" | "credits"; readonly key: "needed" | "optional"; readonly address?: string }
/** One that is connected, with the models it had when it was last asked. `program`: it is one on this computer, and the person has signed in there. `problem`: why it did not say what it has. */
export interface PageProvider { readonly source: string; readonly address?: string; readonly name: string; readonly program?: true; readonly models: readonly PageOffer[]; readonly problem?: { readonly code: string; readonly message: string } }
/** A model that can be chosen. `name`: with its version, where the place says it. `efforts`: how hard it can be told to think, from the least to the most. */
export interface PageOffer { readonly id: string; readonly name?: string; readonly efforts?: readonly string[] }
/** What stays from line to line: the person's sentences the Bot keeps, the folders and sites that are open to it, where its team may upload to, the services it may read in, and what it does at a set time. */
export interface PageHolds {
	readonly kept: readonly { readonly n: number; readonly quote: string; readonly note?: string; /** The day they said it: "2026-12-24". */ readonly said: string; /** All Bots know it. */ readonly all?: true }[];
	readonly open: readonly string[];
	readonly sites: readonly string[];
	readonly uploads: readonly string[];
	readonly services: readonly string[];
	readonly times: readonly PageTime[];
}
/** How long what is kept can be, and the note to it. */
export const LONGEST = 500;
/** The colours a Bot can have. `ink` is black on white, and white on black. */
export const COLOURS = ["ink", "blue", "coral", "green", "violet", "orange", "pink"] as const;
export type Colour = (typeof COLOURS)[number];
/** Who a Bot is. `name`: what it is called, which the person can change. `job`: what it was made as, in a word, and that stays. `does`: what it is there for, in the person's words. */
export interface PageFace { readonly id: string; readonly name: string; readonly job: string; readonly does: string; readonly colour: Colour }
/** `team`: the chief it works for, by its id; a chief's own is itself. `model`: of its own. Null: the one all the others use. */
export interface PageWho extends PageFace { readonly team: string; readonly model: PageModel | null }
/** `more`: there are turns before these. */
export interface PageBot extends PageWho { readonly holds: PageHolds; readonly turns: readonly PageTurn[]; readonly more: boolean; /** Under way now. */ readonly works: readonly PageRunning[] }
/** Where something was said. */
export interface PageFound { readonly bot: string; readonly line: number; readonly at: number; readonly byBot: boolean; readonly text: string }
/** The most that may be spent, in US dollars. Null: no limit. */
export interface Limits { readonly day: number | null; readonly month: number | null }
/** The highest limit that can be set. */
export const MOST_DOLLARS = 100_000;
/** Dollars for a million tokens of a model whose price is not known. A dear one costs this, so a limit rather comes too early than too late. */
export const GUESS = { read: 5, written: 25 };
/** `guessed`: the models in use whose price is not known. They are counted as `GUESS` says. */
export interface PageMoney { readonly today: number; readonly month: number; readonly limits: Limits; readonly guessed: readonly string[] }
/** The most that the Bots may take of this computer: memory and disk in gigabytes, and so many cores of the processor. Null: no limit. */
export interface RoomLimits { readonly memory: number | null; readonly disk: number | null; readonly cores: number | null }
/** The most that can be set. */
export const MOST_GB = 10_000, MOST_CORES = 1_000;
/** What they take of it now. */
export interface PageRoom { readonly memory: number; readonly disk: number; readonly cores: number; readonly limits: RoomLimits }
/** A service the person has connected. `state`: `idle`, nobody has asked for it since Oohki began; `sign`, it waits for them to sign in, at `signIn` once they have begun. `reads`: used without asking. */
export interface PageService { readonly id: string; readonly name: string; readonly address?: string; readonly command?: string; readonly on: boolean; readonly state: "off" | "idle" | "opening" | "ready" | "sign" | "failed"; readonly problem?: string; readonly signIn?: string; readonly tools?: readonly { readonly name: string; readonly says: string; readonly reads: boolean }[] }
/** `address` and its `key`, or `command` and its `secrets`: a line for each, as NAME=value. */
export interface NewService { readonly name: string; readonly address?: string | undefined; readonly key?: string | undefined; readonly command?: string | undefined; readonly secrets?: string | undefined }
/** How something is done: what the Bots see of it before they read it. */
export interface PageSkill { readonly name: string; readonly when: string }
/** `broken`: folders in which none can be read, and why. */
export interface PageSkills { readonly there: readonly PageSkill[]; readonly broken: readonly { readonly dir: string; readonly reason: string }[] }
/** `effort`: one of its source's. Not named: what the model does by itself. */
export interface PageModel { readonly source: string; readonly model: string; readonly address?: string; readonly effort?: string }

/** How a phone gets here: at this address; or what stands in the way, with what the person can type to change it. `closed`: nothing leads
 *  here yet. `public`: what leads here is open to the whole internet, and nobody is let in by it. */
export type Way = { readonly address: string } | { readonly problem: "missing" | "off" | "closed" | "public"; readonly command?: string };
/** `at`: when it was paired. `seen`: when it last came. */
export interface PagePhone { readonly id: string; readonly name: string; readonly at: number; readonly seen: number }
/** `way`: not there while it is off, or being looked for. */
export interface PagePhones { readonly on: boolean; readonly way?: Way; readonly phones: readonly PagePhone[] }

/** A line as it is now. A step that is as it was said last is only its number: a long line has hundreds, and each word of the answer is a change. */
export type PageTurnNow = Omit<PageTurn, "steps"> & { readonly steps: readonly (PageStep | number)[] };

export type LiveEvent =
	/** `bots`: the chief first. */
	| { readonly type: "state"; /** The oldest first. */ readonly teams: readonly PageTeam[]; readonly bots: readonly PageBot[]; /** Those that are open, and the last that have ended. Oldest first. */ readonly goals: readonly PageGoal[]; readonly model: PageModel | null; readonly money: PageMoney; readonly room: PageRoom; /** The whole web is open to all Bots. */ readonly web: boolean; readonly services: readonly PageService[]; readonly skills: PageSkills; /** What can be connected, and what is. */ readonly sources: readonly PageSource[]; readonly providers: readonly PageProvider[]; readonly phones: PagePhones; /** Whether a key stays when Oohki ends. */ readonly keysLast: boolean; /** Whether the Bot's folder can be shown on this computer. */ readonly canReveal: boolean }
	| { readonly type: "turn"; readonly bot: string; readonly turn: PageTurnNow }
	| { readonly type: "gone"; readonly id: number }
	/** New in the team chat, or another now; */
	| { readonly type: "post"; readonly team: string; readonly post: PagePost }
	/** and no longer there, because it was taken back. */
	| { readonly type: "unpost"; readonly team: string; readonly id: number }
	| { readonly type: "holds"; readonly bot: string; readonly holds: PageHolds }
	| { readonly type: "works"; readonly bot: string; readonly works: readonly PageRunning[] }
	| { readonly type: "goals"; readonly goals: readonly PageGoal[] }
	/** A new Bot, or one that is another now. */
	| { readonly type: "bot"; readonly bot: PageWho }
	| { readonly type: "left"; readonly bot: string }
	/** Another team, or another name. */
	| { readonly type: "team"; readonly team: Omit<PageTeam, "chat"> }
	| { readonly type: "model"; readonly model: PageModel }
	/** One more is connected or one less, or one of them has other models now. */
	| { readonly type: "providers"; readonly providers: readonly PageProvider[] }
	/** Something was spent, or the limit is another. */
	| { readonly type: "money"; readonly money: PageMoney }
	/** They take more or less of the computer, or may. */
	| { readonly type: "room"; readonly room: PageRoom }
	| { readonly type: "web"; readonly web: boolean }
	| { readonly type: "services"; readonly services: readonly PageService[] }
	| { readonly type: "skills"; readonly skills: PageSkills }
	| { readonly type: "phones"; readonly phones: PagePhones };

/** A step as a phone is told of it. `words`: what was done, or what a card asks for. One that waits for a yes has all it has on the page. */
export type PhoneStep = Pick<PageStep, "id" | "tool" | "state" | "before" | "ended"> & Partial<PageStep> & { readonly words: string; /** What it handed over, and how it is with it there. `needs`: it waits for the person. */ readonly over?: { readonly to: PageHand; readonly title: string; readonly stands?: string; readonly needs?: true } };
export type PhoneWork = Pick<PageRunning, "id" | "title" | "by" | "state" | "asks">;
/** `doing`: what it is at, in a few words. */
export type PhoneTurn = Omit<PageTurn, "steps" | "work" | "receipt"> & { readonly steps: readonly PhoneStep[]; readonly receipt?: { readonly by: PageHand; readonly words: string }; readonly work?: Pick<PageWork, "by" | "title" | "state">; readonly doing?: string };
export type PhoneBot = PageWho & { readonly turns: readonly PhoneTurn[]; readonly more: boolean; readonly works: readonly PhoneWork[] };
/** What a phone hears. A line always comes whole. */
export type PhoneEvent =
	| { readonly type: "state"; /** What it is called. */ readonly computer: string; /** It can call a phone whose app is closed. No notice with a lower number than this is new any more. */ readonly notices?: number; readonly teams: readonly PageTeam[]; readonly bots: readonly PhoneBot[]; readonly goals: readonly PageGoal[]; readonly model: PageModel | null }
	| { readonly type: "turn"; readonly bot: string; readonly turn: PhoneTurn }
	| { readonly type: "works"; readonly bot: string; readonly works: readonly PhoneWork[] }
	| Extract<LiveEvent, { type: "gone" | "post" | "unpost" | "goals" | "bot" | "left" | "team" | "model" }>;

/** `bot`: whom it is for. Nobody named is the chief. */
interface To { readonly bot?: string }
/** On a goal's card that waits, the one of this name. It holds with the yes. */
interface OnCard { readonly card?: string; readonly name?: string }
/** `pictures`, and `files` of any other kind: as they are on the disk, in base64. With one there need be no words. `card`: the only one that asked something when they
 *  began to write, if it was in view: a mere yes or no is the answer to it. Without it that is a line like any other. */
interface Sent { readonly text: string; readonly pictures?: readonly string[]; readonly files?: readonly { readonly name: string; readonly data: string }[]; readonly card?: string }
/** So many pictures and files go with one line. A picture has so many bytes at most, which every model takes that looks at pictures; and all
 *  that is sent together no more than eight of those have. */
export const MOST_SENT = 8, MOST_BYTES = 3_500_000, MOST_TOGETHER = MOST_SENT * MOST_BYTES;
export interface Requests {
	"say": To & Sent;
	/** Say it in the team chat, to whom it names. `goal`: it is asked for that one. */
	"post": Sent & { readonly team?: string; readonly goal?: number };
	/** One of those that were sent, by its name. */
	/** Of the team chat, what was there before. */
	"posts": { readonly team?: string; readonly before: number };
	"answer": To & { readonly card: string; readonly yes: boolean };
	/** Yes to a card for an upload, and from now on for this repository, whoever of the team asks. */
	"always": To & { readonly card: string };
	"stop": To & { readonly line: number };
	"drop": { readonly line: number };
	"retry": To;
	/** Answer a question that the chief goes on without: with one of its choices, or in any words. */
	"reply": { readonly question: number; readonly text: string };
	/** It was not answered with what they said. */
	"reopen": { readonly question: number };
	/** Of a post that is `work`: the tasks, the latest first. */
	"pieces": { readonly post: number };
	"undo": { readonly line: number; readonly execution: string };
	/** Put other words in the place of something that is kept, or have all Bots know it, or only this one, */
	"correct": To & { readonly fact: number; readonly quote: string; readonly note?: string; readonly all?: boolean };
	/** take it back, */
	"forget": To & { readonly fact: number };
	/** or have it kept again after that. */
	"restore": To & { readonly fact: number };
	/** Close a folder or a site that was opened to the Bot, or where its team may upload to. `line`: where it was opened, when it is closed from there. */
	"close": To & { readonly line?: number } & ({ readonly folder: string; readonly site?: never; readonly upload?: never; readonly service?: never } | { readonly site: string; readonly folder?: never; readonly upload?: never; readonly service?: never } | { readonly upload: string; readonly folder?: never; readonly site?: never; readonly service?: never } | { readonly service: string; readonly folder?: never; readonly site?: never; readonly upload?: never });
	/** Of what a Bot does at a set time: do it now, let it go on, pause it, or take it off. */
	"time": To & { readonly id: number; readonly what: "run" | "on" | "pause" | "remove" };
	/** Show the Bot's own folder. */
	"files": To;
	/** Connect a service that models come from, or give it another key. It is asked what it has, and nothing is kept when it refuses. */
	"provide": { readonly source: string; readonly address?: string; readonly key?: string };
	/** Take it away, with its key. The Bots that run on it go on with what the others use; what those use cannot be taken away. */
	"withdraw": { readonly source: string; readonly address?: string };
	/** Ask all that are connected again what they have. */
	"models": Readonly<Record<never, never>>;
	/** Choose a model, `bot`: for this one only. Nobody named: for all that have none of their own. A service that is not connected yet is, with this. */
	"connect": To & OnCard & PageModel & { readonly key?: string };
	/** This Bot uses what the others use again. */
	"share": { readonly bot: string } & OnCard;
	"limit": Limits;
	"room": RoomLimits;
	/** Open the whole web to all Bots, or ask for each site again. */
	"web": { readonly on: boolean };
	/** Connect a service, */
	"addService": NewService;
	/** sign in to it, */
	"signIn": { readonly id: string };
	/** switch it on or off, */
	"turnService": { readonly id: string; readonly on: boolean };
	/** take it away, */
	"removeService": { readonly id: string };
	/** or see whether they are all there. */
	"checkServices": Readonly<Record<never, never>>;
	/** See what skills there are, */
	"skills": Readonly<Record<never, never>>;
	/** what one of them says, */
	"skill": { readonly name: string };
	/** take one away, */
	"removeSkill": { readonly name: string };
	/** or open their folder. */
	"showSkills": Readonly<Record<never, never>>;
	/** Let phones in, or none any more. */
	"phones": { readonly on: boolean };
	/** See again whether they can get here. */
	"lookPhones": Readonly<Record<never, never>>;
	/** What a new one reads from the screen, */
	"pairPhone": Readonly<Record<never, never>>;
	/** and one that is not to come any more. */
	"removePhone": { readonly id: string };
	"older": To & { readonly before: number };
	"find": { readonly text: string };
	/** Without a name it is called by its job, and the other way round. */
	"hire": Omit<PageFace, "id" | "job"> & { readonly job?: string; readonly team?: string };
	/** A new team, with the chief it has from the beginning; */
	"team": { readonly name: string; readonly chief: string; readonly colour: Colour };
	/** another name for one that is there. */
	"nameTeam": { readonly team: string; readonly name: string };
	/** An empty name: by its job again. */
	"change": Omit<PageFace, "job">;
	/** What a waiting card to hand work over would mean: `line` and `step` say which. */
	"look": To & { readonly line: number; readonly step: number };
	/** Answer what a program asks for in its work, */
	"allow": To & { readonly work: number; readonly ask: string; readonly yes: boolean };
	/** stop that work, */
	"halt": To & { readonly work: number };
	/** or show the folder it is done in. */
	"show": To & { readonly work: number };
	/** Let a Bot go, and with a chief its whole team. Not the first chief, and nobody while one of them is at work or in a goal that is open. */
	"dismiss": { readonly bot: string };
	/** End a goal and all that is done for it, */
	/** It is at rest at once, and stays open. */
	"hold": { readonly goal: number };
	/** It has ended. */
	"callOff": { readonly goal: number };
	/** let one that rests go on, */
	"further": { readonly goal: number };
	/** or show its folder. */
	"showGoal": { readonly goal: number };
	/** What was made for a goal, or by a Bot and for the goals it is in on. */
	"made": To & { readonly goal?: number };
	/** Open one of these, or show where it is. */
	"open": To & { readonly goal?: number; readonly path: string };
	/** A file they have sent, by its name in `PageSent`. */
	"openSent": { readonly name: string };
	/** For a phone: what was made for a goal, or all of it, */
	"things": { readonly goal?: number };
	/** and one of these, to be fetched from `thing/goal/3/<path>` or `thing/bot/<id>/<path>`. */
	"thing": To & { readonly goal?: number; readonly path: string };
	/** What a Bot keeps and does on its own, and what it could run on. */
	"about": To;
}
export interface Answers {
	/** Or the line whose card was answered with it. */
	"say": { readonly id: number };
	"post": { readonly ids: readonly number[] };
	/** An address that has all of it. */
	"posts": PageChat;
	"answer": { readonly ok: boolean };
	"always": { readonly ok: boolean };
	"stop": { readonly ok: boolean };
	"drop": { readonly ok: boolean };
	"retry": { readonly ok: boolean };
	"reply": { readonly id: number };
	"reopen": { readonly ok: boolean };
	"pieces": { readonly tasks: readonly PageTask[] };
	"undo": { readonly ok: boolean };
	"correct": { readonly ok: boolean };
	"forget": { readonly ok: boolean };
	"restore": { readonly ok: boolean };
	"close": { readonly ok: boolean };
	"time": { readonly ok: boolean };
	"files": { readonly ok: boolean };
	"provide": { readonly ok: boolean };
	"withdraw": { readonly ok: boolean };
	"models": { readonly ok: boolean };
	"connect": { readonly ok: boolean };
	"share": { readonly ok: boolean };
	"limit": { readonly ok: boolean };
	"room": { readonly ok: boolean };
	"web": { readonly ok: boolean };
	/** `signIn`: where the person signs in to it, when that is what it waits for. */
	"addService": { readonly id: string; readonly signIn?: string };
	"signIn": { readonly ok: boolean };
	"turnService": { readonly ok: boolean };
	"removeService": { readonly ok: boolean };
	"checkServices": { readonly ok: boolean };
	"skills": { readonly ok: boolean };
	"skill": { readonly text: string };
	"removeSkill": { readonly ok: boolean };
	"showSkills": { readonly ok: boolean };
	"phones": { readonly ok: boolean };
	"lookPhones": { readonly ok: boolean };
	"pairPhone": { readonly link: string; readonly until: number };
	"removePhone": { readonly ok: boolean };
	"older": { readonly turns: readonly PageTurn[]; readonly more: boolean };
	"find": { readonly found: readonly PageFound[] };
	"hire": { readonly id: string };
	"team": { readonly id: string };
	"nameTeam": { readonly ok: boolean };
	"change": { readonly ok: boolean };
	"look": { readonly look: Look | null };
	"allow": { readonly ok: boolean };
	"halt": { readonly ok: boolean };
	"show": { readonly ok: boolean };
	"dismiss": { readonly ok: boolean };
	"hold": { readonly ok: boolean };
	"callOff": { readonly ok: boolean };
	"further": { readonly ok: boolean };
	"showGoal": { readonly ok: boolean };
	/** What the person would open, and the papers beside it, each the newest first. `more`: so many are left out. */
	"made": { readonly made: readonly PageMade[]; readonly papers: readonly PageMade[]; readonly more: { readonly made: number; readonly papers: number } };
	/** `wrong`: it is there, and its server did not start. */
	"open": { readonly ok: boolean; readonly wrong?: string };
	"openSent": { readonly ok: boolean };
	"things": { readonly made: readonly PhoneMade[]; readonly papers: readonly PhoneMade[]; readonly more: Answers["made"]["more"] };
	/** `path`: of the file itself. A page may have what lies beside it or below. */
	"thing": { readonly kind: "page" | "file"; readonly path: string };
	"about": Pick<PageHolds, "kept" | "times"> & { readonly providers: readonly Omit<PageProvider, "problem">[] };
}
export type { Problem };
export interface Refusal { readonly error: Problem }
