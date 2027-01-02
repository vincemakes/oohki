// What a chief wants to know of the person and goes on without. It is written down once, with what is done until it is
// answered, and closed once: by their answer, by the chief when they have said it in passing, or because nobody needs it any more.
import { defineTool, type ToolResult } from "@vincemakes/kiso-core";
import { goalCalled, type Goal, type Lines, type Question } from "./lines.ts";
import type { BotTool } from "./tools.ts";
import { inStretch } from "./turns.ts";

/** So many are open for one goal at most. Whoever has more to ask has not decided what matters. */
const MOST = 12;
const MOST_CHOICES = 3;
/** Characters: of a question or of what is said beneath it, and of a choice or an answer. */
const LONG = 240, BRIEF = 60;

type Asked = { question?: string; meanwhile?: string; choices?: unknown[]; goal?: string; instead_of?: number };
export interface AskOptions {
	readonly lines: Lines;
	readonly now: () => number;
	readonly chief: string;
	/** Those that are open, and led by this chief. */
	readonly goals: () => readonly Goal[];
}

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const number = (description: string) => ({ type: "integer", description });
const one = (text: unknown, most: number): string => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, most);

/** What is open, in as few words as it takes to know each again. */
const list = (all: readonly Question[]): string => all.map((q) => `question ${q.id}, "${q.ask}"${q.choices.length ? ` (${q.choices.join(" / ")})` : ""}`).join("; ");
/** For whoever leads the goal. */
export const waitsFor = (all: readonly Question[]): string => all.length ? ` Put to the person and not answered yet: ${list(all)}.` : "";
/** Beside whatever the person says to the chief: an answer comes in any words, and often in passing. */
export const mayAnswer = (all: readonly Question[]): string => all.length ? `Open to them: ${list(all)}. If they answer one here, also in passing, close it now with close_question: its number, and their answer.` : "";

/** One asks, the other closes: with one tool for both each call had to say first which of the two it was. */
export function questionTools({ lines, now, chief, goals }: AskOptions): BotTool[] {
	const put = (q: Question): ToolResult => yes(`Question ${q.id} is put to them. Go on with all that does not depend on it: you are told when they answer.`);
	const known = (id: unknown): Question | undefined => { const q = lines.question(Number(id)); return q && goals().some((g) => g.id === q.goal) ? q : undefined; };
	const ask = defineTool<Asked>({
		name: "ask_person",
		description: "Put to the person what only they can decide or do, without stopping the work for a goal. They see it above your conversation and answer when they like, so go on with all that does not depend on it. Ask as soon as it comes up, each thing once. When no goal is open, ask in your answer instead.",
		parameters: {
			type: "object", required: ["question", "meanwhile"], additionalProperties: false,
			properties: {
				question: string("One sentence in their language, clear to somebody who has not followed the work."), meanwhile: string("In a sentence: what you suggest, and what you all do until they answer."),
				choices: { type: "array", items: { type: "string" }, maxItems: MOST_CHOICES, description: "Answers of a few words, when it is one of few. They can always answer in their own words." },
				goal: string("The goal it is for, when you are not told of one just now."), instead_of: number("Number of an open question that this one takes the place of."),
			},
		},
		idempotent: true,
		execute: async ({ question, meanwhile, choices, goal: named, instead_of: instead }, ctx) => {
			const step = inStretch(ctx.sessionId!, ctx.executionId!), had = lines.questionAt(step), open = goals(), old = instead === undefined ? undefined : known(instead), some = Array.isArray(choices) ? choices.map((c) => one(c, BRIEF)).filter(Boolean) : [];
			if (had) return put(had);
			const at = old?.goal ?? lines.next(chief)?.from.goal ?? (open.length === 1 ? open[0]!.id : undefined), goal = named === undefined ? open.find((g) => g.id === at) : goalCalled(open, named), words = one(question, LONG), note = one(meanwhile, LONG);
			if (!goal) return no(open.length ? `Say with goal which one it is for: ${open.map((g) => `goal ${g.code}, "${g.title}"`).join("; ")}.` : "No goal is open. Ask them in your answer.");
			if (!words || !note) return no("It needs the question, and what you do until they answer.");
			if (some.length > MOST_CHOICES) return no(`Give ${MOST_CHOICES} choices at most.`);
			if (instead !== undefined && !old) return no(`There is no question ${instead}.`);
			if (old && old.state !== "open") return no(`Question ${instead} is closed. If there is something else to ask, ask it without instead_of.`);
			if (!old && lines.questions(goal.id).length >= MOST) return no(`${MOST} are open already. Close what they need not answer any more, or decide this yourself and tell them.`);
			return put(lines.ask({ step, goal: goal.id, ask: words, note, choices: some, at: now(), instead: old?.id }));
		},
	});
	const close = defineTool<{ question?: number; answer?: string }>({
		name: "close_question",
		description: "Close a question that you put to the person: when they have answered it in the conversation, in any words and also in passing, or when it need not be answered any more. One that they answer where it stands closes by itself.",
		parameters: { type: "object", required: ["question"], additionalProperties: false, properties: { question: number("Its number."), answer: string("What they decided, in a few words. Leave it out only when it need not be answered any more.") } },
		idempotent: true,
		execute: async ({ question, answer }) => {
			const q = known(question), decided = one(answer, BRIEF), line = lines.next(chief);
			if (!q) return no(`There is no question ${question}.`);
			if (q.state !== "open") return yes(`Question ${q.id} is closed.`);
			if (!decided) { lines.withdraw(q.id); return yes(`Question ${q.id} is closed.`); }
			// Only what they have said closes it as answered. What answered another one, there, is the last it is looked for in.
			const theirs = line ? [line, ...lines.readIn(line.id)].filter((l) => l.news === null) : [], said = theirs.findLast((l) => l.question === null) ?? theirs.at(-1);
			if (!said) return no("They have said nothing here that answers it. If it need not be answered any more, close it without answer.");
			lines.settle(q.id, decided, said.id);
			return yes(`Question ${q.id} is closed. They see how you took it, and can take that back.`);
		},
	});
	// They ask, and do nothing. What needs their yes is still asked for with a card.
	return [ask, close].map((tool): BotTool => ({ tool, asks: () => false }));
}
