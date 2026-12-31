// A line and its steps in few words: beside its name, in a row of a list, and for whoever is not looking.
import type { PageBot, PageStep, PageTurn, Problem } from "../app/api.ts";
import { plain } from "./plain.ts";
import { t } from "./texts.ts";

/** The words of a text with marks, without the marks. */
export const bare = (text: string): string => plain(text.slice(0, 400).replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/^\s*(#+|[-*>]|\d+\.)\s+/gm, "").replace(/[*_`]{1,3}/g, "").replace(/\s+/g, " ").trim());

/** What was handed over, once it has ended. */
export const over = ({ said, receipt }: PageTurn): string => t.over[receipt!.fate === "done" ? "done" : "missed"](plain(receipt!.by.name), plain(said));

/** What its card asks for. */
export const wants = (turn: PageTurn): string => {
	const card = turn.steps.find((s) => s.card), place = plain(card?.site ?? card?.folder ?? card?.place ?? "");
	if (card?.first) return t.wantsIn(plain(String(card.input["service"])));
	if (card?.leads !== undefined) return t.wantsTeam(plain(card.leads));
	return card ? (t.wants[card.folder ? "open_folder" : card.tool] ?? t.wantsElse)(card.isPublic ? t.isPublic(place) : place) : "";
};

/** The card in this conversation, when there is just one. `chat`: in the team chat. */
export function onlyCard(bots: readonly PageBot[], chat = false): string | undefined {
	const cards = bots.flatMap(({ turns, works }) => [...turns.flatMap((x) => !chat || x.chat ? x.steps.flatMap((s) => s.card ?? []) : []), ...works.flatMap((w) => !chat || w.chat ? w.asks.map(() => undefined) : [])]);
	return cards.length === 1 ? cards[0] : undefined;
}

/** A value a tool was given, as it can be shown. */
export const str = (v: unknown): string => typeof v === "string" ? plain(v) : v === undefined ? "" : JSON.stringify(v);

/** What of an app was tested: the tests that were named, or the file with all of them. */
const tested = (tests: unknown): unknown => { const { only, file } = (tests ?? {}) as { only?: unknown; file?: unknown }; return Array.isArray(only) && only.length ? only.join(", ") : typeof file === "string" ? file.split("/").at(-1) : undefined; };
const small = (words: string): string => words[0]!.toLowerCase() + words.slice(1);
const NAMED = new Set(["hand_over", "begin_goal", "end_goal", "ask_person", "close_question", "stop_task", "recall", "remember", "forget"]);
/** One step in one line. `waits`: the person is asked about another one first. `short`: a file by its name, a page by its site. `asked`: only what it was to do. */
export function says({ tool, input, state, unanswered, instead, place, site, memory, concerns }: PageStep, { waits = false, short = false, asked = false } = {}): string {
	const words = t.did[tool === "close_question" ? input["answer"] ? "settle_question" : "drop_question" : tool === "stop_task" && place === undefined ? "stop_all" : tool], [done, todo, doing] = words ?? t.did["use_tool"]!;
	const all = place === undefined ? str(memory?.added ?? memory?.removed ?? input["quote"] ?? concerns ?? input["query"] ?? input["command"] ?? tested(input["tests"])).split("\n")[0]! : plain(place), brief = !short ? all : (tool === "run" || tool === "xcode") && input["command"] !== undefined ? called(str(input["command"])) : site !== undefined ? plain(site) : /^((read|write|edit)_file|try_page)$/.test(tool) ? all.split("/").findLast(Boolean) ?? all : all;
	const kept = short ? cut(brief, BRIEF - wide(doing) - 1) : brief, what = !words ? tool : NAMED.has(tool) && kept ? `\u201c${kept}\u201d` : kept;
	const said = (words: string): string => `${words} ${what}`.trimEnd();
	if (asked) return said(todo);
	return state === "done" ? said(done) : state === "running" && !waits ? said(doing) : t.step[state === "running" ? "next" : unanswered ? "unanswered" : instead ? "instead" : state](said(small(todo)), said(small(doing)));
}

/** Only on the way to an answer: it changed nothing of the person's, and nobody has to know of it to understand the answer. What
 *  they are asked stands with the goal. */
const LOOKS = new Set(["read_file", "open_folder", "run", "xcode", "read_page", "recall", "search_web", "reach", "helper", "use_tool", "try_page", "see_service", "read_skill", "ask_person", "close_question"]), isOnTheWay = (s: PageStep): boolean => LOOKS.has(s.tool) && !s.changes || s.tool === "use_service" && !s.agreed;
/** The steps that belong into the conversation: what asks the person, what has come of the work, what nobody knows the end of, and
 *  where a card stood that they wrote something to. */
export const isTold = (s: PageStep): boolean => !!(s.card || s.memory || s.ended || s.instead) || s.state === "unknown" || s.state === "done" && !isOnTheWay(s);

/** More than a word on the way: this may be the answer itself. In bytes, for one letter can be a whole word. */
export const isLong = (text: string): boolean => /\n\s*\S/.test(text) || new TextEncoder().encode(text).length > 160;
const FILES = new Set(["write_file", "edit_file"]);
/** What was said before a step stays with it. Before one that is only on the way, or a file, it stays when there is much of it:
 *  some give their answer first, and look something up or write it down after that. A card says itself what it is for. */
export const staysBefore = (s: PageStep): boolean => !!s.before && (isLong(s.before) || !isOnTheWay(s) && !s.changes && !FILES.has(s.tool));

/** So wide is the line that says what it is at: four or five words, or ten characters of Chinese, which are wider. */
const BRIEF = 32;
const wide = (s: string): number => [...s].reduce((n, c) => n + (c > "\u2e7f" ? 3.2 : 1), 0);
/** What was given to a step, cut where a word ends. */
function cut(s: string, most: number): string {
	if (wide(s) <= most) return s;
	const kept: string[] = [];
	let n = 1;
	for (const c of s) { n += wide(c); if (n > most) break; kept.push(c); }
	const text = kept.join(""), word = text.lastIndexOf(" ");
	return `${(word > text.length / 3 ? text.slice(0, word) : text).trimEnd()}\u2026`;
}
/** Of these a command is not told by what it runs. */
const BY_THE_WAY = /^(cd|export|set|source|echo|mkdir|sleep|true|for|while|if|done|fi|\(|#.*)$/;
/** Of a command, the program and what it is told to do: "npm test" of "cd ~/games && CI=1 npm test -- --run". */
export function called(command: string): string {
	const all = command.split(/&&|\|\||[;|\n]/).map((c) => c.trim().replace(/^(?:(?:do|then|else|\w+=\S*)\s+)+/, "").split(/\s+/)), [program = "", ...told] = all.find(([w]) => w && !BY_THE_WAY.test(w)) ?? all[0]!;
	const last = (w: string): string => w.replace(/^["']|["']$/g, "").split("/").findLast(Boolean) ?? w, what = told[0] === "run" ? told.slice(0, 2) : told.slice(0, 1);
	return [last(program), ...what.filter((w) => /^[\w@~./][^=<>$*"']*$/.test(w)).map(last)].join(" ");
}

/** Said before this step, but to the person, who had put in a word. */
export const isAnswer = ({ meanwhile }: PageTurn, s: PageStep): boolean => !!meanwhile?.some((m) => m.answer === s.id);

/** What it is at, in a few words. Its own, when it has said so in this answer and can be that brief: the first of a long sentence will do. */
export function doing(turn: PageTurn): string {
	const { steps, reply, trying } = turn, now = steps.slice(Math.max(0, steps.findLastIndex((s) => !s.with))), said = now[0] && !isAnswer(turn, now[0]) ? now[0].before : undefined;
	if (trying) return t.trying;
	if (isLong(reply)) return t.writing;
	// After a card they wrote something to, it reads that: it is no more at what it had asked for.
	if (!now.length || now.some((s) => s.instead) && !now.some((s) => s.state === "running")) return t.thinking;
	const own = said && !isLong(said) ? bare(said).split(/[.,;:!?\u2026](?:\s|$)|[\uff0c\u3002\uff1b\uff1a\uff01\uff1f]/)[0]!.trim() : "";
	return own && wide(own) <= BRIEF ? own : says({ ...(now.find((s) => s.state === "running") ?? now.at(-1)!), state: "running" }, { short: true });
}

/** Why something could not go on, where there are words for it. */
export const whyNot = ({ code, by = t.program }: Problem): string | undefined => t.problemBy[code]?.(by) ?? t.problem[code];
