// What a Bot does at a set time: once on a day, every day, or on some days of the week. When it is time, that becomes a
// stored line like any other. So there is no second machine: the queue, what happens when Oohki goes down, the limits and
// the cards are those of every line. One clock looks for what is due; it is at rest while nothing is set.
import { defineTool } from "@vincemakes/kiso-core";
import { isLive, type Line, type Lines, type Schedule } from "./lines.ts";
import { clock, day } from "./prompt.ts";
import type { BotTool } from "./tools.ts";
import { inStretch, type Turn } from "./turns.ts";

const DAY = 86_400_000;
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type When = Pick<Schedule, "time" | "days" | "date" | "until">;

/** The clock on the wall there. */
const wall = (at: number, zone: string): string => new Intl.DateTimeFormat("sv-SE", { timeZone: zone, dateStyle: "short", timeStyle: "short" }).format(at);
/** When it is this time there on this day. When the clock is moved, a time may be there twice: the first is meant. Or not at all: then as much later as it was moved. */
export function at(date: string, time: string, zone: string): number {
	const meant = Date.parse(`${date}T${time}Z`), ahead = (x: number): number => Date.parse(`${wall(x, zone).replace(" ", "T")}Z`) - x;
	const [before, after] = [meant - ahead(meant - DAY), meant - ahead(meant + DAY)];
	return wall(before, zone) !== `${date} ${time}` && wall(after, zone) === `${date} ${time}` ? after : before;
}
const isDay = (date: string): boolean => { const d = Date.parse(`${date}T00:00Z`); return !Number.isNaN(d) && new Date(d).toISOString().slice(0, 10) === date; };
export const dayOf = (date: string): string => DAYS[(new Date(`${date}T00:00Z`).getUTCDay() + 6) % 7]!;
/** Every time after this one, the next first. */
export function* timesOf({ time, days, date, until }: When, from: number, zone: string): Generator<number> {
	if (date !== null) { const once = at(date, time, zone); if (once > from) yield once; return; }
	for (let d = Date.parse(`${day(from, zone)}T00:00Z`); ; d += DAY) {
		const date = new Date(d).toISOString().slice(0, 10), then = at(date, time, zone);
		if (until !== null && date > until) return;
		if (then > from && (!days.length || days.includes(dayOf(date)))) yield then;
	}
}

const WEEK = DAYS.slice(0, 5).join();
const inWords = ({ time, days, date, until }: When): string => date !== null ? `once, on ${date} at ${time}` : `${!days.length || days.length === DAYS.length ? "every day" : days.join() === WEEK ? "every weekday" : `every ${days.join(", ")}`} at ${time}${until === null ? "" : ` until ${until}`}`;

/** How often it is looked whether something is due. A timer that is set for tomorrow stands still while the Mac sleeps, and knows nothing of a clock that is moved. */
const LOOK = 60_000;
/** Later than this it is said that it is late. */
export const LATE = 5 * 60_000;
/** Characters of what came of it the last time, and how many times back that is looked for. */
const SAYS = 2_000, BACK = 10;
const LASTS = 5;
/** So many that nobody was asked about may wait for their day at once. */
const MOST_OWN = 3;
/** A run that has nothing to tell the person answers with this. */
const NOTHING = "NOTHING_NEW";
export const isNothing = (reply: string): boolean => new RegExp(`^\\W*${NOTHING}\\W*$`).test(reply);

/** Of the name of its line. `due`: null when the person wanted it then. `missed`: how many before it were not done. */
const parts = (news: string | null | undefined): { readonly id: number; readonly due: number | null; readonly missed: number } | undefined => {
	const [, id, now, due, missed] = /^time (\d+) (now )?(\d+)(?: (\d+))?$/.exec(news ?? "") ?? [];
	return id === undefined ? undefined : { id: Number(id), due: now ? null : Number(due), missed: Number(missed ?? 0) };
};

export interface Run { readonly line: number; readonly at: number; readonly state: Turn["state"]; readonly missed: number; readonly quiet: boolean }
/** One as it would be after a yes. `was`: the one that is changed. */
export interface Plan extends Pick<Schedule, "title" | "task" | "time" | "days" | "date" | "until" | "state"> { readonly was?: Schedule; readonly next: number }
type Given = { number?: number; title?: string; task?: string; time?: string; days?: string[]; date?: string; until?: string; state?: "on" | "paused" | "removed" };

export interface Hub {
	readonly lines: Lines;
	readonly now: () => number;
	readonly zone: string;
	readonly turn: (line: Line) => Turn;
	/** A line has come for this Bot. */
	readonly came: (line: Line) => void;
	/** Try again what could not go on. */
	readonly again: (bot: string) => void;
	/** One stands otherwise than before. */
	readonly changed: (schedule: Schedule) => void;
	readonly agreed: (session: string, call: string) => boolean;
}

const yes = (content: string) => ({ content, isError: false }), no = (content: string) => ({ content, isError: true, errorKind: "precondition" as const });
const one = (s: unknown, most: number): string => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const string = (description: string) => ({ type: "string", description });

export class Schedules {
	readonly #hub: Hub;
	#timer: NodeJS.Timeout | undefined;
	#closed = false;
	constructor(hub: Hub) { this.#hub = hub; }

	/** What it has now, oldest first. */
	of(bot: string): Schedule[] { return this.#hub.lines.schedules().filter((s) => s.bot === bot); }
	get(id: number): Schedule | undefined { return this.#hub.lines.schedule(id); }
	next(s: When, from = this.#hub.now()): number | undefined { return timesOf(s, from, this.#hub.zone).next().value ?? undefined; }
	/** The newest first. */
	runs(id: number, most = LASTS): Run[] {
		return this.#hub.lines.runsOf(id, most).map((l) => { const { state, reply } = this.#hub.turn(l); return { line: l.id, at: l.at, state, missed: parts(l.news)!.missed, quiet: isNothing(reply) }; });
	}
	/** What a line is a run of. */
	run(news: string | undefined): { readonly schedule: Schedule; readonly due: number | null; readonly missed: number } | undefined {
		const p = parts(news), schedule = p && this.get(p.id);
		return schedule && { ...p, schedule };
	}
	/** Where only the conversation counts, the task is not told again. */
	short(turn: Turn): Turn { const run = this.run(turn.news); return run ? { ...turn, said: `It was time for "${run.schedule.title}" (schedule ${run.schedule.id}).` } : turn; }

	// ---- the clock ----------------------------------------------------------------

	/** Begin what is due, and look again later. */
	look(): void {
		clearTimeout(this.#timer);
		if (this.#closed) return;
		const { lines, now: clockNow, zone, again, came } = this.#hub, now = clockNow();
		let soonest = Number.POSITIVE_INFINITY;
		for (const s of lines.schedules()) {
			if (s.state !== "on") continue;
			let due: number | undefined, missed = -1, next: number | undefined;
			for (const x of timesOf(s, s.upto, zone)) { if (x > now) { next = x; break; } due = x; missed++; }
			soonest = Math.min(soonest, next ?? now + LOOK);
			// One at a time. What could not go on is tried again now, and that is the run of this time.
			const last = lines.runsOf(s.id, 1)[0];
			if (due === undefined || last && isLive(last) && last.state !== "failed") continue;
			const done: Schedule = { ...s, upto: due, state: next === undefined ? "over" : "on" };
			if (last?.state === "failed") { lines.setSchedule(done); again(s.bot); continue; }
			// It was slept through, and the next is nearer: the same work is not done twice in a row.
			if (next !== undefined && now - due > next - now) continue;
			const line = lines.due(done, `time ${s.id} ${due} ${missed}`, this.#tell(s, due, missed), now);
			if (line) { came(line); this.#hub.changed(done); }
		}
		if (soonest !== Number.POSITIVE_INFINITY) this.#timer = setTimeout(() => this.look(), Math.min(LOOK, soonest - now)).unref();
	}
	close(): void { this.#closed = true; clearTimeout(this.#timer); }

	/** All that a run is told. It may be the first line of a stretch, so it is whole by itself. */
	#tell(s: Schedule, due: number | null, missed: number): string {
		const { lines, now, zone, turn } = this.#hub, late = due !== null && now() - due > LATE;
		const before = lines.runsOf(s.id, BACK).map(turn).find((t) => t.state === "done" && t.reply && !isNothing(t.reply));
		return [
			`(From Oohki, not from the person.) ${due === null ? `The person wants it done now: "${s.title}" (schedule ${s.id}, ${inWords(s)}).` : `It is time for "${s.title}" (schedule ${s.id}, ${inWords(s)}), as ${s.own ? "you set it yourself" : "the person agreed"}.`}${late ? ` It was due ${clock(due, zone)} and could not begin then: the computer slept, Oohki was closed, or the last run was still going on.` : ""}${missed ? ` ${missed} before it ${missed === 1 ? "was" : "were"} missed.` : ""}`,
			s.task,
			...(before ? [`What you answered the last time, on ${day(before.at, zone)}:\n${before.reply.length > SAYS ? `${before.reply.slice(0, SAYS)} [cut here]` : before.reply}`] : []),
			`The person may not be there. A call that needs their yes still waits for it. Say what you could not do. Your answer calls them; if by the task there is nothing to tell them this time, answer with ${NOTHING} and nothing else.`,
		].join("\n\n");
	}

	// ---- what the person does in the list --------------------------------------------

	/** Their own hand is the yes. False: there is none, it is at it already, or its day has passed. */
	do(bot: string, id: number, what: "run" | "on" | "pause" | "remove"): boolean {
		const { lines, now, came } = this.#hub, s = this.get(id);
		if (s?.bot !== bot || s.state === "over" || s.state === "removed") return false;
		if (what === "on" && this.next(s) === undefined) return false;
		if (what !== "run") { this.#set({ ...s, state: what === "on" ? "on" : what === "pause" ? "paused" : "removed", upto: now() }); lines.closeStretch(bot); return true; }
		const last = lines.runsOf(id, 1)[0];
		if (last && isLive(last)) return false;
		const line = lines.addNews(bot, `time ${id} now ${lines.number("time now")}`, this.#tell(s, null, 0), now());
		if (line) came(line);
		return !!line;
	}
	#set(s: Schedule): void { this.#hub.lines.setSchedule(s); this.#hub.changed(s); this.look(); }
	/** The Bot is let go. */
	leave(bot: string): void { for (const s of this.of(bot)) this.#set({ ...s, state: "removed" }); }

	/** One that a step has set by itself, and when that is. */
	setIn(step: string): { readonly schedule: Schedule; readonly at: number } | undefined { const s = this.#hub.lines.setIn(step); return s?.own && s.date !== null ? { schedule: s, at: at(s.date, s.time, this.#hub.zone) } : undefined; }
	/** What a Bot is to do as the person has read it: an address in it is theirs. Also of one that is over with the run it is at. */
	agreedTo(bot: string): string[] {
		const { lines } = this.#hub, line = lines.next(bot), run = line && lines.timedBy(line);
		return [...this.of(bot), ...(run?.bot === bot ? [run] : [])].filter((s) => !s.own).map((s) => s.task);
	}

	// ---- what a Bot is told and can do -------------------------------------------------

	/** For the beginning of a stretch. */
	told(bot: string): string | undefined {
		const all = this.of(bot);
		return all.length ? `What you do on a schedule; you are told when it is time:\n${all.map((s) => `${s.id}. "${s.title}", ${this.#stands(s)}`).join("\n")}` : undefined;
	}
	#stands(s: Schedule): string { const next = this.next(s); return `${inWords(s)}${s.state === "on" ? next === undefined ? "" : `. Next: ${clock(next, this.#hub.zone)}.` : `, ${s.state}.`}`; }

	/** Why it cannot be like this, or what a yes would be to. */
	plan(bot: string, { number, title, task, time, days, date, until, state }: Given): Plan | string {
		const { now, zone } = this.#hub, was = number === undefined ? undefined : this.get(number);
		if (number !== undefined && (was?.bot !== bot || was.state === "removed")) return `There is no schedule ${number}.`;
		const called = title === undefined && was ? was.title : one(title, 80), what = task === undefined && was ? was.task : String(task ?? "").trim();
		if (!called || !what) return "It needs a title and a task.";
		const [, hours = "", minutes = ""] = /^(\d{1,2}):(\d\d)$/.exec(time?.trim() ?? was?.time ?? "") ?? [];
		if (!minutes || Number(hours) > 23 || Number(minutes) > 59) return "Say at what time, as HH:MM.";
		if (date && (days?.length || until)) return "Either a date, for once, or days of the week and a last day, not both.";
		const on = date || (days || until ? null : was?.date ?? null), last = on !== null ? null : until === undefined ? was?.until ?? null : until || null, never = [on, last].find((d) => d !== null && !isDay(d));
		if (never) return `There is no such day: ${never}. Write it as YYYY-MM-DD.`;
		const wanted = { title: called, task: what, time: `${hours.padStart(2, "0")}:${minutes}`, days: on === null ? DAYS.filter((d) => (days ?? was?.days ?? []).includes(d)) : [], date: on, until: last }, next = this.next(wanted);
		if (next === undefined) return `${last === null ? "That has passed" : `There is no such time any more until ${last}`}: it is ${clock(now(), zone)} now.`;
		return { ...wanted, state: state === "on" || !was || was.state === "over" ? "on" : was.state, next, ...(was ? { was } : {}) };
	}
	/** Whether it may set this by itself: once, a few at a time, and only where its answer is for the person. What comes of such a
	 *  one, by whatever hands, does not set the next, or it would never end. `step`: one that is done again has set it already. */
	#isFree(bot: string, { date, was }: Plan, step?: string): boolean {
		const { lines } = this.#hub, line = lines.next(bot)!;
		return date !== null && was?.own !== false && lines.isAnswer(line) && !lines.timedBy(line)?.own && this.of(bot).filter((s) => s.own && s.id !== was?.id && s.step !== step).length < MOST_OWN;
	}
	/** Whole, with what came of it lately. */
	#show(s: Schedule): string {
		const { zone } = this.#hub, runs = this.runs(s.id);
		return `Schedule ${s.id}, "${s.title}": ${this.#stands(s)}\nThe task:\n${s.task}\n${runs.length ? `Its last runs:\n${runs.map((r) => `${clock(r.at, zone)}: ${r.quiet ? "done, nothing to tell" : r.state} (line ${r.line})${r.missed ? `, ${r.missed} before it missed` : ""}`).join("\n")}` : "It has not run yet."}`;
	}

	tool(bot: string): BotTool {
		const { lines, now, agreed } = this.#hub, only = (g: Given): boolean => Object.entries(g).every(([k, v]) => k === "number" || v === undefined), off = (g: Given): boolean => g.state === "paused" || g.state === "removed";
		return {
			tool: defineTool<Given>({
				name: "schedule",
				description: "Something you are to do later by yourself: once on a date, every day, or on some days of the week. You are told when it is due. Once needs no yes: they see it and can take it off. For the rest they get a card. With number you change one, giving only what is to be different; number alone shows it whole with its last runs.",
				parameters: {
					type: "object", additionalProperties: false,
					properties: {
						number: { type: "integer", description: "Of one there is." }, title: string("A few words of the person's language."),
						task: string("What to do each time, with every condition they set, and when they want to hear of it. You will not see this conversation then."),
						time: string("HH:MM on their clock."), days: { type: "array", items: { type: "string", enum: [...DAYS] }, description: "Every day if left out." }, date: string("YYYY-MM-DD, for once."),
						until: string("YYYY-MM-DD, its last day; empty for one that goes on."),
						state: { type: "string", enum: ["on", "paused", "removed"] },
					},
				},
				idempotent: true,
				execute: async (given, ctx) => {
					const s = given.number === undefined ? undefined : this.get(given.number);
					if (s?.bot === bot && s.state !== "removed" && only(given)) return yes(this.#show(s));
					if (s?.bot === bot && off(given)) { this.#set({ ...s, state: given.state! }); return yes(`Schedule ${s.id}, "${s.title}", is ${given.state}.`); }
					const plan = this.plan(bot, given);
					if (typeof plan === "string") return no(plan);
					const step = inStretch(ctx.sessionId!, ctx.executionId!), said = agreed(ctx.sessionId!, ctx.callId!);
					// It could not be set when it was called, so they were not asked; and now it could.
					if (!said && !this.#isFree(bot, plan, step)) return no("The person was not asked. Put it to them again.");
					const { was, next: _, ...wanted } = plan, made = was ? { ...was, ...wanted, own: !said, upto: now() } : lines.addSchedule({ ...wanted, step, bot, own: !said, upto: now(), chat: lines.inChat(lines.next(bot)!) });
					this.#set(made);
					return yes(`${said ? "They said yes." : "It is set. They were not asked: say in your answer when you come back to it."} Schedule ${made.id}, "${made.title}": ${this.#stands(made)} It runs while this computer is awake and Oohki is open; what is slept through is made up for once.`);
				},
			}),
			// What would be refused is not worth a card. To see one, or to end it, changes nothing that they would have to agree to.
			asks: (input) => {
				const given = input as Given;
				if (given.number !== undefined && (only(given) || off(given))) return false;
				const plan = this.plan(bot, given);
				return typeof plan !== "string" && !this.#isFree(bot, plan);
			},
		};
	}
}
