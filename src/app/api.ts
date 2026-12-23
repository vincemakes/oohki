// What travels between the page and the server. Types only: both sides import them, neither runs anything from here.
import type { Problem, Step, Turn } from "../bot/index.ts";

export interface PageStep extends Step {
	/** What this step did to memory; `undone` once the person took it back, `undoable` while nothing has changed it since. */
	readonly memory?: { readonly added?: string; readonly removed?: string; readonly undone: boolean; readonly undoable: boolean };
	/** The kept fact a waiting card is about. */
	readonly concerns?: string;
	/** The file or folder it is about, as the person would write it. */
	readonly place?: string;
	/** A folder this step asked for: whether it is open now. */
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
export interface PageModel { readonly source: string; readonly model: string; readonly address?: string }

export type LiveEvent =
	| { readonly type: "state"; readonly name: string; readonly model: PageModel | null; readonly sources: readonly PageSource[]; /** Whether a key stays when Oohki ends. */ readonly keysLast: boolean; /** Whether the Bot's folder can be shown on this computer. */ readonly canReveal: boolean; readonly turns: readonly PageTurn[]; readonly more: boolean }
	| { readonly type: "turn"; readonly turn: PageTurn }
	| { readonly type: "gone"; readonly id: number }
	| { readonly type: "model"; readonly model: PageModel };

export interface Requests {
	"say": { readonly text: string };
	"answer": { readonly card: string; readonly yes: boolean };
	"stop": { readonly line: number };
	"drop": { readonly line: number };
	"retry": Record<string, never>;
	"undo": { readonly line: number; readonly execution: string };
	/** Close a folder that was opened to the Bot. `line`: where it was opened. */
	"close": { readonly line: number; readonly folder: string };
	/** Show the Bot's own folder. */
	"files": Record<string, never>;
	/** Which models a key opens. Nothing is kept yet. An absent key means the one already kept for this place. */
	"models": { readonly source: string; readonly address?: string; readonly key?: string };
	"connect": { readonly source: string; readonly address?: string; readonly key?: string; readonly model: string };
	"older": { readonly before: number };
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
}
export interface Refusal { readonly error: Problem }
