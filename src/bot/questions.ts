// What a chief wants to know of the person and goes on without. It is written down once, with what is done until it is
// answered, and closed once: by their answer, by the chief when they have said it in passing, or because nobody needs it any more.
import { defineTool, type ToolResult } from "@vincemakes/kiso-core";
import type { Goal, Lines, Question } from "./lines.ts";
import type { BotTool } from "./tools.ts";
import { inStretch } from "./turns.ts";

/** So many are open for one goal at most. Whoever has more to ask has not decided what matters. */
const MOST = 12;
const MOST_CHOICES = 3;
/** Characters: of a question or of what is said beneath it, and of a choice or an answer. */
const LONG = 240, BRIEF = 60;

type Given = { question?: string; meanwhile?: string; choices?: unknown[]; goal?: number; number?: number; answer?: string; withdraw?: boolean };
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
const one = (text: unknown, most: number): string => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, most);

/** What is open, in as few words as it takes to know each again. */
const list = (all: readonly Question[]): string => all.map((q) => `question ${q.id}, "${q.ask}"${q.choices.length ? ` (${q.choices.join(" / ")})` : ""}`).join("; ");
/** For whoever leads the goal. */
export const waitsFor = (all: readonly Question[]): string => all.length ? ` Put to the person and not answered yet: ${list(all)}.` : "";
/** Beside whatever the person says to the chief: an answer comes in any words, and often in passing. */
export const mayAnswer = (all: readonly Question[]): string => all.length ? `Open to them: ${list(all)}. If they answer one here, also in passing, close it now with ask_person: its number, and their answer.` : "";

export function askPerson({ lines, now, chief, goals }: AskOptions): BotTool {
	const asked = (q: Question): ToolResult => yes(`Question ${q.id} is put to them. Go on with all that does not depend on it: you are told when they answer.`);
	return {
		tool: defineTool<Given>({
			name: "ask_person",
			description: "Put to the person what only they can decide or do, without stopping the work for a goal. They see it above your conversation and answer when they like. Ask as soon as it comes up, each thing once. With number you change one that is open, giving only what is to be different, or close it.",
			parameters: {
				type: "object", additionalProperties: false,
				properties: {
					question: string("One sentence in their language, clear to somebody who has not followed the work."), meanwhile: string("In a sentence: what you suggest, and what you all do until they answer."),
					choices: { type: "array", items: { type: "string" }, description: `Up to ${MOST_CHOICES} answers of a few words, when it is one of few. They can always answer in their own words.` },
					goal: { type: "integer", description: "The goal it is for, when you are not told of one just now." },
					number: { type: "integer", description: "Of one that is open." }, answer: string("With number: what they have answered, in a few words. That closes it."), withdraw: { type: "boolean", description: "With number: it need not be answered any more." },
				},
			},
			idempotent: true,
			execute: async ({ question, meanwhile, choices, goal: named, number, answer, withdraw }, ctx) => {
				const line = lines.next(chief), open = goals(), some = Array.isArray(choices) ? choices.map((c) => one(c, BRIEF)).filter(Boolean) : undefined;
				if (some && some.length > MOST_CHOICES) return no(`Give ${MOST_CHOICES} choices at most.`);
				if (number === undefined) {
					const step = inStretch(ctx.sessionId!, ctx.executionId!), had = lines.questionAt(step);
					if (had) return asked(had);
					const id = named ?? line?.from.goal ?? (open.length === 1 ? open[0]!.id : undefined), goal = open.find((g) => g.id === id), ask = one(question, LONG), note = one(meanwhile, LONG);
					if (!goal) return no(open.length ? `Say with goal which one it is for: ${open.map((g) => `goal ${g.id}, "${g.title}"`).join("; ")}.` : "No goal is open. Ask them in your answer.");
					if (!ask || !note) return no("It needs the question, and what you do until they answer.");
					if (lines.questions(goal.id).length >= MOST) return no(`${MOST} are open already. Withdraw what they need not answer any more, or decide this yourself and tell them.`);
					return asked(lines.ask({ step, goal: goal.id, ask, note, choices: some ?? [], at: now() }));
				}
				const q = lines.question(number), done = yes(`Question ${number} is closed.`);
				if (!q || !open.some((g) => g.id === q.goal)) return no(`There is no question ${number}.`);
				if (withdraw === true || one(answer, BRIEF)) {
					if (q.state !== "open") return done;
					if (withdraw === true) { lines.withdraw(number); return done; }
					// Only what they have said closes it as answered. What answered another one, there, is the last it is looked for in.
					const theirs = line ? [line, ...lines.readIn(line.id)].filter((l) => l.news === null) : [], said = theirs.findLast((l) => l.question === null) ?? theirs.at(-1);
					if (!said) return no("They have said nothing here that answers it. If it need not be answered any more, withdraw it.");
					lines.settle(number, one(answer, BRIEF), said.id);
					return yes(`Question ${number} is closed. They see how you took it, and can take that back.`);
				}
				if (q.state !== "open") return no(`Question ${number} is closed. If there is something else to ask, ask it anew.`);
				const ask = one(question, LONG) || q.ask, note = one(meanwhile, LONG) || q.note;
				lines.rewrite({ ...q, ask, note, choices: some ?? q.choices });
				return yes(`Question ${number} is now: "${ask}"`);
			},
		}),
		// It asks, and does nothing. What needs their yes is still asked for with a card.
		asks: () => false,
	};
}
