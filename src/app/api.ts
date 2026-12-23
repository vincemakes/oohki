// What travels between the page and the server. Types, and one list both sides go by.
import type { Problem, Step, Turn } from "../bot/index.ts";

export interface PageStep extends Step {
	/** What this step did to memory; `undone` once the person took it back, `undoable` while nothing has changed it since. */
	readonly memory?: { readonly added?: string; readonly removed?: string; readonly undone: boolean; readonly undoable: boolean };
	/** The kept fact a waiting card is about. */
	readonly concerns?: string;
	/** The file, folder or web address it is about, as the person would write it. */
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
export type PageTurn = Omit<Turn, "steps"> & { readonly steps: readonly PageStep[] };

/** Where models come from. `key`: whether it wants one. `address`: where it is, when the person may say. */
export interface PageSource {
	readonly id: string;
	readonly label: string;
	readonly key: "needed" | "optional";
	readonly address?: string;
}
/** What stays from line to line: the person's sentences the Bot keeps, and the folders and sites that are open to it. */
export interface PageHolds {
	readonly kept: readonly { readonly n: number; readonly quote: string; readonly note?: string }[];
	readonly open: readonly string[];
	readonly sites: readonly string[];
}
/** The colours a Bot can have. `ink` is black on white, and white on black. */
export const COLOURS = ["ink", "blue", "coral", "green", "violet", "orange", "pink"] as const;
export type Colour = (typeof COLOURS)[number];
/** Who a Bot is. `does`: what it is there for, in the person's words. */
export interface PageFace { readonly id: string; readonly name: string; readonly does: string; readonly colour: Colour }
/** `more`: there are turns before these. */
export interface PageBot extends PageFace { readonly holds: PageHolds; readonly turns: readonly PageTurn[]; readonly more: boolean }
/** Where something was said. */
export interface PageFound { readonly bot: string; readonly line: number; readonly at: number; readonly byBot: boolean; readonly text: string }
export interface PageModel { readonly source: string; readonly model: string; readonly address?: string }

export type LiveEvent =
	/** `bots`: the chief first. */
	| { readonly type: "state"; readonly bots: readonly PageBot[]; readonly model: PageModel | null; readonly sources: readonly PageSource[]; /** Whether a key stays when Oohki ends. */ readonly keysLast: boolean; /** Whether the Bot's folder can be shown on this computer. */ readonly canReveal: boolean }
	| { readonly type: "turn"; readonly bot: string; readonly turn: PageTurn }
	| { readonly type: "gone"; readonly id: number }
	| { readonly type: "holds"; readonly bot: string; readonly holds: PageHolds }
	/** A new Bot, or one that is another now. */
	| { readonly type: "bot"; readonly bot: PageFace }
	| { readonly type: "left"; readonly bot: string }
	| { readonly type: "model"; readonly model: PageModel };

/** `bot`: whom it is for. Nobody named is the chief. */
interface To { readonly bot?: string }
export interface Requests {
	"say": To & { readonly text: string };
	"answer": To & { readonly card: string; readonly yes: boolean };
	"stop": To & { readonly line: number };
	"drop": { readonly line: number };
	"retry": To;
	"undo": { readonly line: number; readonly execution: string };
	/** Close a folder or a site that was opened to the Bot. `line`: where it was opened, when it is closed from there. */
	"close": To & { readonly line?: number } & ({ readonly folder: string; readonly site?: never } | { readonly site: string; readonly folder?: never });
	/** Show the Bot's own folder. */
	"files": To;
	/** Which models a key opens. Nothing is kept yet. An absent key means the one already kept for this place. */
	"models": { readonly source: string; readonly address?: string; readonly key?: string };
	"connect": { readonly source: string; readonly address?: string; readonly key?: string; readonly model: string };
	"older": To & { readonly before: number };
	"find": { readonly text: string };
	"hire": Omit<PageFace, "id">;
	"change": PageFace;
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
	"close": { readonly ok: boolean };
	"files": { readonly ok: boolean };
	"models": { readonly models: readonly string[] };
	"connect": { readonly ok: boolean };
	"older": { readonly turns: readonly PageTurn[]; readonly more: boolean };
	"find": { readonly found: readonly PageFound[] };
	"hire": { readonly id: string };
	"change": { readonly ok: boolean };
	"dismiss": { readonly ok: boolean };
}
export interface Refusal { readonly error: Problem }
