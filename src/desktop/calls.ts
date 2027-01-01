// What the person is called for when they are not looking: something waits for their yes, or what they waited for has ended.
import type { PageBot, PageTurn } from "../app/api.ts";
import { plain } from "../web/plain.ts";
import { bare, wants, whyNot } from "../web/said.ts";
import { t } from "../web/texts.ts";

/** `waits`: nothing goes on there until they have answered. */
export interface Call { readonly id: string; readonly bot: string; readonly line?: number; readonly title: string; readonly body: string; readonly waits: boolean }

const UNDER_WAY = new Set<PageTurn["state"]>(["queued", "working", "waiting"]);
const MOST = 160;

/** Everything that waits for them now. */
export const waiting = (bots: readonly PageBot[]): Call[] => bots.flatMap(({ id: bot, name, turns, works }) => [
	...turns.flatMap((turn): Call[] => {
		const card = turn.state === "waiting" ? turn.steps.find((s) => s.card)?.card : undefined;
		return card ? [{ id: card, bot, line: turn.id, title: plain(name), body: wants(turn), waits: true }] : [];
	}),
	...works.flatMap((w) => w.asks.map((a): Call => ({ id: `${w.id} ${a.id}`, bot, title: plain(name), body: `${t.work.wants(w.by)}. ${t.work.forWork(plain(w.title))}`, waits: true }))),
]);

/** What is new since: each is told once. */
export function calls(before: readonly PageBot[], now: readonly PageBot[]): Call[] {
	const known = new Set(waiting(before).map((c) => c.id));
	return [...waiting(now).filter((c) => !known.has(c.id)), ...now.flatMap(({ id: bot, name, turns }) => {
		const had = before.find((b) => b.id === bot), last = had?.turns.at(-1)?.id ?? -1;
		return turns.flatMap((turn): Call[] => {
			const was = had?.turns.find((x) => x.id === turn.id), body = had && (was ? UNDER_WAY.has(was.state) : turn.id > last) ? endOf(turn) : undefined;
			return body === undefined ? [] : [{ id: `end ${turn.id}`, bot, line: turn.id, title: plain(name), body, waits: false }];
		});
	})];
}

/** Undefined when there is nothing to call for: it goes on, they ended it themselves, or its end is still to come. */
function endOf({ state, steps, reply, problem, work, given, receipt, timed, byItself, last, meanwhile }: PageTurn): string | undefined {
	// Whoever has done what was handed over has called already.
	if (UNDER_WAY.has(state) || state === "stopped" || receipt) return undefined;
	if (work) return work.state === "done" ? t.desktop.done(plain(work.by), plain(work.title), (work.changed?.files.length ?? 0) + (work.changed?.more ?? 0)) : work.state === "failed" ? t.desktop.failed(plain(work.by), plain(work.title)) : undefined;
	if (state === "failed") return problem?.again !== undefined ? undefined : problem ? whyNot(problem) ?? t.problemElse : t.states.failed;
	// Another Bot waits for this and not the person, unless they have put in a word.
	if (given && !meanwhile) return undefined;
	// What it has to ask them it asked before.
	if (byItself === "alone" && !last && !meanwhile) return undefined;
	if (state === "limit") return t.states.limit;
	// By its task there was nothing to tell them.
	if (timed?.quiet) return undefined;
	// Handed over, or given to another: that has an end of its own.
	if (steps.some((s) => (s.tool === "hand_over" || s.tool === "give_task") && s.state === "done")) return undefined;
	const said = bare(reply);
	return said.length > MOST ? `${said.slice(0, said.lastIndexOf(" ", MOST) > MOST / 2 ? said.lastIndexOf(" ", MOST) : MOST)}\u2026` : said || t.states.done;
}
