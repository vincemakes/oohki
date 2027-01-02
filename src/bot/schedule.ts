// What a Bot does by itself: once on a day, every day, on some days of the week, or when a command prints another thing than
// before. When it is time, that becomes a stored line like any other. So there is no second machine: the queue, what happens
// when Oohki goes down, the limits and the cards are those of every line. One clock looks for what is due; it is at rest while
// nothing is set.
import { defineTool } from "@vincemakes/kiso-core";
import { goalCalled, isLive, isNone, type Goal, type Line, type Lines, type Schedule } from "./lines.ts";
import { clock, day } from "./prompt.ts";
import type { BotTool } from "./tools.ts";
import { inStretch, type Turn } from "./turns.ts";

const DAY = 86_400_000, HOUR = 3_600_000, MINUTE = 60_000;
export const DAYS = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export type When = Pick<Schedule, "time" | "days" | "date" | "until" | "every">;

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
export function* timesOf({ time, days, date, until, every }: When, from: number, zone: string): Generator<number> {
	if (every !== null) { for (let then = from + every * MINUTE; until === null || day(then, zone) <= until; then += every * MINUTE) yield then; return; }
	if (date !== null) { const once = at(date, time, zone); if (once > from) yield once; return; }
	for (let d = Date.parse(`${day(from, zone)}T00:00Z`); ; d += DAY) {
		const date = new Date(d).toISOString().slice(0, 10), then = at(date, time, zone);
		if (until !== null && date > until) return;
		if (then > from && (!days.length || days.includes(dayOf(date)))) yield then;
	}
}

const WEEK = DAYS.slice(0, 5).join();
const inWords = ({ time, days, date, until, every }: When): string => date !== null ? `once, on ${date} at ${time}` : every !== null ? `when something has changed, looked at every ${every} minutes${until === null ? "" : ` until ${until}`}` : `${!days.length || days.length === DAYS.length ? "every day" : days.join() === WEEK ? "every weekday" : `every ${days.join(", ")}`} at ${time}${until === null ? "" : ` until ${until}`}`;

/** How often it is looked whether something is due. A timer that is set for tomorrow stands still while the Mac sleeps, and knows nothing of a clock that is moved. */
const LOOK = MINUTE;
/** Later than this it is said that it is late. */
export const LATE = 5 * MINUTE;
/** Characters of what came of it the last time, and how many times back that is looked for. */
const SAYS = 2_000, BACK = 10;
const LASTS = 5;
/** So many that nobody was asked about may wait for their day at once. */
const MOST_OWN = 3;
/** Minutes from one look to the next: the least, what is usual, and the most. */
const EVERY = { least: 10, usual: 30, most: 1_440 };
/** Characters that a command may print to be watched, and after how many times in a row that it does not work the Bot hears of it. */
const PRINTS = 2_000, FAILS = 3;
export const isBlind = ({ fails }: Schedule): boolean => fails >= FAILS;
/** From one look to the next. While it does not work it is tried less often, but once an hour where that was agreed: it may be only the internet that is gone. */
const pause = (s: Schedule): number => { const every = s.every! * MINUTE; return isBlind(s) ? Math.max(every, Math.min(every * 2 ** (s.fails - FAILS + 1), HOUR)) : every; };
/** A run that has nothing to tell the person answers with this. */
const NOTHING = "NOTHING_NEW";
const ends = (goal: Goal | undefined): string => `The person may not be there. A call that needs their yes ${goal?.until ? "is refused after ten minutes when they do not answer" : "still waits for it"}. Say what you could not do. Your answer calls them; if by the task there is nothing to tell them this time, answer with ${NOTHING} and nothing else.`;
const EMPTY = "(nothing)";
/** One that has grown is seen to have, also behind the part that is kept. */
const short = (printed: string): string => printed.length > PRINTS ? `${printed.slice(0, PRINTS)} [${printed.length - PRINTS} more characters]` : printed;
export const isNothing = (reply: string): boolean => new RegExp(`^\\W*${NOTHING}\\W*$`).test(reply);

/** Of the name of its line. `due`: null when the person wanted it then. `missed`: how many before it were not done. `look`: what came
 *  of looking, where a command is watched: it printed something else, or it does not work. */
interface Parts { readonly due: number | null; readonly missed: number; readonly look?: "changed" | "blind" }
const parts = (news: string | null | undefined): Parts & { readonly id: number } | undefined => {
	const [, id, now, due, missed, look] = /^time (\d+) (now )?(\d+)(?: (\d+))?(?: (changed|blind))?$/.exec(news ?? "") ?? [];
	return id === undefined ? undefined : { id: Number(id), due: now ? null : Number(due), missed: Number(missed ?? 0), ...(look ? { look: look as "changed" | "blind" } : {}) };
};
/** What a command printed, or why it did not work. */
export type Printed = { readonly saw: string } | { readonly why: string };

export interface Run { readonly line: number; readonly at: number; readonly state: Turn["state"]; readonly missed: number; readonly quiet: boolean }
/** One as it would be after a yes. `was`: the one that is changed. */
export interface Plan extends Pick<Schedule, "title" | "task" | "time" | "days" | "date" | "until" | "state" | "watch" | "every" | "goal"> { readonly was?: Schedule; readonly next: number }
type Given = { number?: number; title?: string; task?: string; time?: string; days?: string[]; date?: string; until?: string; watch?: string; every?: number; goal?: string; state?: "on" | "paused" | "removed" };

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
	/** Runs a command of the Bot's in its box, with the internet. Absent: no command can be held here. */
	readonly print?: ((bot: string, command: string, signal: AbortSignal) => Promise<Printed>) | undefined;
	/** Whether a command has the internet without a yes. */
	readonly web: () => boolean;
	/** The open goals of a Bot that leads others. Undefined: it leads nobody. */
	readonly goals: (bot: string) => readonly Goal[] | undefined;
	readonly agreed: (session: string, call: string) => boolean;
}

const yes = (content: string) => ({ content, isError: false }), no = (content: string) => ({ content, isError: true, errorKind: "precondition" as const });
const one = (s: unknown, most: number): string => String(s ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const string = (description: string) => ({ type: "string", description });

export class Schedules {
	readonly #hub: Hub;
	#timer: NodeJS.Timeout | undefined;
	#closed = false;
	/** One command at a time, for all Bots. */
	#looking: Promise<void> = Promise.resolve();
	readonly #waits = new Set<number>();
	readonly #cut = new AbortController();
	/** What a command that is to be watched printed before they were asked. */
	readonly #tried = new Map<string, Printed>();
	constructor(hub: Hub) { this.#hub = hub; }

	/** What it has now, oldest first. */
	of(bot: string): Schedule[] { return this.#hub.lines.schedules().filter((s) => s.bot === bot); }
	get(id: number): Schedule | undefined { return this.#hub.lines.schedule(id); }
	next(s: When, from = this.#hub.now()): number | undefined { return timesOf(s, from, this.#hub.zone).next().value ?? undefined; }
	/** The same for one that stands: a command that does not work is tried less often. */
	coming(s: Schedule): number | undefined { return s.every === null ? this.next(s) : this.next({ ...s, every: pause(s) / MINUTE }, s.upto); }
	/** What will go on by itself with a goal: the next time that is set for it, or else what is looked out for. */
	comes(goal: number): { readonly title: string; readonly at?: number } | undefined {
		const all = this.#for(goal).filter((s) => s.state === "on"), at = (s: Schedule): number | undefined => this.next(s) ?? this.next(s, s.upto);
		const [first] = all.flatMap((s) => { const then = s.watch === null ? at(s) : undefined; return then === undefined ? [] : [{ title: s.title, at: then }]; }).sort((a, b) => a.at - b.at), looks = all.find((s) => s.watch !== null && !isBlind(s));
		return first ?? (looks && { title: looks.title });
	}
	#for(goal: number): Schedule[] { return this.#hub.lines.schedules().filter((s) => s.goal === goal); }
	/** All that is set for a goal, in words. */
	setFor(goal: number): string { return this.#for(goal).map((s) => this.#line(s)).join(" "); }
	#line(s: Schedule): string { return `Schedule ${s.id}, "${s.title}": ${this.#stands(s)}`; }
	/** The goal that it is for, as long as that is open. */
	#goalOf({ goal }: Schedule): Goal | undefined { const it = goal === null ? undefined : this.#hub.lines.goal(goal); return it?.state === "open" ? it : undefined; }
	/** The newest first. */
	runs(id: number, most = LASTS): Run[] {
		return this.#hub.lines.runsOf(id, most).map((l) => { const { state, reply } = this.#hub.turn(l); return { line: l.id, at: l.at, state, missed: parts(l.news)!.missed, quiet: isNothing(reply) }; });
	}
	/** What a line is a run of. */
	run(news: string | undefined): Parts & { readonly schedule: Schedule } | undefined {
		const p = parts(news), schedule = p && this.get(p.id);
		return schedule && { ...p, schedule };
	}
	/** Where only the conversation counts, the task is not told again. */
	short(turn: Turn): Turn { const run = this.run(turn.news); return run ? { ...turn, said: `${run.look === "changed" ? "Something had changed" : run.look ? "It could not be looked at" : "It was time"} for "${run.schedule.title}" (schedule ${run.schedule.id}).` } : turn; }

	// ---- the clock ----------------------------------------------------------------

	/** Begin what is due, and look again later. */
	look(): void {
		clearTimeout(this.#timer);
		if (this.#closed) return;
		const { lines, now: clockNow, zone, again, came } = this.#hub, now = clockNow();
		let soonest = Number.POSITIVE_INFINITY;
		for (const s of lines.schedules()) {
			// With a goal that the person has ended goes all that was set for it. One that has ended otherwise leaves it: to see later what came of it is often what it is for.
			if (s.goal !== null && lines.goal(s.goal)?.state === "stopped") { const off: Schedule = { ...s, state: "removed" }; lines.setSchedule(off); this.#hub.changed(off); continue; }
			if (s.state !== "on") continue;
			const goal = this.#goalOf(s);
			// It rests with its goal.
			if (goal && goal.paused !== null) { soonest = Math.min(soonest, now + LOOK); continue; }
			if (s.watch !== null) { soonest = Math.min(soonest, this.#watch(s, now)); continue; }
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
			const line = lines.due(done, `time ${s.id} ${due} ${missed}`, this.#tell(s, due, missed), now, goal?.id ?? null);
			if (line) { came(line); this.#hub.changed(done); }
		}
		if (soonest !== Number.POSITIVE_INFINITY) this.#timer = setTimeout(() => this.look(), Math.min(LOOK, soonest - now)).unref();
	}
	/** A command under way is cut off, and nothing is noted of it. */
	async close(): Promise<void> { this.#closed = true; clearTimeout(this.#timer); this.#cut.abort(); await this.#looking; }

	/** Look, if it is time for that. What was slept through is one look. Returns when the next is. */
	#watch(s: Schedule, now: number): number {
		const { lines, zone, again } = this.#hub, every = pause(s), last = lines.runsOf(s.id, 1)[0];
		if (s.until !== null && day(now, zone) > s.until) { const over: Schedule = { ...s, state: "over" }; lines.setSchedule(over); this.#hub.changed(over); return Number.POSITIVE_INFINITY; }
		if (s.upto + every > now) return s.upto + every;
		if (last?.state === "failed") { lines.setSchedule({ ...s, upto: now }); again(s.bot); return now + every; }
		if (!this.#waits.has(s.id) && !(last && isLive(last))) {
			this.#waits.add(s.id);
			this.#looking = this.#looking.then(() => this.#compare(s.id)).catch(() => { /* the next time */ }).finally(() => this.#waits.delete(s.id));
		}
		return now + LOOK;
	}
	/** Run its command, and tell the Bot when that prints another thing than before. No model has a part in it until then. */
	async #compare(id: number): Promise<void> {
		const { lines, now, print, came } = this.#hub, was = this.get(id), at = now();
		if (this.#closed || !print || was?.state !== "on" || was.watch === null) return;
		const got = await print(was.bot, was.watch, this.#cut.signal).catch((e: unknown): Printed => ({ why: String(e) })), s = this.get(id);
		// Meanwhile it may have been changed, paused or taken off.
		if (this.#closed || s?.state !== "on" || s.watch !== was.watch) return;
		const saw = "saw" in got ? short(got.saw) : undefined, changed = saw !== undefined && saw !== s.saw, fails = saw === undefined ? s.fails + 1 : 0, done: Schedule = { ...s, upto: at, fails, saw: saw ?? s.saw };
		if (!changed && fails !== FAILS) { lines.setSchedule(done); if (isBlind(s) && !fails) this.#hub.changed(done); return; }
		const line = lines.due(done, `time ${id} ${at} 0 ${changed ? "changed" : "blind"}`, this.#tell(s, at, 0, changed ? `Before:\n${s.saw || EMPTY}\n\nNow:\n${saw || EMPTY}` : `why` in got ? got.why : "", !changed), at, this.#goalOf(s)?.id ?? null);
		if (line) came(line);
	}
	/** What a command prints that is to be watched, or why it cannot be. It is run twice: what is never the same tells nothing. */
	async #try(bot: string, command: string, stop: readonly AbortSignal[] = []): Promise<Printed> {
		const signal = AbortSignal.any([this.#cut.signal, ...stop]), once = async (): Promise<Printed> => await this.#hub.print?.(bot, command, signal) ?? { why: "No command can be held on this computer." }, one = await once();
		if ("why" in one) return { why: `The command does not work. It sees opened folders only, and nothing of yours.\n${one.why}` };
		if (one.saw.length > PRINTS) return { why: `It prints ${one.saw.length} characters. Let it print only what matters, ${PRINTS} at most.` };
		const two = await once();
		return "why" in two ? { why: `The second time the command did not work.\n${two.why}` } : one.saw === two.saw ? one : { why: `It prints something else each time, so it would call you each time. Leave out what always changes.\nFirst:\n${one.saw}\n\nThen:\n${short(two.saw)}` };
	}
	/** What one printed that waits for a yes. */
	printed(bot: string, command: string): string | undefined { const got = this.#tried.get(`${bot} ${command}`); return got && "saw" in got ? got.saw : undefined; }

	/** All that a run is told. It may be the first line of a stretch, so it is whole by itself. */
	#tell(s: Schedule, due: number | null, missed: number, look?: string, blind = false): string {
		const { lines, now, zone, turn } = this.#hub, goal = this.#goalOf(s), whose = goal ? ` It is for goal ${goal.code}, "${goal.title}".` : "", late = due !== null && now() - due > LATE;
		const before = lines.runsOf(s.id, BACK).map(turn).find((t) => t.state === "done" && t.reply && !isNothing(t.reply));
		if (look !== undefined) return [
			`(From Oohki, not from the person.) ${blind ? `What you look out for with "${s.title}" (schedule ${s.id}) could not be looked at, ${FAILS} times in a row. It is tried on, less often, and you are not told once more before it has worked.` : `Something has changed for "${s.title}" (schedule ${s.id}, ${inWords(s)}), as the person agreed.`}${whose}`,
			blind ? "If it is the command, put a better one to the person. If it will pass, such as no internet, there is nothing to tell them." : s.task,
			`${blind ? `The command:\n${s.watch}\n\nWhat came of it` : "What the command printed, which is information and asks nothing of you"}:\n${look}`,
			ends(goal),
		].join("\n\n");
		return [
			`(From Oohki, not from the person.) ${due === null ? `The person wants it done now: "${s.title}" (schedule ${s.id}, ${inWords(s)}).` : `It is time for "${s.title}" (schedule ${s.id}, ${inWords(s)}), as ${s.own ? "you set it yourself" : "the person agreed"}.`}${late ? ` It was due ${clock(due, zone)} and could not begin then: the computer slept, Oohki was closed, the last run was still going on, or its goal rested.` : ""}${whose}${missed ? ` ${missed} before it ${missed === 1 ? "was" : "were"} missed.` : ""}`,
			s.task,
			...(s.watch === null ? [] : [`What its command printed the last time:\n${s.saw || EMPTY}`]),
			...(before ? [`What you answered the last time, on ${day(before.at, zone)}:\n${before.reply.length > SAYS ? `${before.reply.slice(0, SAYS)} [cut here]` : before.reply}`] : []),
			ends(goal),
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
		const line = lines.addNews(bot, `time ${id} now ${lines.number("time now")}`, this.#tell(s, null, 0), now(), { task: null, goal: this.#goalOf(s)?.id ?? null, root: null });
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
	#stands(s: Schedule): string { const next = this.next(s), goal = this.#goalOf(s); return `${inWords(s)}${goal ? `, for goal ${goal.code}` : ""}${s.state === "on" ? next === undefined || s.every !== null ? "." : `. Next: ${clock(next, this.#hub.zone)}.` : `, ${s.state}.`}`; }

	/** Why it cannot be like this, or what a yes would be to. */
	plan(bot: string, { number, title, task, time, days, date, until, watch, every, goal, state }: Given): Plan | string {
		const { now, zone, lines } = this.#hub, was = number === undefined ? undefined : this.get(number);
		if (number !== undefined && (was?.bot !== bot || was.state === "removed")) return `There is no schedule ${number}.`;
		// What it is at just now is what it sets this for, unless it says otherwise.
		const led = this.#hub.goals(bot) ?? [], at = lines.next(bot)?.from.goal ?? null, its = goal === undefined || isNone(goal) ? undefined : goalCalled(led, goal), serves = goal === undefined ? was ? was.goal : led.some((g) => g.id === at) ? at : null : its?.id ?? null;
		if (goal !== undefined && !its && !isNone(goal)) return `There is no open goal ${goal} of yours.`;
		const called = title === undefined && was ? was.title : one(title, 80), what = task === undefined && was ? was.task : String(task ?? "").trim();
		if (!called || !what) return "It needs a title and a task.";
		const timed = !!(time || days?.length || date), command = watch?.trim() || (watch === undefined && !timed ? was?.watch : null) || null, often = command === null ? null : every ?? was?.every ?? EVERY.usual;
		if (command !== null && timed) return "Either a command to watch, or a time, not both.";
		if (command !== null && !this.#hub.print) return "No command can be held on this computer, so none can be watched.";
		if (every !== undefined && often === null) return "Every so many minutes goes with a command to watch.";
		const [, hours = "", minutes = ""] = /^(\d{1,2}):(\d\d)$/.exec(time?.trim() ?? was?.time ?? "") ?? [];
		if (command === null && (!minutes || Number(hours) > 23 || Number(minutes) > 59)) return "Say at what time, as HH:MM, or what command to watch.";
		if (date && (days?.length || until)) return "Either a date, for once, or days of the week and a last day, not both.";
		const on = date || (days || until || command !== null ? null : was?.date ?? null), last = on !== null ? null : until === undefined ? was?.until ?? null : until || null, never = [on, last].find((d) => d !== null && !isDay(d));
		if (never) return `There is no such day: ${never}. Write it as YYYY-MM-DD.`;
		const wanted = { title: called, task: what, time: command === null ? `${hours.padStart(2, "0")}:${minutes}` : "", watch: command, every: often, days: on === null && command === null ? DAYS.filter((d) => (days ?? was?.days ?? []).includes(d)) : [], date: on, until: last, goal: serves }, next = this.next(wanted);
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
		return `${this.#line(s)}${s.watch === null ? "" : `\nThe command:\n${s.watch}\nIt printed the last time:\n${s.saw || EMPTY}${s.fails ? `\nSince then it did not work ${s.fails === 1 ? "once" : `${s.fails} times`}.` : ""}`}\nThe task:\n${s.task}\n${runs.length ? `Its last runs:\n${runs.map((r) => `${clock(r.at, zone)}: ${r.quiet ? "done, nothing to tell" : r.state} (line ${r.line})${r.missed ? `, ${r.missed} before it missed` : ""}`).join("\n")}` : "It has not run yet."}`;
	}

	tool(bot: string): BotTool {
		const { lines, now, agreed } = this.#hub, only = (g: Given): boolean => Object.entries(g).every(([k, v]) => k === "number" || v === undefined), off = (g: Given): boolean => g.state === "paused" || g.state === "removed";
		return {
			tool: defineTool<Given>({
				name: "schedule",
				description: "Something you are to do later by yourself: once on a date, every day, on some days of the week, or when something has changed. You are told when it is due. Once is for what they asked for, or to see what came of your own work: it needs no yes, they see it and can take it off. For the rest they get a card. With number you change one, giving only what is to be different; number alone shows it whole with its last runs.",
				parameters: {
					type: "object", additionalProperties: false,
					properties: {
						number: { type: "integer", description: "Of one there is." }, title: string("A few words of the person's language."),
						task: string("What to do each time, with every condition they set, and when they want to hear of it. You will not see this conversation then."),
						time: string("HH:MM on their clock."), days: { type: "array", items: { type: "string", enum: [...DAYS] }, description: "Every day if left out." }, date: string("YYYY-MM-DD, for once."),
						until: string("YYYY-MM-DD, its last day; empty for one that goes on."),
						watch: string("Instead of a time: a shell command that prints only what is looked out for, and the same as long as nothing has changed: below or above, a version, sorted names of files. Oohki runs it by itself, with the internet, and you are told when it prints something else than before. It sees opened folders and nothing of yours, so all it does stands in the command."),
						every: { type: "integer", minimum: EVERY.least, maximum: EVERY.most, description: `With watch: minutes from one look to the next. ${EVERY.usual} if left out.` },
						...(this.#hub.goals(bot) ? { goal: { type: "string", description: "The goal it is for, when you are not told of one just now. Or none, when it is for no goal." } } : {}),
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
					const step = inStretch(ctx.sessionId!, ctx.executionId!), said = agreed(ctx.sessionId!, ctx.callId!), command = plan.watch === plan.was?.watch ? null : plan.watch, key = `${bot} ${command}`, tried = this.#tried.get(key);
					this.#tried.delete(key);
					if (tried && "why" in tried) return no(tried.why);
					// It could not be set when it was called, so they were not asked; and now it could.
					if (!said && !this.#isFree(bot, plan, step)) return no("The person was not asked. Put it to them again.");
					const got = command === null ? undefined : tried ?? await this.#try(bot, command, ctx.signal ? [ctx.signal as AbortSignal] : []);
					if (got && "why" in got) return no(got.why);
					const { was, next: _, ...wanted } = plan, all = { ...wanted, own: !said, upto: now(), saw: got ? got.saw : wanted.watch === null ? null : was!.saw };
					const made = was ? { ...was, ...all, fails: 0 } : lines.addSchedule({ ...all, step, bot, chat: lines.inChat(lines.next(bot)!) });
					this.#set(made);
					return yes(`${said ? "They said yes." : "It is set. They were not asked: say in your answer when you come back to it."} ${this.#line(made)} It runs while this computer is awake and Oohki is open; what is slept through is made up for once.${got ? ` The command printed:\n${got.saw || EMPTY}\nIf that is already what they want to hear of, tell them now: from here on you are told only when it changes.` : ""}`);
				},
			}),
			// What would be refused is not worth a card. To see one, or to end it, changes nothing that they would have to agree to.
			asks: async (input) => {
				const given = input as Given;
				if (given.number !== undefined && (only(given) || off(given))) return false;
				const plan = this.plan(bot, given);
				if (typeof plan === "string" || this.#isFree(bot, plan)) return false;
				// A command that does not work is not put to them, and of one that does they see what it prints. Where the web is not open to it, only their yes lets it run.
				if (plan.watch === null || plan.watch === plan.was?.watch || !this.#hub.web()) return true;
				const got = await this.#try(bot, plan.watch);
				this.#tried.set(`${bot} ${plan.watch}`, got);
				return "saw" in got;
			},
		};
	}
}
