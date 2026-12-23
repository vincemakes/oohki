// What travels between the page and the server. Types, and one list both sides go by.
import type { Problem, Step, Turn } from "../bot/index.ts";
import type { Look, Running, Work } from "../harness/works.ts";

export interface PageStep extends Step {
	/** What this step did to memory; `undone` once the person took it back, `undoable` while nothing has changed it since. */
	readonly memory?: { readonly added?: string; readonly removed?: string; readonly undone: boolean; readonly undoable: boolean };
	/** The kept fact a waiting card is about. */
	readonly concerns?: string;
	/** The file, folder or web address it is about, as the person would write it. Of work to hand over, what it is called. */
	readonly place?: string;
	/** The site that address is on. */
	readonly site?: string;
	/** A folder this step asked for: whether it is open now. An address on a site that is open: true. */
	readonly open?: boolean;
	/** A waiting card would write over a file that is there. */
	readonly replaces?: boolean;
	/** The folders a command would change something in. */
	readonly changes?: readonly string[];
}
/** `work`: that has ended, when this is where it was told. */
export type PageTurn = Omit<Turn, "steps"> & { readonly steps: readonly PageStep[]; readonly work?: PageWork };

/** Work that was handed to another program. `by`: its name. `folder`: as the person would write it. */
export interface PageWork extends Pick<Work, "id" | "title" | "ground" | "folder" | "state" | "halted" | "begun" | "ended" | "says" | "problem" | "used" | "changed"> {
	readonly by: string;
	readonly branch?: string;
	/** What to type to go on with it without Oohki. */
	readonly byHand?: string;
}
export type PageRunning = PageWork & Pick<Running, "doing" | "asks">;

/** Where models come from. `key`: whether it wants one; `none`: it is a program on this computer, and the person has signed in there. `address`: where it is, when the person may say. */
export interface PageSource {
	readonly id: string;
	readonly label: string;
	readonly key: "needed" | "optional" | "none";
	readonly address?: string;
}
/** What stays from line to line: the person's sentences the Bot keeps, and the folders and sites that are open to it. */
export interface PageHolds {
	readonly kept: readonly { readonly n: number; readonly quote: string; readonly note?: string }[];
	readonly open: readonly string[];
	readonly sites: readonly string[];
}
/** How long what is kept can be, and the note to it. */
export const LONGEST = 500;
/** The colours a Bot can have. `ink` is black on white, and white on black. */
export const COLOURS = ["ink", "blue", "coral", "green", "violet", "orange", "pink"] as const;
export type Colour = (typeof COLOURS)[number];
/** Who a Bot is. `does`: what it is there for, in the person's words. */
export interface PageFace { readonly id: string; readonly name: string; readonly does: string; readonly colour: Colour }
/** `model`: of its own. Null: the one all the others use. */
export interface PageWho extends PageFace { readonly model: PageModel | null }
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
export interface PageModel { readonly source: string; readonly model: string; readonly address?: string }

export type LiveEvent =
	/** `bots`: the chief first. */
	| { readonly type: "state"; readonly bots: readonly PageBot[]; readonly model: PageModel | null; readonly money: PageMoney; readonly sources: readonly PageSource[]; /** Whether a key stays when Oohki ends. */ readonly keysLast: boolean; /** Whether the Bot's folder can be shown on this computer. */ readonly canReveal: boolean }
	| { readonly type: "turn"; readonly bot: string; readonly turn: PageTurn }
	| { readonly type: "gone"; readonly id: number }
	| { readonly type: "holds"; readonly bot: string; readonly holds: PageHolds }
	| { readonly type: "works"; readonly bot: string; readonly works: readonly PageRunning[] }
	/** A new Bot, or one that is another now. */
	| { readonly type: "bot"; readonly bot: PageWho }
	| { readonly type: "left"; readonly bot: string }
	| { readonly type: "model"; readonly model: PageModel }
	/** Something was spent, or the limit is another. */
	| { readonly type: "money"; readonly money: PageMoney };

/** `bot`: whom it is for. Nobody named is the chief. */
interface To { readonly bot?: string }
export interface Requests {
	"say": To & { readonly text: string };
	"answer": To & { readonly card: string; readonly yes: boolean };
	"stop": To & { readonly line: number };
	"drop": { readonly line: number };
	"retry": To;
	"undo": { readonly line: number; readonly execution: string };
	/** Put other words in the place of something that is kept, */
	"correct": To & { readonly fact: number; readonly quote: string; readonly note?: string };
	/** take it back, */
	"forget": To & { readonly fact: number };
	/** or have it kept again after that. */
	"restore": To & { readonly fact: number };
	/** Close a folder or a site that was opened to the Bot. `line`: where it was opened, when it is closed from there. */
	"close": To & { readonly line?: number } & ({ readonly folder: string; readonly site?: never } | { readonly site: string; readonly folder?: never });
	/** Show the Bot's own folder. */
	"files": To;
	/** Which models a key opens. Nothing is kept yet. An absent key means the one already kept for this place. */
	"models": { readonly source: string; readonly address?: string; readonly key?: string };
	/** `bot`: for this one only. Nobody named: for all that have none of their own. */
	"connect": To & { readonly source: string; readonly address?: string; readonly key?: string; readonly model: string };
	/** This Bot uses what the others use again. */
	"share": { readonly bot: string };
	"limit": Limits;
	"older": To & { readonly before: number };
	"find": { readonly text: string };
	"hire": Omit<PageFace, "id">;
	"change": PageFace;
	/** What a waiting card to hand work over would mean: `line` and `step` say which. */
	"look": To & { readonly line: number; readonly step: number };
	/** Answer what a program asks for in its work, */
	"allow": To & { readonly work: number; readonly ask: string; readonly yes: boolean };
	/** stop that work, */
	"halt": To & { readonly work: number };
	/** or show the folder it is done in. */
	"show": To & { readonly work: number };
	/** Let a Bot go. Not the chief, and not while it is at work. */
	"dismiss": { readonly bot: string };
}
export interface Answers {
	"say": { readonly id: number };
	"answer": { readonly ok: boolean };
	"stop": { readonly ok: boolean };
	"drop": { readonly ok: boolean };
	"retry": { readonly ok: boolean };
	"undo": { readonly ok: boolean };
	"correct": { readonly ok: boolean };
	"forget": { readonly ok: boolean };
	"restore": { readonly ok: boolean };
	"close": { readonly ok: boolean };
	"files": { readonly ok: boolean };
	"models": { readonly models: readonly string[] };
	"connect": { readonly ok: boolean };
	"share": { readonly ok: boolean };
	"limit": { readonly ok: boolean };
	"older": { readonly turns: readonly PageTurn[]; readonly more: boolean };
	"find": { readonly found: readonly PageFound[] };
	"hire": { readonly id: string };
	"change": { readonly ok: boolean };
	"look": { readonly look: Look | null };
	"allow": { readonly ok: boolean };
	"halt": { readonly ok: boolean };
	"show": { readonly ok: boolean };
	"dismiss": { readonly ok: boolean };
}
export interface Refusal { readonly error: Problem }
