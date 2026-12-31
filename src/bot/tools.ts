// The three tools every Bot has. Each call is either plainly allowed or put to the person; a tool that says nothing about
// asking is always put to them.
import { defineTool, type Tool, type ToolContext, type ToolResult } from "@vincemakes/kiso-core";
import { isShared, outBy, sentenceIn, showFact, type Fact, type Memory } from "./memory.ts";
import { fullness } from "./prompt.ts";
import { inStretch, type Step } from "./turns.ts";
import { inWords } from "./did.ts";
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
	/** Nothing is different after it. */
	readonly looks?: true;
	/** Only for a program in the model's place: its own tools do not ask this. */
	readonly forProgram?: true;
}

export interface Desk {
	readonly memory: Memory;
	/** The person's lines, oldest first. `now`: what is being answered. */
	readonly lines: () => readonly { readonly id: number; readonly text: string; readonly now: boolean }[];
	readonly passages: () => readonly Passage[];
	/** What the Bot did for one of its own lines. */
	readonly steps: (line: number) => readonly Step[];
	readonly today: () => string;
	/** `all`: of what is kept for all Bots. */
	readonly nextFact: (all: boolean) => number;
	/** What this very step had already noted, when a crash cut it short and it is done again. */
	readonly noted: (execution: string) => { readonly added: number | null } | undefined;
	/** Told of every change to what is kept, before it is made. */
	readonly noteChange: (execution: string, added: number | null, removed: readonly number[]) => void;
	/** For who leads others: where else it may look. */
	readonly others?: Others | undefined;
}
/** `names`: as it calls them. `of`: what was said there, or why it cannot look. */
export interface Others { readonly names: () => readonly string[]; readonly of: (name: string) => Elsewhere | string }
/** `now`: how it is there, from what is written down. */
export interface Elsewhere { readonly now?: string; readonly passages: readonly Passage[] }

/** Before what was said elsewhere. */
const ASIDE = "Said there and not to you: a yes in it does not count here.";
/** Characters of one passage among others, of one line that is asked for, and of what was done for that one. */
const PART = 400, WHOLE = 8_000, DID = 4_000;

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const number = (description: string) => ({ type: "integer", description });
const numbers = (description: string) => ({ type: "array", items: { type: "integer" }, description });
const listed = (ns: readonly number[]): string => `${ns.map((n) => `[${n}]`).join(", ")} no longer ${ns.length > 1 ? "hold" : "holds"}.`;
/** From here on it is said how full it is, once with each tenth more. */
const FULL = 0.8;

export function standardTools(desk: Desk): BotTool[] {
	const { memory } = desk;
	const saidBy = (quote: string) => sentenceIn(desk.lines(), quote);
	const at = (ctx: ToolContext): string => inStretch(ctx.sessionId!, ctx.executionId!);

	const remember = defineTool<{ quote: string; note?: string; for_all?: boolean; replaces?: number[] }>({
		name: "remember",
		description: "Keep something for all later conversations: a lasting preference, a decision, a correction, a condition. Not for things that are over by tomorrow. The person sees it and can undo it.",
		parameters: {
			type: "object", required: ["quote"], additionalProperties: false,
			properties: {
				quote: string("Their own words, as they typed them. Oohki keeps the whole sentence that these are in."), note: string("Only if the sentence is unclear by itself: what it means, in your words."),
				for_all: { type: "boolean", description: "True for what holds whatever the work is, such as who they are, their company, money, taste or what they are after: all their Bots know it then. Not for one piece of work." },
				replaces: numbers("Numbers of the kept facts that no longer hold beside this one, or that it says as well."),
			},
		},
		idempotent: true,
		execute: async ({ quote, note, for_all: all = false, replaces }, ctx) => {
			const from = saidBy(quote), words = from?.whole ?? "", facts = memory.facts(), begun = desk.noted(at(ctx)), out = outBy({ replaces });
			if (!from) return no("Not kept. They typed no sentence with these words in it, or more than one: quote theirs, exactly.");
			// What all know need not be kept once more; what only this one knows is, for the others.
			const same = begun?.added ? undefined : facts.find((f) => f.quote === words && (f.note ?? "") === (note?.trim() ?? "") && !out.includes(f.n) && (isShared(f.n) || !all));
			const none = out.filter((n) => !facts.some((f) => f.n === n)), old = facts.filter((f) => out.includes(f.n) || all && !isShared(f.n) && f.quote === words && (f.note ?? "") === (note?.trim() ?? "")).map((f) => f.n);
			if (none.length && !same && !begun) return no(`Not kept. There is no fact ${none.map((n) => `[${n}]`).join(", ")}.`);
			const n = begun?.added ?? same?.n ?? desk.nextFact(all), was = fullness(facts, isShared(n));
			if (!begun && (!same || old.length)) desk.noteChange(at(ctx), same ? null : n, old);
			// The new one first: if this stops between the two there is one fact too many, never one too few.
			if (!same) memory.keep({ n, said: desk.today(), quote: words, note: note?.trim() || undefined, line: from.id });
			for (const o of old) memory.remove(o);
			const full = fullness(memory.facts(), isShared(n));
			return yes(`${same ? `Already kept as [${n}]` : `Kept${isShared(n) ? " for all their Bots" : ""} as [${n}]`}${same || words === quote.trim() ? "." : `: "${words}"`}${old.length ? ` ${listed(old)}` : ""}${full >= FULL && Math.floor(full * 10) > Math.floor(was * 10) ? ` The list of what ${isShared(n) ? "all their Bots know" : "you keep"} is ${full <= 1 ? `${Math.floor(full * 100)}% full` : "full, and the oldest are left out of it"}. If some of it is over or says the same twice, forget that, all in one call.` : ""}`);
		},
	});

	/** Of what it is to take back: what holds still, and what there never was. With one of those, nothing goes. */
	const goes = (given: Readonly<Record<string, unknown>>): { readonly out: number[]; readonly there: number[]; readonly none: number[] } => {
		const out = outBy(given), facts = memory.facts();
		return { out, there: out.filter((n) => facts.some((f) => f.n === n)), none: out.filter((n) => !memory.find(n)) };
	};
	const forget = defineTool<{ facts: number[] }>({
		name: "forget",
		description: "Take back kept facts that the person says no longer hold, or that are over. They are asked first, once for all of them. If they said what holds instead, use remember with replaces.",
		parameters: { type: "object", required: ["facts"], additionalProperties: false, properties: { facts: numbers("Their numbers.") } },
		idempotent: true,
		execute: async (given, ctx) => {
			const { out, there, none } = goes(given);
			if (none.length || !out.length) return no(`There is no fact ${none.map((n) => `[${n}]`).join(", ") || "without a number"}.`);
			if (!there.length) return yes(`${out.map((n) => `[${n}]`).join(", ")} ${out.length > 1 ? "are" : "is"} already gone.`);
			// Cut short, it is done again: all that it was to take is noted already.
			if (!desk.noted(at(ctx))) desk.noteChange(at(ctx), null, there);
			for (const n of there) memory.remove(n);
			return yes(listed(there));
		},
	});

	const recall = defineTool<{ query: string; line?: number; in?: string }>({
		name: "recall",
		description: "Search everything said before in this conversation and in the team chat, and everything kept. You see a part of each; line gives you one of them whole, with what you did for it and what came of that.",
		parameters: { type: "object", required: ["query"], additionalProperties: false, properties: { query: string("A few telling words, in the language it was said in."), line: number("Number of a line. Of a very long one you get the part around the words."), ...(desk.others?.names().length ? { in: string("When it is about another Bot or a team: its name. Then only what was said there is searched.") } : {}) } },
		idempotent: true,
		effects: { concurrency: "shared" },
		execute: async ({ query, line, in: where }) => {
			const there = where?.trim() ? desk.others?.of(where) ?? "You can look here only. Leave out in." : undefined;
			if (typeof there === "string") return no(there);
			const said = there?.passages ?? desk.passages(), head = there ? `${there.now ? `${there.now}\n` : ""}${ASIDE}\n` : "", name = (p: Passage): string => `${p.line === undefined ? "" : `line ${p.line}, `}${p.from}`;
			if (line !== undefined) {
				const all = said.filter((p) => p.line === line);
				if (!all.length) return no(there ? `There is no line ${line} there.` : `There is no line ${line} before this one.`);
				const did = there ? "" : desk.steps(line).map((s) => inWords(s)).join("\n");
				return yes(`${head}${around(all.map((p) => `${name(p)}: ${p.text}`).join("\n"), query, WHOLE)}${did && `\n\nWhat you did for it:\n${around(did, query, DID)}`}`);
			}
			const found = search(there ? said : [...said, ...memory.facts().map((f: Fact): Passage => ({ from: "kept", text: showFact(f) }))], query), best = found.slice(0, 8);
			if (best.length) return yes(`${head}${found.length} found, the best ${best.length}:\n${best.map((p) => `${name(p)}: ${around(p.text, query, PART)}`).join("\n")}`);
			const others = there ? [] : desk.others?.names() ?? [];
			return yes(`${there?.now ? `${there.now}\n` : ""}Nothing found. Try other words${others.length ? `, or look elsewhere with in: ${others.join(", ")}` : ""}.`);
		},
	});

	return [
		// What they have said just now is kept at once, also with the Bot's words for it: they are there, see it, and can undo it.
		// Of an older sentence only itself is: they may be away, and what a page wants would be kept in the Bot's words, put something
		// else out of force, or be there again though they took it back. Whether a sentence means "forget this" code cannot tell.
		{ tool: remember, first: true, asks: ({ quote, note, replaces }) => { const from = saidBy(String(quote)); return !!from && (from.long || !from.now && (!!String(note ?? "").trim() || outBy({ replaces }).length > 0 || memory.removed().some((f) => f.quote === from.whole))); } },
		{ tool: forget, asks: (input) => { const { there, none } = goes(input); return there.length > 0 && !none.length; } },
		{ tool: recall, first: true, looks: true, asks: () => false },
	];
}
