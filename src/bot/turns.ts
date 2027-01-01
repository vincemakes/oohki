// One line of the chat with everything that happened for it, read from kiso's log. Nothing here is stored: the page, the
// next stretch's prompt and recall all see the conversation through this one reading.
import type { Event, ToolContext } from "@vincemakes/kiso-core";
import type { Line, Problem } from "./lines.ts";

export interface Step {
	/** Its place in the log. */
	readonly id: number;
	readonly tool: string;
	readonly input: Readonly<Record<string, unknown>>;
	/** `refused`: the person said no. `stopped`: not done, or not to its end: the run ended first. `unknown`: Oohki went down in
	 *  the middle of it and cannot tell whether it happened. */
	readonly state: "running" | "waiting" | "done" | "failed" | "refused" | "stopped" | "unknown";
	readonly result?: string;
	/** What to answer with, while `waiting`. This and `execution` name the stretch too: kiso counts both anew in every session. */
	readonly card?: string;
	readonly execution?: string;
	/** The person said yes to it. */
	readonly agreed?: true;
	/** `refused` because they did not answer. */
	readonly unanswered?: true;
	/** `refused` because they wrote something instead of answering. */
	readonly instead?: true;
	/** What the Bot said on its way to this step. */
	readonly before?: string;
	/** Asked for in the same answer as the step before it. */
	readonly with?: true;
}

export interface Turn {
	readonly id: number;
	readonly at: number;
	readonly said: string;
	/** The names of the pictures the person sent with it, and of other files. */
	readonly pictures?: readonly string[];
	/** The question they answered with it. */
	readonly question?: string;
	/** The pictures and videos the Bot shows in what it said. Known when it is done. */
	readonly shows?: readonly Shown[];
	/** Set when Oohki said it and not the person: the name of what happened. */
	readonly news?: string;
	/** `queued`: waits for the lines before it. `waiting`: waits for the person. `stopped`: by the person. `limit`: ended before it was finished. */
	readonly state: "queued" | "working" | "waiting" | "failed" | "done" | "stopped" | "limit";
	readonly steps: readonly Step[];
	readonly reply: string;
	readonly problem?: Problem;
	/** Why the model is being asked again just now. */
	readonly trying?: string;
	/** What the person said meanwhile and the Bot has read before it went on; `steps`: after so many of them. */
	readonly meanwhile?: readonly Meanwhile[];
	/** Of one that is `queued`: it is read as soon as the step is done that the Bot is at. */
	readonly soon?: true;
	/** This was read while the Bot was at that line. All but the words is of that one. */
	readonly readIn?: number;
}
export interface Meanwhile {
	readonly line: number; readonly said: string; readonly steps: number;
	/** The step before which the Bot first said something after it: that is for them, and seen at once. Without it, it is the reply that answers. */
	readonly answer?: number;
}

/** `said`: the file as it is written there. `name`: under which it is kept as it was then. */
export interface Shown { readonly said: string; readonly name: string }
/** How a Bot shows something: ![what it is](the file). In code that is an example and nothing to be shown. */
const SHOW = /```[^]*?(?:```|$)|`[^`\n]+`|!\[([^\]\n]*)\]\((?:<([^>\n]+)>|([^()\s]+))(?:\s+"[^"\n]*")?\)/g;
/** A text without what `is` a picture there, and those by themselves. */
export function apart(text: string, is: (said: string) => boolean): { readonly words: string; readonly shown: readonly { readonly said: string; readonly what: string }[] } {
	const shown: { said: string; what: string }[] = [];
	return { words: text.replace(SHOW, (all: string, what?: string, a?: string, b?: string) => { const said = a ?? b; if (said === undefined || !is(said)) return all; shown.push({ said, what: what! }); return ""; }).trim(), shown };
}

/** What a line says in which nothing was typed: the names of the files that came with it, or that there was a picture. */
export const unsaid = (files: readonly string[]): string => files.map((f) => f.slice(f.lastIndexOf("/") + 1)).join(", ") || "(a picture)";

/** What a line is brought with while the Bot is at another: the words as they are, and under them which line it is. By that it
 *  is known in the log, which alone says whether it was read. `where`: said to it alone, or in the team chat; `news`: what else was said there. */
export const bring = (line: Line, at: string, where = "", news = ""): { readonly type: "text"; readonly text: string }[] => [line.text, `\n\n(From Oohki: line ${line.id}, said ${where}at ${at}, while you were at work. They wait for a word from you: begin your next message with one or two short sentences to them about it, which they see at once. In that same message go on with the work, with this taken in. Your last answer is for this as well.${news && `\n${news}`})\n\n`].map((text) => ({ type: "text", text }));
/** What the person said to another Bot, as who directs that one is brought it. */
export const passOn = (line: number, told: string): ReturnType<typeof bring> => [told, `\n\n(From Oohki: line ${line}, passed on to you. Go on with your work, with this taken in.)\n\n`].map((text) => ({ type: "text", text }));
/** Several that came together are one after the other, two parts each, pictures aside. What a person types is never at the place of the second.
 *  `passed`: it was said to another Bot. */
export function brought(content: unknown): { readonly line: number; readonly said: string; readonly passed?: true }[] {
	if (!Array.isArray(content)) return [];
	const parts = content.filter((b: { type?: string }) => b.type !== "image").map((b: { text?: string }) => b.text ?? ""), all = parts.flatMap((p, i) => { const [, line, how] = i % 2 ? /^\n\n\(From Oohki: line (\d+), (said|passed on) /.exec(p) ?? [] : []; return line === undefined ? [] : [{ line: Number(line), said: parts[i - 1]!, ...(how === "said" ? {} : { passed: true as const }) }]; });
	return all.length * 2 === parts.length ? all : [];
}

export const textIn = (content: unknown): string => typeof content === "string" ? content
	: Array.isArray(content) ? content.map((b: { text?: string }) => b.text ?? "").join("") : "";

/** The answer to a card when nobody gives one. */
export const NOT_THERE = "The person did not answer. Go on without it or another way, and say at the end what you need from them.";
export const GONE = "Oohki has no such tool any more, so nothing was done. Go on another way, or tell the person what is missing.";
/** And when they write something instead, which comes right behind it. */
export const INSTEAD = "This was not done. They wrote instead of pressing a button: read that first, and answer it. What they decided in it holds. Ask for this again only if it is still needed.";
/** What a card that closed without a no of theirs leaves of its step, by the reason. */
export const CLOSED: Readonly<Record<string, Partial<Step>>> = { [NOT_THERE]: { unanswered: true }, [GONE]: { state: "failed" }, [INSTEAD]: { instead: true } };

/** What a tool answers with when it is cut off by a stop. */
export const CUT_OFF = "Stopped.";
/** What comes of it; or `cut`, when the person has said stop and it has not ended by itself in the `ms` after that. It may go on, but nobody waits for it. */
export function orCut<T>(what: Promise<T>, signal: ToolContext["signal"] | undefined, ms: number, cut: () => T): Promise<T> {
	return new Promise((yes, no) => {
		let late: NodeJS.Timeout | undefined;
		const stop = (): void => { late = setTimeout(() => { try { yes(cut()); } catch (e) { no(e); } }, ms); };
		if (signal?.aborted) stop(); else signal?.addEventListener("abort", stop, { once: true });
		void what.then(yes, no).finally(() => { clearTimeout(late); signal?.removeEventListener("abort", stop); });
	});
}

export const inStretch = (session: string, id: string): string => `${session}/${id}`;

export type Outcome = Extract<Event, { type: "terminal" }>["outcome"];

/** How the last run in these events ended, or null when it has not. */
export function outcomeOf(events: readonly Event[]): Outcome | null {
	const last = events.findLast((e) => e.type === "terminal" || e.type === "user_input");
	return last?.type === "terminal" ? last.outcome : null;
}

/** `events`: the part of the log that belongs to this line. */
export function readTurn(line: Line, events: readonly Event[]): Turn {
	type Open = { -readonly [K in keyof Step]: Step[K] };
	const list: Open[] = [], full = (id: string): string => inStretch(line.session!, id);
	/** By the model's own id for a call. Some services begin at the same one in every answer: the newest is meant. */
	const steps = new Map<string, Open>();
	const meanwhile: Meanwhile[] = [], answered: string[] = [];
	let text = "", outcome: Outcome | null = null, sameAnswer = false;
	for (const e of events) {
		switch (e.type) {
			case "user_input": {
				const more = brought(e.content);
				meanwhile.push(...more.filter((m) => !m.passed).map((m) => ({ ...m, steps: list.length })));
				// It had answered already when this came.
				if (more.length && text.trim()) answered.push(text.trim());
				text = ""; outcome = null; sameAnswer = false;
				break;
			}
			case "text_delta": text += e.text; break;
			case "text_end": text += "\n\n"; break;
			// What was streamed before a connection broke is sent again by the next attempt.
			case "model_output_abandoned": text = ""; break;
			case "tool_call_end": {
				const before = text.trim(); text = "";
				const step: Open = { id: e.seq, tool: e.name, input: e.input ?? {}, state: "running", ...(before ? { before } : {}), ...(sameAnswer ? { with: true } : {}) };
				list.push(step); steps.set(e.callId, step); sameAnswer = true;
				break;
			}
			case "permission_requested": { const s = steps.get(e.callId); if (s) { s.state = "waiting"; s.card = full(e.decisionId); } break; }
			case "permission_decided": { const s = list.find((x) => x.card === full(e.decisionId)); if (s) { Object.assign(s, e.decision === "approved" ? { state: "running", agreed: true } : { state: "refused", ...CLOSED[e.reason ?? ""] }); delete s.card; } break; }
			case "permission_expired": { const s = list.find((x) => x.card === full(e.decisionId)); if (s) { s.state = "stopped"; delete s.card; } break; }
			case "tool_execution_started": { const s = steps.get(e.callId); if (s) s.execution = full(e.executionId); break; }
			case "tool_execution_resolved": { const s = steps.get(e.callId); if (s) s.state = e.resolution === "abandoned" ? "unknown" : "done"; break; }
			case "tool_result": {
				const s = steps.get(e.callId);
				sameAnswer = false;
				if (!s) break;
				s.result = textIn(e.content);
				if (s.state === "waiting") { s.state = "stopped"; delete s.card; }
				else if (s.state === "running") s.state = !e.isError ? "done" : s.result.split("\n")[0] === CUT_OFF ? "stopped" : "failed";
				break;
			}
			case "terminal": outcome = e.outcome; break;
			default: break;
		}
	}
	for (const [i, m] of meanwhile.entries()) {
		const said = list.slice(m.steps, meanwhile.find((x) => x.steps > m.steps)?.steps).find((s) => s.before);
		if (said) meanwhile[i] = { ...m, answer: said.id };
	}
	// A run that ended asks nothing any more, whatever it had open.
	if (outcome || line.state === "stopped") for (const s of list) if (s.state === "running" || s.state === "waiting") { s.state = "stopped"; delete s.card; }
	const state: Turn["state"] = line.state === "queued" || line.state === "failed" ? line.state
		: line.state === "working" ? (list.some((s) => s.state === "waiting") ? "waiting" : "working")
		: line.state === "stopped" || outcome?.kind === "aborted" ? "stopped" : outcome?.kind === "completed" || line.session === null ? "done" : "limit";
	return { id: line.id, at: line.at, said: line.text, ...(line.pictures.length ? { pictures: line.pictures } : {}), ...(line.shows.length ? { shows: line.shows } : {}), ...(line.question === null ? {} : { question: line.question }), ...(line.news === null ? {} : { news: line.news }), state, steps: list, reply: [...answered, text.trim()].filter(Boolean).join("\n\n"), ...(meanwhile.length ? { meanwhile } : {}), ...(line.problem ? { problem: line.problem } : {}) };
}
