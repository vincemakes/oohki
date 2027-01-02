// What the person is called for when they are not looking: something waits for them, or what they waited for has ended.
import type { PageBot, PageGoal, PageTurn } from "../app/api.ts";
import { plain } from "../web/plain.ts";
import { bare, wants, whyNot } from "../web/said.ts";
import { t } from "../web/texts.ts";

/** `waits`: nothing goes on there until they have answered. */
export interface Call { readonly id: string; readonly bot: string; readonly line?: number; readonly title: string; readonly body: string; readonly waits: boolean }

const UNDER_WAY = new Set<PageTurn["state"]>(["queued", "working", "waiting"]);
const MOST = 160;
const isStuck = ({ state, again }: { readonly state: string; readonly again?: number | undefined }): boolean => state === "failed" && again === undefined;

/** Everything that waits for them now: a yes, and a goal for which nothing goes on without them, as its own line says. */
export function waiting(bots: readonly PageBot[], goals: readonly PageGoal[]): Call[] {
	const open = goals.filter((g) => g.state === "open"), stuck = new Set(open.flatMap((g) => [g.chief, ...g.tasks.filter(isStuck).map((x) => x.bot)]));
	return bots.flatMap(({ id: bot, name, turns, works }) => {
		const title = plain(name), failed = stuck.has(bot) ? turns.findLast((x) => isStuck({ state: x.state, again: x.problem?.again })) : undefined, last = turns.findLast((x) => !UNDER_WAY.has(x.state));
		return [
			...turns.flatMap((turn): Call[] => {
				const card = turn.state === "waiting" ? turn.steps.find((s) => s.card)?.card : undefined;
				return card ? [{ id: card, bot, line: turn.id, title, body: wants(turn), waits: true }] : [];
			}),
			...works.flatMap((w) => w.asks.map((a): Call => ({ id: `${w.id} ${a.id}`, bot, title, body: `${t.work.wants(w.by)}. ${t.work.forWork(plain(w.title))}`, waits: true }))),
			...(failed ? [{ id: `stuck ${failed.id}`, bot, line: failed.id, title, body: endOf(failed) ?? t.states.failed, waits: true }] : []),
			// What its chief said last tells why it rests.
			...open.filter((g) => g.chief === bot && g.rests && !g.aside).map((g): Call => ({ id: `rests ${g.id}`, bot, ...(last ? { line: last.id } : {}), title, body: (last && endOf(last)) ?? t.desktop.rests(plain(g.title)), waits: true })),
		];
	});
}

/** What is new since: each is told once. */
export function calls(before: readonly PageBot[], now: readonly PageBot[], had: readonly PageGoal[] = [], goals: readonly PageGoal[] = []): Call[] {
	const known = new Set(waiting(before, had).map((c) => c.id)), waits = waiting(now, goals).filter((c) => !known.has(c.id)), told = new Set(waits.map((c) => c.line));
	return [...waits, ...now.flatMap(({ id: bot, name, turns }) => {
		const its = before.find((b) => b.id === bot), last = its?.turns.at(-1)?.id ?? -1;
		return turns.flatMap((turn): Call[] => {
			const was = its?.turns.find((x) => x.id === turn.id), body = its && !told.has(turn.id) && (was ? UNDER_WAY.has(was.state) : turn.id > last) ? endOf(turn) : undefined;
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
