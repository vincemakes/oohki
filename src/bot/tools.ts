// The three tools every Bot has. Each call is either plainly allowed or put to the person; a tool that says nothing about
// asking is always put to them.
import { defineTool, type Tool, type ToolContext, type ToolResult } from "@vincemakes/kiso-core";
import { sentenceIn, showFact, type Fact, type Memory } from "./memory.ts";
import { inStretch } from "./turns.ts";
import { around, search, type Passage } from "./recall.ts";

export interface BotTool {
	readonly tool: Tool<any>;
	/** Whether THIS call waits for the person's yes. Absent: always. `call`: its id in the log. */
	readonly asks?: (input: Readonly<Record<string, unknown>>, session: string, call: string) => boolean | Promise<boolean>;
	/** Told of a yes, for one that holds longer than this call. The call itself may already be under way. */
	readonly agreed?: (input: Readonly<Record<string, unknown>>) => void;
	/** It would be missed if it were only named: a program that can fetch what is said of a tool when it is wanted has this one from
	 *  the start. All of what is there from the start is paid for with every request. */
	readonly first?: boolean;
	/** Only for a program in the model's place: its own tools do not ask this. */
	readonly forProgram?: true;
}

export interface Desk {
	readonly memory: Memory;
	/** The person's lines, oldest first. `now`: what is being answered. */
	readonly lines: () => readonly { readonly id: number; readonly text: string; readonly now: boolean }[];
	readonly passages: () => readonly Passage[];
	readonly today: () => string;
	readonly nextFact: () => number;
	/** What this very step had already noted, when a crash cut it short and it is done again. */
	readonly noted: (execution: string) => { readonly added: number | null } | undefined;
	/** Told of every change to what is kept, before it is made. */
	readonly noteChange: (execution: string, added: number | null, removed: number | null) => void;
}

/** Characters of one passage among others, and of one line that is asked for. */
const PART = 400, WHOLE = 8_000;

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const number = (description: string) => ({ type: "integer", description });

export function standardTools(desk: Desk): BotTool[] {
	const { memory } = desk;
	const saidBy = (quote: string) => sentenceIn(desk.lines(), quote);
	const at = (ctx: ToolContext): string => inStretch(ctx.sessionId!, ctx.executionId!);

	const remember = defineTool<{ quote: string; note?: string; replaces?: number }>({
		name: "remember",
		description: "Keep something for all later conversations: a lasting preference, a decision, a correction, a condition. Not for things that are over by tomorrow. The person sees it and can undo it.",
		parameters: {
			type: "object", required: ["quote"], additionalProperties: false,
			properties: { quote: string("Their own words, as they typed them. Oohki keeps the whole sentence that these are in."), note: string("Only if the sentence is unclear by itself: what it means, in your words."), replaces: number("Number of the kept fact that this one changes.") },
		},
		idempotent: true,
		execute: async ({ quote, note, replaces }, ctx) => {
			const from = saidBy(quote), words = from?.whole ?? "", facts = memory.facts(), begun = desk.noted(at(ctx));
			if (!from) return no("Not kept. They typed no sentence with these words in it, or more than one: quote theirs, exactly.");
			const same = begun ? undefined : facts.find((f) => f.quote === words && (f.note ?? "") === (note?.trim() ?? "") && f.n !== replaces);
			const old = facts.find((f) => f.n === replaces);
			if (replaces !== undefined && !old && !same && !begun) return no(`Not kept. There is no fact [${replaces}].`);
			const n = begun?.added ?? same?.n ?? desk.nextFact();
			if (!begun && (!same || old)) desk.noteChange(at(ctx), same ? null : n, old ? old.n : null);
			// The new one first: if this stops between the two there is one fact too many, never one too few.
			if (!same) memory.keep({ n, said: desk.today(), quote: words, note: note?.trim() || undefined, line: from.id });
			if (old) memory.remove(old.n);
			return yes(`${same ? `Already kept as [${n}].` : `Kept as [${n}]${words === quote.trim() ? "." : `: "${words}"`}`}${old ? ` [${old.n}] no longer holds.` : ""}`);
		},
	});

	const forget = defineTool<{ fact: number }>({
		name: "forget",
		description: "Take back a kept fact when the person says it no longer holds. They are asked first. If they said what holds instead, use remember with replaces.",
		parameters: { type: "object", required: ["fact"], additionalProperties: false, properties: { fact: number("Its number.") } },
		idempotent: true,
		execute: async ({ fact }, ctx) => {
			if (memory.removed().some((f) => f.n === fact)) return yes(`[${fact}] is already gone.`);
			if (!memory.facts().some((f) => f.n === fact)) return no(`There is no fact [${fact}].`);
			desk.noteChange(at(ctx), null, fact);
			memory.remove(fact);
			return yes(`[${fact}] no longer holds.`);
		},
	});

	const recall = defineTool<{ query: string; line?: number }>({
		name: "recall",
		description: "Search everything said before in this conversation and in the team chat, and everything kept. You see a part of each; line gives you one of them whole.",
		parameters: { type: "object", required: ["query"], additionalProperties: false, properties: { query: string("A few telling words, in the language it was said in."), line: number("Number of a line. Of a very long one you get the part around the words.") } },
		idempotent: true,
		effects: { concurrency: "shared" },
		execute: async ({ query, line }) => {
			const said = desk.passages(), name = (p: Passage): string => `${p.line === undefined ? "" : `line ${p.line}, `}${p.from}`;
			if (line !== undefined) {
				const all = said.filter((p) => p.line === line);
				return all.length ? yes(around(all.map((p) => `${name(p)}: ${p.text}`).join("\n"), query, WHOLE)) : no(`There is no line ${line} before this one.`);
			}
			const found = search([...said, ...memory.facts().map((f: Fact): Passage => ({ from: "kept", text: showFact(f) }))], query), best = found.slice(0, 8);
			return yes(best.length ? `${found.length} found, the best ${best.length}:\n${best.map((p) => `${name(p)}: ${around(p.text, query, PART)}`).join("\n")}` : "Nothing found. Try other words.");
		},
	});

	return [
		// What they have said just now is kept at once, also with the Bot's words for it: they are there, see it, and can undo it.
		// Of an older sentence only itself is: they may be away, and what a page wants would be kept in the Bot's words, put something
		// else out of force, or be there again though they took it back. Whether a sentence means "forget this" code cannot tell.
		{ tool: remember, first: true, asks: ({ quote, note, replaces }) => { const from = saidBy(String(quote)); return !!from && (from.long || !from.now && (!!String(note ?? "").trim() || replaces !== undefined || memory.removed().some((f) => f.quote === from.whole))); } },
		{ tool: forget },
		{ tool: recall, first: true, asks: () => false },
	];
}
