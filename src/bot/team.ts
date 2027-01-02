// Bots that work together. One gives another a task and hears once what came of it; a goal is what they do that for, agreed to
// by the person once and bounded. Every step of it is a stored line again, so there is no second machine that could lose or
// repeat something: a task lasts until the last line it led to has ended, and what was given in one line is told of together.
// One that stands still does not hold that back for ever: then who gave it hears what there is, and who stands still.
// There may be several teams, each with a chief of its own. What is here is one of them. Of the others it knows what they are called,
// and can hand work over to one: then that is theirs, with the goal it is for, and nothing comes back.
import fs from "node:fs";
import path from "node:path";
import { defineTool, type ToolContext, type ToolResult } from "@vincemakes/kiso-core";
import type { Bot } from "./bots.ts";
import { copyInto } from "./files.ts";
import { within, type Shared } from "./hands.ts";
import { goalCalled, isLive, isNone, type Check, type From, type Goal, type Handed, type Line, type Lines, type Question, type Task } from "./lines.ts";
import { mentions } from "./named.ts";
import { clock } from "./prompt.ts";
import { mayAnswer, questionTools, waitsFor } from "./questions.ts";
import { isNothing, type Schedules } from "./schedule.ts";
import type { BotTool } from "./tools.ts";
import { inStretch, type Turn } from "./turns.ts";
import { siteOf } from "./web.ts";

/** Tasks out of one line of the person's when there is no goal, */
const MOST_ALONE = 6;
/** and for a goal, until the person lets it go on: with a time, as many for each hour of it. */
export const MOST_FOR_GOAL = 24;
/** The chief gives it, and whoever gets it may give a part of it. */
const DEEP = 2;
const MOST_BOTS = 8, MOST_CONDITIONS = 6, MOST_SITES = 40, MOST_FOLDERS = 10;
/** A goal with a time goes on for so long at most, and for a day more when the person lets it. */
const HOUR = 3_600_000, MOST_HOURS = 168, MORE = 24 * HOUR;
const forHours = (hours: number | null): number => MOST_FOR_GOAL * (hours === null ? 1 : Math.max(1, Math.round(hours)));
/** What the person agrees to when a goal begins, */
export const mostFor = ({ hours }: Pick<Plan, "hours">): number => forHours(hours);
/** and what one may take by now. The time counts as it stands: one that gets more of it gets more tasks. */
export const mostOf = ({ most, at, until }: Pick<Goal, "most" | "at" | "until">): number => most - MOST_FOR_GOAL + forHours(until === null ? null : (until - at) / HOUR);
/** After so many answers in a row in which the chief did nothing, it is the person's turn. Without a time they may be there: then after one. */
const IDLE = 3;
const isRound = ({ news }: Line): boolean => / alone /.test(news ?? "");
/** Characters of a report: what is longer belongs into a file. */
const SAYS = 2_000;
/** A task on which nothing goes on is waited for this long: somebody may just be about to answer, or a service to come back. Not when that would change nothing. */
const PATIENCE = 300_000;
/** Files that go along to another team, and how large one can be that has to be copied. */
const MOST_FILES = 20, LARGEST = 50_000_000;

export interface Wanted { readonly name: string; readonly does?: string }
/** What a Bot shall run on, as the person said it. */
export interface Words { readonly model?: string | undefined; readonly effort?: string | undefined }
type Found = Wanted & Words & { readonly team?: string };
export interface TeamOptions {
	/** Who begins goals and finds Bots for them. */
	readonly chief: string;
	/** Make a Bot for this chief's team. The person has said yes. */
	readonly hire: (who: { readonly name: string; readonly does: string } & Words, chief: string) => Bot;
	/** Make a team of its own with its chief, whom this returns. The person has said yes. Absent: only they make one. */
	readonly found?: (who: { readonly team: string; readonly name: string } & Words) => Bot;
	/** What a Bot is there for. */
	readonly does: (bot: string) => string;
	/** What it was made as. The person may call it something else since. */
	readonly job?: (bot: string) => string;
	/** What the person calls the team of a chief. Empty: nothing of its own. */
	readonly named?: (chief: string) => string;
	/** Why a Bot cannot run on that, if so. Without a Bot: a new one. Absent: nobody here chooses that. */
	readonly runs?: (bot: string | undefined, words: Words) => string | undefined;
	/** Whether something that was begun in this line goes on elsewhere, and will be told of. */
	readonly awaits?: (line: number) => boolean;
	/** Whether all of that waits for the person's yes. */
	readonly asks?: (line: number) => boolean;
	/** End that. */
	readonly halt?: (line: number) => void;
	/** What a Bot has handed to other programs and is under way, the oldest first. `stop`: it ends, and nobody is told of it. */
	readonly works?: (bot: string) => readonly { readonly id: number; readonly title: string; readonly line: number | undefined; readonly stop: () => void }[];
	/** What whoever leads a goal should know of the computer just now. */
	readonly note?: () => string | undefined;
}
/** What the team needs of who does the lines. */
export interface Hub {
	readonly home: string;
	readonly lines: Lines;
	readonly now: () => number;
	readonly zone: string;
	/** What is set for later, also for a goal. */
	readonly times: Schedules;
	/** Those of this team. */
	readonly bots: () => readonly Bot[];
	/** Whether it is one of them, or was when it was let go. */
	readonly isOurs: (bot: string) => boolean;
	/** Who leads the others, */
	readonly chiefs: () => readonly Bot[];
	/** and who of all has the main chat. Its Bots are in no team, and have no chat of their own. */
	readonly first: () => Bot;
	readonly turn: (line: Line) => Turn;
	/** There is a new line. */
	readonly came: (line: Line) => void;
	/** A line that has not ended is not wanted any more. */
	readonly end: (line: Line) => void;
	readonly changed: (line: number) => void;
	/** All that followed has been seen to. */
	readonly settled: () => void;
	readonly agreed: (session: string, call: string) => boolean;
	/** Every site is open. Then none has to be named. */
	readonly web: () => boolean;
	/** Where a file is that the Bot can reach. Undefined: there is none. */
	readonly file: (bot: string, given: string) => string | undefined;
	/** Its own folder. */
	readonly own: (bot: string) => string;
	/** A folder of the person's as the Bot wrote it, or why it is never opened. */
	readonly folder: (bot: string, given: string) => { readonly full: string } | { readonly never: string };
}

/** What is not the person's sentence says so first. */
const FROM = "(From Oohki, not from the person.)";
const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const number = (description: string) => ({ type: "integer", description });
const one = (text: unknown, most: number): string => String(text ?? "").replace(/\s+/g, " ").trim().slice(0, most);
const short = (text: string, most: number): string => text.length > most ? `${text.slice(0, most)}\u2026` : text;
const ENDED: Readonly<Record<Exclude<Task["state"], "open">, string>> = { done: "is done", stopped: "was stopped", limit: "ended before it was finished" };
const REACHED: Readonly<Record<Goal["state"], string>> = { open: "is open", done: "was reached", missed: "ended without being reached", stopped: "was stopped by the person", replaced: "has ended, for another took its place" };

type Give = { to?: string; title?: string; task?: string; goal?: string; instead_of?: number; files?: unknown[] };
/** Why nothing goes on for a task. `theirs`: a yes of the person's is all that is missing, and they have been called for it. `again`: when it is tried again by itself. `lasts`: it does not mend by itself, also when it is tried again. `says`: what its Bot has answered so far. */
type Still = { readonly why: string; readonly theirs: boolean; readonly lasts?: boolean; readonly again?: number; readonly says?: string };
/** Why a Bot could not go on. What the service itself said is not passed on: it may hold a key, and it is somebody else's text. */
const THEIRS = ", and only the person can change that", WHY: Readonly<Record<string, string>> = {
	quota: `its model service has no credit left${THEIRS}`, auth: `its model service refused the key${THEIRS}`, no_model: `no model is connected for it${THEIRS}`,
	signed_out: `the program it runs on is not signed in${THEIRS}`, missing: `the program it runs on is not installed${THEIRS}`, limit: "the plan it runs on has reached its limit",
	spent_day: `the person's limit for today is reached${THEIRS}`, spent_month: `the person's limit for this month is reached${THEIRS}`,
	network: "its model service cannot be reached", timeout: "its model service does not answer", rate_limit: "its model service asks for a longer pause", overloaded: "its model service is overloaded",
};
/** Of these, what another way can be found around at once. A limit is what the person wants, and holds for all. */
const LASTING = new Set(["quota", "auth", "no_model", "signed_out", "missing"]);
/** Of what a Bot runs on. */
export const RUNS = { model: string("What it runs on. Only when the person named a model for it, as they wrote it."), effort: string("How hard it thinks: low, medium, high, xhigh or max. Only when they said so.") };
const NO_YES: Still = { why: "it waits for the person's yes", theirs: true };
type Begin = { title?: string; what?: string; done_when?: unknown[]; team?: { name?: string; does?: string; model?: string; effort?: string }[]; hours?: number; sites?: unknown[]; folders?: unknown[]; instead_of?: string };
type End = { goal?: string; checks?: { met?: boolean; how?: string; file?: string }[] };
/** A goal as it would be begun. */
export interface Plan { /** The one whose place it takes. */ readonly instead: Goal | null; readonly title: string; readonly what: string; readonly doneWhen: readonly string[]; /** How long they go on by themselves, if there is a time. */ readonly hours: number | null; readonly sites: readonly string[]; /** To read in, whole paths. */ readonly folders: readonly string[]; readonly team: readonly { readonly name: string; readonly does: string; readonly bot?: string; readonly runs?: Words }[] }

export class Team {
	readonly #with: TeamOptions;
	readonly #hub: Hub;
	readonly #goals: string;
	/** The open tasks on which nothing goes on, and since when, as far as was seen. */
	#still = new Map<number, Still & { readonly since: number }>();

	get chief(): string { return this.#with.chief; }

	constructor(options: TeamOptions, hub: Hub) { this.#with = options; this.#hub = hub; this.#goals = path.join(fs.realpathSync(hub.home), "goals"); }

	/** By its name; and by the one it was made with, unless another has that now. */
	/** By what it is called, or else by its job. */
	find(name: unknown): Bot | undefined { const called = one(name, 60).replace(/^@/, "").toLowerCase(), bots = this.#hub.bots(); return bots.find((b) => b.name.toLowerCase() === called) ?? bots.find((b) => this.#with.job?.(b.id).toLowerCase() === called) ?? bots.find((b) => b.id === called); }
	#name(id: string): string { return this.#hub.bots().find((b) => b.id === id)?.name ?? id; }
	#who(id: string): string { return id === this.#with.chief ? `${this.#name(id)}, the chief` : this.#name(id); }
	/** Its job, when it is not called by that. */
	#job({ id, name }: Bot): string { const job = this.#with.job?.(id) ?? name; return job === name ? "" : `${job}: `; }
	#others(bot: string): string { return this.#hub.bots().filter((b) => b.id !== bot).map((b) => `${this.#who(b.id)}${b.id === this.#with.chief ? "" : ` (${this.#job(b)}${short(this.#with.does(b.id) || "does what is asked", 120)})`}`).join("; "); }

	// ---- goals ------------------------------------------------------------------

	/** Oldest first. */
	goals(): Goal[] { return this.#hub.lines.goals(this.#with.chief); }
	#goal(id: number): Goal | undefined { const goal = this.goal(id); return goal && this.#hub.lines.get(goal.line)!.bot === this.#with.chief ? goal : undefined; }
	#open(): Task[] { return this.#hub.lines.openTasks().filter((t) => this.#hub.isOurs(t.by)); }
	#untold(): Task[] { return this.#hub.lines.untold().filter((t) => this.#hub.isOurs(t.by)); }
	// A number is given once over all teams: by it, any of them finds what it belongs to.
	goal(id: number): Goal | undefined { return this.#hub.lines.goal(id); }
	/** As a Bot names it in a call, whoever leads it. */
	goalCalled(name: unknown): Goal | undefined { return goalCalled(this.#hub.lines.goals(), name); }
	task(id: number): Task | undefined { return this.#hub.lines.task(id); }
	tasksFor(goal: number): Task[] { return this.#hub.lines.tasksFor(goal); }
	/** What was given in a line, for this goal or for none. */
	tasksIn(line: number, goal: number | null): Task[] { return this.#hub.lines.tasksIn(line).filter((t) => t.goal === goal); }
	/** Which one took its place. */
	insteadOf(task: number): Task | undefined { return this.#hub.lines.insteadOf(task); }
	/** The lines it has led to so far. */
	linesOf(task: number): Line[] { return this.#hub.lines.linesOf("task", task); }

	/** What the person is asked for a goal and has not answered. */
	questions(goal: number): Question[] { return this.#hub.lines.questions(goal); }
	/** What a chief has to know when the person speaks to it: what they are asked may be answered in any words. */
	asked(bot: string): string { return bot === this.#with.chief ? mayAnswer(this.#openTo(bot).flatMap((g) => this.questions(g.id))) : ""; }

	folder(goal: number): string { return path.join(this.#goals, this.goal(goal)?.code ?? String(goal)); }
	/** The folders of the goals it is in on, also when they have ended: what was made is still there. With one come those whose place it took. */
	shared(bot: string): Shared[] {
		const all = this.goals(), its = new Set(all.filter((g) => bot === this.#with.chief || g.team.includes(bot)).map((g) => g.id));
		// The older one has the lower number, so that one pass from the end finds them all.
		for (const g of all.toReversed()) if (its.has(g.id) && g.instead !== null) its.add(g.instead);
		return all.filter((g) => its.has(g.id)).map((g) => ({ dir: this.folder(g.id), name: g.title }));
	}
	/** The goals that are open and that it is in on. What the person agreed to with one is open to it until that ends, whatever it is asked
	 *  and by whom: what they tell one Bot themselves, and what that gives on, is for the goal too, and nobody says so. */
	#openTo(bot: string): Goal[] { return this.goals().filter((g) => g.state === "open" && (bot === this.#with.chief || g.team.includes(bot))); }
	/** Folders of the person's that it reads in. */
	folders(bot: string): string[] { return this.#openTo(bot).flatMap((g) => g.folders); }
	sites(bot: string): string[] { return this.#openTo(bot).flatMap((g) => g.sites); }
	#linesOf(goal: Goal): Line[] { return this.#hub.lines.linesOf("goal", goal.id); }
	/** The task that a line is a part of, and those that one came from. What the person asked for came from none. */
	#above({ from }: Line): Task[] {
		const above: Task[] = [];
		for (let id = from.task; id !== null; ) { const task = this.#hub.lines.task(id)!; above.push(task); id = task.asked ? null : this.#hub.lines.get(task.line)!.from.task; }
		return above;
	}
	/** The person has stopped this goal or wants another in its place, or it is another team's now. */
	#left(id: number): boolean { const goal = this.goal(id); return !!goal && (goal.state === "stopped" || goal.state === "replaced" || !this.#goal(id)); }
	/** Nobody wants the end of this line here any more: its goal or its task was stopped, or what led to it was taken back. */
	over(line: Line): boolean {
		const { lines } = this.#hub, { goal } = line.from;
		return (goal !== null && this.#left(goal)) || this.#above(line).some((t) => t.state !== "open" || lines.get(t.line)!.state === "dropped");
	}
	/** Whether something that is begun in this line, in this folder, is wanted. In the folder of a goal it is done for that
	 *  goal, also when the person has only answered a question. */
	wanted(id: number, folder: string): boolean {
		const { lines } = this.#hub, line = lines.get(id), goal = line?.from.goal === null ? this.goals().find((g) => g.state === "open" && within(this.folder(g.id), folder)) : undefined;
		if (goal) lines.serve(id, goal.id);
		return !line || !this.over(line);
	}
	#isStill(goal: Goal): boolean { return !this.#linesOf(goal).some((l) => isLive(l) || this.#with.awaits?.(l.id)) && !this.#hub.lines.tasksFor(goal.id).some((t) => t.state === "open" || !t.told); }
	/** Open, and nothing goes on for it. While who leads it is at a word of the person's, that may be it. */
	#isQuiet(goal: Goal): boolean { return goal.state === "open" && this.#hub.lines.next(this.#with.chief)?.news !== null && this.#isStill(goal); }
	/** What it goes on with by itself later, when nothing goes on for it now: a time that is set for it, or a change that is looked out for. */
	comes(goal: Goal): ReturnType<Schedules["comes"]> { return goal.state === "open" && goal.paused === null && !this.#isOver(goal) && !this.#isUsedUp(goal) && this.#isStill(goal) ? this.#hub.times.comes(goal.id) : undefined; }
	/** The next word is the person's. */
	rests(goal: Goal): boolean { return this.#isQuiet(goal) && !this.comes(goal); }
	/** Nothing goes on for it, and they know: they had it stopped, or have turned to something else with who leads it since. Then it
	 *  stands there and asks for nothing, whatever that one is at. */
	isAside(goal: Goal): boolean {
		if (goal.state !== "open" || !this.#isStill(goal) || this.comes(goal)) return false;
		const mine = this.#ownLines(goal).at(-1), since = Math.max(goal.at, ...this.#linesOf(goal).map((l) => l.endedAt ?? l.at));
		return goal.paused !== null || !!mine && this.#hub.turn(mine).state === "stopped" || this.#hub.lines.lastSaid(this.#with.chief) > since;
	}
	#isOver(goal: Goal): boolean { return goal.until !== null && this.#hub.now() >= goal.until; }
	/** Done for a goal whose time has not run out: then nobody is waited for. */
	alone({ from }: Line): boolean { const goal = from.goal === null ? undefined : this.#hub.lines.goal(from.goal); return goal?.state === "open" && goal.until !== null && !this.#isOver(goal); }
	#ownLines(goal: Goal): Line[] { return this.#linesOf(goal).filter((l) => l.bot === this.#with.chief && l.state !== "dropped"); }
	/** The chief has nothing more to do by itself, or was stopped. */
	#idles(goal: Goal): boolean {
		// That it has looked at a set time and there was nothing new changes nothing. With something set for it, one word that there is nothing to do until then is enough.
		const timed = goal.until !== null, most = timed && !this.#hub.times.comes(goal.id) ? IDLE : 1, mine = this.#ownLines(goal).filter((l) => !(l.news?.startsWith("time ") && isNothing(this.#hub.turn(l).reply))).slice(-most), ends = mine.map((l) => this.#hub.turn(l));
		return ends.at(-1)?.state === "stopped" || mine.length === most && mine.every((l, i) => (!timed || isRound(l)) && !ends[i]!.steps.length);
	}
	/** The chief is told to go on when nothing goes on: it was given a time, or nobody else is in on it whose report would do that. */
	#goesOn(goal: Goal): boolean { return goal.until !== null || !goal.team.length; }
	/** Nothing comes after this line by itself. */
	isLast(goal: Goal, line: number): boolean { return (goal.state !== "open" || this.#isQuiet(goal)) && this.#ownLines(goal).at(-1)?.id === line; }
	/** What the chief did last for the person, in the folder of a goal that it works on alone, was for that goal: nobody says so. */
	#takeUp(goal: Goal): void {
		const { lines, turn } = this.#hub, last = goal.team.length ? undefined : lines.of(this.#with.chief, { limit: 1 })[0];
		if (!last || last.from.goal !== null || isLive(last)) return;
		// What was said before it was stopped is not a word to go on.
		if (last.at <= (goal.paused ?? 0)) return;
		if (!turn(last).steps.some((s) => JSON.stringify(s.input).includes(this.folder(goal.id)))) return;
		lines.serve(last.id, goal.id);
		lines.pause(goal.id, null);
	}

	/** Why it cannot be begun like this, or what a yes would be to. */
	plan({ title, what, done_when: doneWhen, team, hours, sites, folders, instead_of: old }: Begin): Plan | string {
		const conditions = Array.isArray(doneWhen) ? doneWhen.map((c) => one(c, 300)).filter(Boolean) : [], named = Array.isArray(team) ? team : [];
		if (!one(title, 80) || !String(what ?? "").trim()) return "A goal needs a title, and what the person wants.";
		if (!conditions.length || conditions.length > MOST_CONDITIONS) return `Say by what one can tell that it is reached: one to ${MOST_CONDITIONS} conditions that can be told to be met or not.`;
		const minutes = Math.round(Number(hours) * 60);
		if (hours !== undefined && !(minutes >= 1 && minutes <= MOST_HOURS * 60)) return `The hours of a goal are more than 0, and ${MOST_HOURS} at most.`;
		const instead = old === undefined ? null : goalCalled(this.goals(), old) ?? null;
		if (old !== undefined && !instead) return `There is no goal ${one(old, 20)}.`;
		const asked = Array.isArray(sites) ? sites.map((s) => one(s, 200)).filter(Boolean) : [], open = asked.map((s) => siteOf(/^https?:/i.test(s) ? s : `https://${s}`)), strangest = asked.find((_, i) => open[i] === undefined);
		if (strangest !== undefined) return `"${strangest}" is not a site on the web.`;
		if (asked.length > MOST_SITES) return `Name ${MOST_SITES} sites at most.`;
		const wants = Array.isArray(folders) ? folders.map((f) => String(f ?? "").trim()).filter(Boolean).map((f) => ({ f, is: this.#hub.folder(this.#with.chief, f) })) : [], shut = wants.flatMap(({ f, is }) => "never" in is ? [`${one(f, 200)}: ${is.never}`] : [])[0];
		if (shut !== undefined) return shut;
		if (wants.length > MOST_FOLDERS) return `Name ${MOST_FOLDERS} folders at most.`;
		const bots = named.filter((w) => this.find(w?.name)?.id !== this.#with.chief).map((w): Plan["team"][number] => { const bot = this.find(w?.name), does = one(w?.does, 400), model = one(w?.model, 80) || undefined, effort = one(w?.effort, 20) || undefined, runs = this.#with.runs && (model ?? effort) !== undefined ? { runs: { model, effort } } : {}; return bot ? { name: bot.name, does: this.#with.does(bot.id), bot: bot.id, ...runs } : { name: one(w?.name, 30), does, ...runs }; });
		if (bots.length > MOST_BOTS) return `Name ${MOST_BOTS} Bots at most.`;
		const strange = bots.find((b) => !b.bot && (!b.name || !b.does));
		if (strange) return `There is no Bot "${strange.name}" yet. To have one made, say what it is there for.`;
		if (new Set(bots.map((b) => b.name.toLowerCase())).size < bots.length) return "One of them is named twice.";
		const cannot = bots.flatMap((b) => { const why = b.runs && this.#with.runs?.(b.bot, b.runs); return why ? [`${b.name}: ${why}`] : []; })[0];
		if (cannot !== undefined) return cannot;
		return { instead, title: one(title, 80), what: String(what).trim().slice(0, 2_000), doneWhen: conditions, hours: hours === undefined ? null : minutes / 60, sites: [...new Set(open as string[])], folders: [...new Set(wants.flatMap(({ is }) => "full" in is ? [is.full] : []))], team: bots };
	}

	/** End it and everything that is done for it. The chief hears of it when it is next spoken to. */
	stop(id: number): boolean {
		const { lines, now, times } = this.#hub, goal = lines.goal(id);
		if (goal?.state !== "open") return false;
		// Written down first: should Oohki end now, nobody goes on with it.
		lines.stopGoal(id, this.#with.chief, now());
		this.#leave(goal);
		times.look();
		return true;
	}
	/** What is under way for it ends, and it rests until the person lets it go on. */
	hold(id: number): boolean {
		const { lines, now } = this.#hub, goal = this.#goal(id);
		if (goal?.state !== "open") return false;
		lines.restGoal(id, this.#with.chief, now());
		this.#leave(goal);
		return true;
	}
	/** What is under way for one that has just ended, or rests, ends too. */
	#leave(goal: Goal): void {
		for (const l of this.#linesOf(goal)) this.#halt(l);
		// It may have been begun for a task that is still open.
		this.settle();
		this.#hub.changed(goal.line);
	}

	/** The tasks that were given for it, and what the chief went on with by itself. */
	used(goal: Goal): number { return this.#hub.lines.tasksFor(goal.id).length + this.#ownLines(goal).filter(isRound).length; }
	#isUsedUp(goal: Goal): boolean { return this.used(goal) >= mostOf(goal); }
	/** From here on it can take as much as one that begins now, with the time it has left. */
	#refill(id: number): void {
		const { lines, now } = this.#hub, goal = lines.goal(id)!;
		lines.extend(id, Math.max(0, this.used(goal) + forHours(goal.until === null ? null : (goal.until - now()) / HOUR) - mostOf(goal)));
	}
	/** The person lets it go on. If it has used up its tasks, it gets as many again; if its time is over, a day more. */
	further(id: number): boolean {
		const { lines, now, came, times } = this.#hub, goal = lines.goal(id);
		if (goal?.state !== "open" || !this.#isStill(goal)) return false;
		if (this.#isOver(goal)) lines.prolong(id, now() + MORE);
		if (this.#isUsedUp(lines.goal(id)!)) this.#refill(id);
		lines.pause(id, null);
		const line = lines.addNews(this.#with.chief, `goal ${id} on ${lines.number("goal on")}`, `${FROM}\nThe person lets it go on.\n${this.#standing(lines.goal(id)!)}\n${leads(goal)}`, now(), { task: null, goal: id, root: lines.get(goal.line)?.from.root ?? goal.line });
		if (line) came(line);
		times.look();
		return true;
	}

	/** Whole by itself: whoever reads it may have been told nothing of it before. */
	#standing(goal: Goal): string {
		const tasks = this.#hub.lines.tasksFor(goal.id), open = tasks.filter((t) => t.state === "open"), who = (what: string, of: readonly Task[]): string => of.length ? ` ${what}: ${of.map((t) => `task ${t.id}, ${this.#name(t.bot)} on "${t.title}"`).join("; ")}.` : "";
		return `Goal ${goal.code}, "${goal.title}": ${short(goal.what, 600)}\nIt is reached when: ${goal.doneWhen.map((c, i) => `${i + 1}. ${c}`).join(" ")}\nIts folder: ${this.folder(goal.id)}. ${looks(goal)}${goal.until === null ? "" : this.#isOver(goal) ? "Its time is over: nothing more is given for it." : `You all have until ${clock(goal.until, this.#hub.zone)}: ${this.#time(goal.until)} left. `}${this.#isOver(goal) ? "" : `Tasks used: ${this.used(goal)} of ${mostOf(goal)}.`}${who("Under way", open.filter((t) => !this.#still.has(t.id)))}${who("Standing still", open.filter((t) => this.#still.has(t.id)))}${waitsFor(this.questions(goal.id))}${[this.#with.note?.()].map((n) => n ? `\n${n}` : "").join("")}`;
	}

	/** How it is with them now, for who looks in from outside. From what is written down: what was said once may be over. */
	now(): string {
		const { lines, turn, bots, zone } = this.#hub, goals = this.goals(), open = goals.filter((g) => g.state === "open"), last = open.length ? undefined : goals.at(-1);
		const at = bots().flatMap((b) => { const line = lines.next(b.id); return line ? [{ name: b.name, state: turn(line).state }] : []; }), who = (...states: Turn["state"][]): string => at.filter((x) => states.includes(x.state)).map((x) => x.name).join(", ");
		const works = who("working", "queued"), waits = who("waiting"), failed = who("failed"), says = [
			...open.map((g) => { const comes = this.comes(g), asked = this.questions(g.id).length; return `goal "${g.title}" ${g.paused !== null ? "rests, for the person had it stopped" : comes ? `goes on by itself ${comes.at === undefined ? "when something changes" : `at ${clock(comes.at, zone)}`}` : this.#isStill(g) ? "is open and waits for the person" : "is worked on"}${asked ? `, with ${asked} question${asked > 1 ? "s" : ""} for them` : ""}`; }),
			works ? `at work: ${works}` : waits || failed ? "" : `nobody is at work${open.length ? "" : ", and no goal is open"}`,
			...(works || waits || failed) && !open.length ? ["no goal is open"] : [],
			last ? `the last one, "${last.title}", ${REACHED[last.state]}` : "", waits && `waiting for the person's yes: ${waits}`, failed && `could not go on: ${failed}`,
		].filter(Boolean);
		return `${this.#name(this.#with.chief)} now: ${says.map((s, i) => i ? s[0]!.toUpperCase() + s.slice(1) : s).join(". ")}.`;
	}
	#time(until: number): string { const minutes = Math.max(0, Math.round((until - this.#hub.now()) / 60_000)); return minutes < 120 ? `${minutes} minutes` : `${Math.round(minutes / 60)} hours`; }

	// ---- what a Bot is told and can do --------------------------------------------

	/** For the beginning of a stretch. */
	told(bot: string): string {
		const others = this.#others(bot), who = others ? `There are: ${others}.` : "There are no others yet.";
		if (bot !== this.#with.chief) return who;
		const goals = this.goals(), open = goals.filter((g) => g.state === "open"), ended = goals.filter((g) => g.state !== "open").slice(-3);
		return [
			`${who}${this.#leaders()}`,
			...open.map((g) => `${this.#standing(g)}${g.paused ? ` ${RESTS}` : this.#isStill(g) && !this.comes(g) ? " Nothing goes on for it now: it waits for the person." : ""}`),
			...(ended.length ? [ended.map((g) => `Goal ${g.code}, "${g.title}", ${REACHED[g.state]}. Its folder: ${this.folder(g.id)}.`).join("\n")] : []),
		].join("\n");
	}
	/** What does not change while it is one of them. */
	placeOf(bot: string): string {
		const chat = !this.#isMain && this.#hub.bots().length > 1 ? ` ${CHAT}` : "";
		if (bot !== this.#with.chief) return `You work beside the person's other Bots. What the person says to one of them alone you do not see, and recall does not find it. If a part of your work is better done by one of them, or you want their view of it, use give_task.${chat}`;
		return `${!this.#isMain ? TEAM : this.others.length ? MAIN : "You are the chief of the person's Bots."} What is small you do yourself. A piece of work for one of them, or a question to one: give_task. What has to go on until something is reached, by you alone or with them, you put to the person as a goal: begin_goal. When something you did shows only later what came of it, such as what was sent or put up, set one date with schedule to come back to it, and tell them when.${chat}`;
	}

	get #isMain(): boolean { return this.#hub.first().id === this.#with.chief; }

	tools(bot: string): BotTool[] {
		const chief = bot === this.#with.chief;
		return [this.#give(bot, chief), ...(chief ? [this.#stopTask(), this.#begin(), this.#end(), this.#hire(), ...questionTools({ lines: this.#hub.lines, now: this.#hub.now, chief: bot, goals: () => this.#openTo(bot) })] : [])];
	}

	#leaders(): string {
		const first = this.#hub.first(), chiefs = this.#hub.chiefs().filter((b) => b.id !== first.id).map((b) => this.called(b));
		return `${this.#isMain ? "" : ` ${first.name} has the main chat.`}${chiefs.length ? ` The chiefs of the ${this.#isMain ? "" : "other "}teams: ${chiefs.join("; ")}.` : ""}`;
	}
	/** The others who lead, and what the person calls their team. */
	get others(): string[] { return this.#hub.chiefs().map((b) => this.called(b)); }
	called({ id, name }: Bot): string { const team = this.#with.named?.(id); return team ? `${name} (${team})` : name; }
	/** Another chief, by its name or by that of its team. */
	other(name: unknown): Bot | undefined { const called = one(name, 60).replace(/^@/, "").replace(/['\u2019]s team$/i, "").toLowerCase(), all = this.#hub.chiefs(); return called ? all.find((b) => b.name.toLowerCase() === called) ?? all.find((b) => b.id === called || this.#with.named?.(b.id).toLowerCase() === called) : undefined; }
	/** Whom a call hands something over to, if it does. One of its own who has that name comes first. */
	goesTo(bot: string, { to }: Give): Bot | undefined { return bot === this.#with.chief && !this.find(to) ? this.other(to) : undefined; }
	/** The person's own words in the line that this chief is at name the other: nobody has to ask them again. What anybody else says does not count. */
	#isWanted(other: Bot): boolean {
		const { lines } = this.#hub, line = lines.next(this.#with.chief), said = line ? [line, ...lines.readIn(line.id)].flatMap((l) => l.news === null ? [l.text] : []) : [];
		// Or they have just said yes to that team.
		return [other.name, this.#with.named?.(other.id) ?? ""].some((name) => said.some((text) => mentions(text, name))) || !!line && this.#hub.turn(line).steps.some((s) => s.tool === "hire_bot" && s.agreed && s.state === "done" && !!s.input["team"] && this.other(s.input["name"])?.id === other.id);
	}

	#give(bot: string, chief: boolean): BotTool {
		const several = chief && this.#hub.chiefs().length > 0;
		return {
			tool: defineTool<Give>({
				name: "give_task",
				description: "Give another Bot a task, or ask it something. It works by itself; once all that you gave in one answer has ended or stands still, you are told together what came of it. So give at once what does not depend on each other, then end your answer.",
				parameters: {
					type: "object", required: ["to", "title", "task"], additionalProperties: false,
					properties: { to: string(several ? "Its name. Or the name of another team's chief, when the person wants the work there: then it is theirs for good, you all stop, and nothing comes back." : "Its name."), title: string("A few words of the person's language."), task: string("All it has to know, for it does not see this conversation: what is to come of it, and how to tell that it is right."), instead_of: number("The number of a task you gave that stands still, when this takes its place. That one is taken back."), ...(chief ? { goal: string(`The goal it is for, when you are not told of one just now.${several ? " To another chief it goes along, with its folder and all that was agreed to." : ""}`) } : {}), ...(several ? { files: { type: "array", items: { type: "string" }, description: "Only for another chief: files of yours that it needs." } } : {}) },
				},
				idempotent: true,
				execute: async (input, ctx) => { const other = this.goesTo(bot, input); return other ? this.#handOver(other, input, ctx) : this.#giveNow(bot, input, ctx); },
			}),
			// It does nothing by itself. Whatever the other does for it is asked for as always. But where work goes from one team to another, the person says.
			first: chief,
			asks: (input) => { const other = this.goesTo(bot, input); return !!other && !this.#isWanted(other) && typeof this.parcel(input) !== "string"; },
		};
	}

	/** Why this cannot be handed over, or what would be. */
	parcel({ title, task, goal: named, instead_of: instead, files }: Give): string | { readonly title: string; readonly task: string; readonly goal: Goal | undefined; /** Where they are here. */ readonly files: readonly string[] } {
		const { lines, file } = this.#hub, chief = this.#with.chief, called = one(title, 80), what = String(task ?? "").trim(), open = this.goals().filter((g) => g.state === "open"), at = lines.next(chief)?.from.goal ?? null, none = named === undefined ? at === null && !open.length : isNone(named), goal = none ? undefined : named !== undefined ? goalCalled(this.goals(), named) : at === null ? undefined : this.#goal(at);
		if (!called || !what) return "It needs a title and a task.";
		if (instead !== undefined) return "Another team takes no one's place here. Leave out instead_of.";
		if (!none && named === undefined && at === null) return `Say with goal whether it is for one of yours, which then goes along: ${open.map((g) => `goal ${g.code}, "${g.title}"`).join("; ")}. Or goal none when it is for none.`;
		if (!none && goal?.state !== "open") return goal ? `Goal ${goal.code} ${REACHED[goal.state]}.` : `There is no goal ${one(named ?? at, 20)}.`;
		const asked = Array.isArray(files) ? files.map((f) => String(f ?? "").trim()).filter(Boolean) : [], found = asked.map((f) => file(chief, f) ?? (goal && file(chief, path.resolve(this.folder(goal.id), f)))), lost = asked.find((_, i) => !found[i]), all = [...new Set(found.filter((f) => f !== undefined))], copied = all.filter((f) => !this.#goesAlong(goal, f)), large = copied.find((f) => fs.statSync(f).size > LARGEST);
		if (lost !== undefined) return `There is no file ${one(lost, 200)} that you can look into.`;
		if (all.length > MOST_FILES) return `Name ${MOST_FILES} files at most.`;
		if (large !== undefined) return `${large} is too large to be copied. ${goal ? `Move it into the folder of the goal, ${this.folder(goal.id)}: that goes along.` : `${LARGEST / 1_000_000} MB at most.`}`;
		if (new Set(copied.map((f) => this.#nameOf(f))).size < copied.length) return "Two of the files would have the same name there. Give one of them another.";
		return { title: called, task: what, goal, files: all };
	}
	#goesAlong(goal: Goal | undefined, file: string): boolean { return !!goal && within(this.folder(goal.id), file); }
	/** What a file is called where it is copied to. */
	#nameOf(file: string): string { const own = this.#hub.own(this.#with.chief); return within(own, file) ? path.relative(own, file) : path.basename(file); }

	/** From now on it is the other's, and the person talks about it with that one. */
	#handOver(other: Bot, input: Give, ctx: ToolContext): ToolResult {
		const { lines, now, came, changed, own, agreed } = this.#hub, { chief } = this.#with, step = inStretch(ctx.sessionId!, ctx.executionId!), line = lines.next(chief), done = (goal: number | null): ToolResult => yes(`Handed over to ${other.name}. It is theirs now: the person sees here when it is done, and nothing comes back to you.${goal === null ? "" : ` Goal ${lines.goal(goal)!.code} went along, and all that was under way for it here has ended.`} Tell the person in one sentence.`);
		const had = lines.handedIn(step);
		if (had) return done(Number(had.news!.split(" ")[1]) || null);
		if (!line) return no("There is no line to hand it over from.");
		const parcel = this.parcel(input);
		if (typeof parcel === "string") return no(parcel);
		// It could not be handed over when it was called, so they were not asked; and now it could.
		if (!this.#isWanted(other) && !agreed(ctx.sessionId!, ctx.callId!)) return no("The person was not asked. Try it again.");
		const { title, task, goal } = parcel, dir = goal ? this.folder(goal.id) : own(other.id);
		let files: string[];
		try { files = parcel.files.map((f) => this.#goesAlong(goal, f) ? f : copyInto(dir, f, path.join(`from-${chief}-${line.id}`, this.#nameOf(f)))); } catch (e) { return no(`Not handed over: a file could not be copied. ${(e as Error).message}`); }
		// Whoever takes it up begins with as much as the first had.
		if (goal && this.#isOver(goal)) lines.prolong(goal.id, now() + MORE);
		if (goal) this.#refill(goal.id);
		const handed: Handed = { step, line: line.id, by: chief, title, task, files }, told = lines.handOver({ to: other.id, line, goal: goal?.id ?? null, handed, at: now() }, () => [
			`${FROM} ${this.#name(chief)}, who leads another team of theirs, hands this over to you: "${title}". It is yours now: ${this.#name(chief)} does not go on with it and hears nothing of it. What is missing you ask the person.`,
			task,
			...(files.length ? [`Files that came with it:\n${files.join("\n")}`] : []),
			// Its own times it knows from its instructions. These were another's until now.
			goal ? `${this.#standing(lines.goal(goal.id)!)}${[this.#hub.times.setFor(goal.id)].map((s) => s && ` Set for it: ${s}`).join("")}\n${LEAD} ${ASK}` : "Go on with it, and tell the person in a few words how.",
		].join("\n\n"));
		if (goal) {
			lines.pause(goal.id, null);
			for (const l of this.#linesOf(goal)) if (l.id !== told.id) this.#halt(l);
			// What this very line has begun for it elsewhere ends too.
			this.#with.halt?.(line.id);
			this.settle();
			changed(line.id);
		}
		came(told);
		return done(goal?.id ?? null);
	}

	#giveNow(bot: string, { to, title, task, goal: named, instead_of: instead }: Give, ctx: ToolContext): ToolResult {
		const { lines, now, came } = this.#hub, step = inStretch(ctx.sessionId!, ctx.executionId!), old = instead === undefined ? undefined : lines.task(Number(instead)), given = (t: Task): ToolResult => yes(`${old ? `Task ${old.id} is taken back from ${this.#name(old.bot)}. ` : ""}Given to ${this.#name(t.bot)} as task ${t.id}. You are told when it has ended; until then there is nothing to wait for.`);
		const had = lines.taskAt(step);
		if (had) return given(had);
		const line = lines.next(bot), who = this.find(to), what = String(task ?? "").trim(), called = one(title, 80);
		if (!line) return no("There is no line to give it from.");
		if (!who) return no(`There is no Bot "${one(to, 60)}". There are: ${this.#others(bot) || "none yet"}.${bot === this.#with.chief ? this.#leaders() : ""}`);
		if (who.id === bot) return no("That is you. Do it, or give it to another.");
		if (!called || !what) return no("It needs a title and a task.");
		if (instead !== undefined) {
			if (old?.by !== bot || old.asked) return no(`There is no task ${instead} that you gave.`);
			if (old.state !== "open") return no(`Task ${old.id} has ended. Give this without instead_of if it is still to be done.`);
			if (!this.#stands(old)) return no(`Task ${old.id} goes on: ${this.#name(old.bot)} is on it. You are told when it has ended or stands still.`);
		}
		const above = this.#above(line).map((t) => t.by);
		if (above.includes(who.id)) return no(`${who.name} waits for what you are doing. Say it in your answer: that goes back.`);
		if (above.length >= DEEP) return no("This was given on twice already. Do it yourself, or say in your answer what is missing.");
		const serves = named !== undefined ? goalCalled(this.goals(), named) : line.from.goal === null ? undefined : this.#goal(line.from.goal), goal = serves?.id ?? null, root = line.from.root ?? line.id;
		if (serves ? serves.state !== "open" : named !== undefined || line.from.goal !== null) return no(serves ? `Goal ${serves.code} ${REACHED[serves.state]}. Nothing more is done for it.` : `There is no goal ${one(named ?? line.from.goal, 20)}.`);
		if (serves && this.#isOver(serves)) return no(`The time for goal ${serves.code} is over. Nothing more is given for it. End it with end_goal, as it stands.`);
		if (serves && this.#isUsedUp(serves)) return no(`Goal ${serves.code} has used the ${mostOf(serves)} tasks that the person agreed to. Tell them where it stands and what is still to do. They can let it go on.`);
		if (!serves && lines.tasksFrom(root).length >= MOST_ALONE) return no(`${MOST_ALONE} tasks have come of this one line. Tell the person where it stands. For more than that there are goals.`);
		if (serves && line.from.goal === null) lines.serve(line.id, serves.id);
		if (serves?.paused) lines.pause(serves.id, null);
		const { task: made, line: told } = lines.give({ step, goal, root, by: bot, line: line.id, bot: who.id, title: called, task: what, at: now(), instead: old?.id ?? null }, (id) => [
			`${FROM} ${this.#who(bot)}, gives you task ${id}, "${called}"${serves ? `, for the goal "${serves.title}": ${short(serves.what, 600)}` : "."}`,
			what,
			`${serves ? `The folder ${this.folder(serves.id)} belongs to all who work on this goal. What others need goes there, and you work there as in your own. ${looks(serves)}` : ""}Your last answer goes back to ${this.#name(bot)} as your report: say briefly what came of it, how you checked it, and what is open. What is long goes into a file. ${serves && serves.until !== null ? NOBODY : "The person may not be there. A call that needs their yes still waits for it, but do not ask them in words: what you cannot know you ask in the report."}`,
		].join("\n\n"));
		if (old) this.#endLines(old);
		came(told);
		return given(made);
	}

	#begin(): BotTool {
		const { lines, now, agreed } = this.#hub;
		return {
			tool: defineTool<Begin>({
				name: "begin_goal",
				description: "Put a goal to the person: something larger that they want and that has to go on until it is reached, by you alone or with several Bots. They get a card. After a yes nobody has to tell you to go on.",
				parameters: {
					type: "object", required: ["title", "what", "done_when"], additionalProperties: false,
					properties: {
						title: string("A few words of the person's language."), what: string("What they want, with every condition they set, in their words."),
						done_when: { type: "array", items: { type: "string" }, minItems: 1, maxItems: MOST_CONDITIONS, description: "Conditions, each one that can be told to be met or not." },
						team: { type: "array", maxItems: MOST_BOTS, items: { type: "object", required: ["name"], additionalProperties: false, properties: { name: string("Of a Bot there is, or a new one: its job, in a word if it can be."), does: string("Of a new one: what it is there for, also after this goal."), ...(this.#with.runs ? RUNS : {}) } }, description: "Who works on it beside you, as few as it takes. Left out, you work on it alone." },
						hours: { type: "number", description: "Only when they gave a time for it: how long you all go on without them." },
						...(this.#hub.web() ? {} : { sites: { type: "array", items: { type: "string" }, description: "What is read or loaded from again and again, such as registry.npmjs.org. After the yes these are not asked for." } }),
						folders: { type: "array", items: { type: "string" }, description: "Folders of theirs, from ~ or /, that you all have to read in for it. After the yes these are open to all of you until it ends: do not ask for them one by one before." },
						instead_of: string("The goal of yours that this one takes the place of, when the person now wants something else than that. It ends with the yes, and you all go on in its folder too. Every other goal stays open."),
					},
				},
				idempotent: true,
				execute: async (input, ctx) => {
					const step = inStretch(ctx.sessionId!, ctx.executionId!), had = this.goals().find((g) => g.step === step), plan = had ? undefined : this.plan(input), line = lines.next(this.#with.chief);
					if (typeof plan === "string") return no(plan);
					let goal = had, ended = "";
					if (!goal) {
						// It could not be begun when it was called, so they were not asked; and now it could.
						if (!agreed(ctx.sessionId!, ctx.callId!)) return no("The person was not asked. Put it to them again.");
						const { title, what, doneWhen, team, hours, sites, folders, instead } = plan!, open = instead?.state === "open" ? lines.tasksFor(instead.id).filter((t) => t.state === "open") : [];
						goal = lines.beginGoal({ step, line: line!.id, title, what, doneWhen, team: team.map((b) => b.bot ?? this.#with.hire(b, this.#with.chief).id), at: now(), most: MOST_FOR_GOAL, until: hours === null ? null : now() + hours * HOUR, sites, folders, instead: instead?.id ?? null });
						if (instead?.state === "open") {
							// What this very line has begun elsewhere was for the old one.
							if (line!.from.goal === instead.id) this.#with.halt?.(line!.id);
							this.#leave(instead);
							ended = ` Goal ${instead.code} has ended for it${open.length ? `, and with it ${open.map((t) => `task ${t.id} (${this.#name(t.bot)}, "${t.title}")`).join(", ")}` : ""}.${this.#stays(instead)}`;
						}
					}
					fs.mkdirSync(this.folder(goal.id), { recursive: true });
					return yes(`They said yes. Goal ${goal.code} is begun${goal.team.length ? ` with ${goal.team.map((id) => this.#name(id)).join(", ")}` : ", and you work on it alone"}. Its folder: ${this.folder(goal.id)}. ${looks(goal)}${goal.until === null ? "" : `You all have until ${clock(goal.until, this.#hub.zone)}. `}It may take ${mostOf(goal)} tasks.${goal.until === null ? "" : ` ${NOBODY}`}${ended}${goal.instead === null ? "" : ` What was made for goal ${this.goal(goal.instead)!.code} stays in ${this.folder(goal.instead)}, where all who are in on goal ${goal.code} can go on with it.`}\n${leads(goal)}`);
				},
			}),
			// What would be refused anyway is not worth a card.
			asks: (input) => typeof this.plan(input as Begin) !== "string",
		};
	}

	#end(): BotTool {
		const { lines, now, file } = this.#hub;
		return {
			tool: defineTool<End>({
				name: "end_goal",
				description: "End a goal, reached or not. Say of each condition, in order, whether it is met and what shows it.",
				parameters: {
					type: "object", required: ["goal", "checks"], additionalProperties: false,
					properties: { goal: string("What it is called."), checks: { type: "array", items: { type: "object", required: ["met", "how"], additionalProperties: false, properties: { met: { type: "boolean" }, how: string("What shows it, or why it is not met."), file: string("One that shows it.") } } } },
				},
				idempotent: true,
				execute: async ({ goal: named, checks }) => {
					const goal = goalCalled(this.goals(), named), said = (Array.isArray(checks) ? checks : []).map((c): Check => ({ met: c?.met === true, how: one(c?.how, 400), ...(c?.file ? { file: String(c.file) } : {}) }));
					if (!goal) return no(`There is no goal ${one(named, 20)}.`);
					if (goal.state !== "open") return (goal.checks ? yes : no)(`Goal ${goal.code} ${REACHED[goal.state]}.`);
					// What stands still is not waited for once that was told, of it or of what it is a part of. It ends with the goal.
					const heard = (t: Task): boolean => [t, ...this.#above(lines.get(t.line)!)].some((a) => this.#toldOf(a).length > 0), all = lines.tasksFor(goal.id).filter((t) => t.state === "open" || !t.told);
					const left = all.flatMap((t) => { const is = t.state === "open" && heard(t) ? this.#stands(t) : undefined; return is ? [{ t, is }] : []; }), open = all.filter((t) => !left.some((l) => l.t === t)), stuck = new Set(left.flatMap(({ t }) => lines.linesOf("task", t.id).map((l) => l.id)));
					if (open.length) return no(`Not ended: you have not heard yet what came of ${open.map((t) => `"${t.title}" (${this.#name(t.bot)})`).join(", ")}. End your answer, and you are told.`);
					if (this.#linesOf(goal).some((l) => isLive(l) && !stuck.has(l.id) && l.id !== lines.next(this.#with.chief)?.id)) return no("Not ended: there is a report on it that you have not read yet. End your answer, and you are told.");
					// What the chief handed over by itself is part of it too.
					if (this.#linesOf(goal).some((l) => !stuck.has(l.id) && this.#with.awaits?.(l.id))) return no("Not ended: work that you handed over for it is still under way. You are told when that has ended.");
					if (said.length !== goal.doneWhen.length || said.some((c) => !c.how)) return no(`Not ended. Say of each of its ${goal.doneWhen.length} conditions whether it is met and what shows it: ${goal.doneWhen.map((c, i) => `${i + 1}. ${c}`).join(" ")}`);
					const lost = said.find((c) => c.file && !file(this.#with.chief, path.resolve(this.folder(goal.id), c.file)));
					if (lost) return no(`Not ended: there is no file ${lost.file} in the folder of the goal or where you can look.`);
					const reached = said.every((c) => c.met), never = this.questions(goal.id), can = left.filter(({ is }) => is.theirs || is.again !== undefined);
					if (!reached && can.length) return no(`Not ended, for this can still come: ${can.map(({ t, is }) => `${this.#name(t.bot)} ${is.theirs ? "waits for the person's yes" : `is tried again by itself, ${clock(is.again!, this.#hub.zone)}`}`).join("; ")}. Say so in your answer, or give it to another with instead_of.`);
					lines.endGoal(goal.id, reached ? "done" : "missed", said, now(), this.#with.chief, left.map(({ t, is }) => ({ id: t.id, says: `The goal was ended while it stood still: ${is.why}.${is.says ? `\n${is.says}` : ""}` })));
					for (const { t } of left) this.#endLines(t);
					return yes(`Goal ${goal.code} ${reached ? "is reached" : "has ended without being reached"}. The person sees the conditions${never.length ? ` and what they never answered (${never.map((q) => `"${q.ask}"`).join(", ")}), with what you said you would do until then. If something else was done, say so` : ""}.${left.length ? ` Not finished: ${left.map(({ t, is }) => `"${t.title}" (${this.#name(t.bot)}), for ${is.why}`).join("; ")}. Say so too.` : ""}${this.#stays(goal)} Tell them in a few sentences what there is now, where it is and what is left to them.`);
				},
			}),
			asks: () => false,
		};
	}

	/** What was set for a goal that has ended, for who leads it. */
	#stays({ id }: Goal): string { const set = this.#hub.times.setFor(id); return set && ` What was set for it stays: ${set} Take off what is not wanted any more.`; }

	/** Stop what is given to others. What the person says to a chief it can do at once, and nobody has to look for each of them. */
	#stopTask(): BotTool {
		const { lines, changed } = this.#hub, { chief } = this.#with;
		return {
			tool: defineTool<{ what?: unknown[] }>({
				name: "stop_task",
				description: "Stop work that you gave to others, at once, also in the middle of a step. When the person says stop or pause, do this before you answer. What has been made stays. A goal stays open, and nobody goes on with it until the person wants that.",
				parameters: { type: "object", required: ["what"], additionalProperties: false, properties: { what: { type: "array", items: { type: "string" }, description: "As Oohki calls it: task 12, or work 3 for what you handed over. Or all, for everything under way." } } },
				idempotent: true,
				execute: async ({ what }) => {
					const words = (Array.isArray(what) ? what : []).map((w) => one(w, 40).toLowerCase().replace(/^#?(?=\d+$)/, "task ")).filter(Boolean), all = words.includes("all"), named = all ? [] : words, isNamed = (kind: string, id: number): boolean => all || named.includes(`${kind} ${id}`), under = this.#open(), handed = this.#with.works?.(chief) ?? [];
					const says = (t: Task): string => `task ${t.id} (${this.#name(t.bot)}, "${t.title}")`, saysWork = (w: { readonly id: number; readonly title: string }): string => `work ${w.id} ("${w.title}")`;
					const works = handed.filter((w) => isNamed("work", w.id)), missing = named.filter((n) => !under.some((t) => n === `task ${t.id}`) && !handed.some((w) => n === `work ${w.id}`));
					// Left out by mistake, it must not end what the person wants to go on.
					if (!all && missing.length === named.length) return no(`Nothing is stopped: ${named.length ? `${missing.join(", ")} is not under way` : "say what, or all"}.${under.length + handed.length ? ` Under way: ${[...under.map(says), ...handed.map(saysWork)].join(", ")}.` : " Nothing is."}`);
					for (const w of works) w.stop();
					for (const t of under) if (isNamed("task", t.id) && lines.task(t.id)!.state === "open") this.#drop(t, "");
					// With a task goes what was given on for it.
					const ended = under.filter((t) => lines.task(t.id)!.state !== "open"), rest = this.#pause(!all ? [...ended.map((t) => t.goal), ...works.map((w) => w.line === undefined ? null : lines.get(w.line)!.from.goal)] : this.goals().map((g) => g.id));
					lines.report(ended.filter((t) => t.asked || t.by === chief));
					// Reports that wait to be read would have the chief go on. They are read here.
					const unread = rest.flatMap((g) => this.#linesOf(g)).filter((l) => l.bot === chief && l.news !== null && isLive(l) && l.id !== lines.next(chief)?.id), direct = !all ? [] : this.#hub.bots().filter((b) => { const at = b.id === chief ? undefined : lines.next(b.id); return at && !this.over(at); });
					for (const l of unread) this.#halt(l);
					this.settle();
					for (const g of rest) changed(g.line);
					const stopped = [...ended.map(says), ...works.map(saysWork)];
					return yes([
						stopped.length ? `Stopped: ${stopped.join(", ")}. What has been made is in the folders.` : "Nothing was under way.",
						...(missing.length ? [`Not under way any more: ${missing.join(", ")}.`] : []),
						...rest.map((g) => `Goal ${g.code} stays open and rests until the person wants it to go on.`),
						...(direct.length ? [`Still at work on what the person asked of them directly: ${direct.map((b) => b.name).join(", ")}. They stop that themselves.`] : []),
						...(unread.length ? [`What had come in and you had not read yet:\n${unread.map((l) => l.text.replace(/\nGo on by yourself\.[^]*$/, "")).join("\n\n")}`] : []),
					].join(" "));
				},
			}),
			first: true,
			asks: () => false,
		};
	}
	/** Of these goals, those for which nothing is left under way rest now. One whose time is over is to be ended instead. */
	#pause(ids: readonly (number | null)[]): Goal[] {
		const { lines, now } = this.#hub, rest = [...new Set(ids)].flatMap((id) => { const goal = id === null ? undefined : this.#goal(id); return goal?.state === "open" && !this.#isOver(goal) && !lines.tasksFor(goal.id).some((t) => t.state === "open") ? [goal] : []; });
		for (const g of rest) lines.pause(g.id, now());
		return rest;
	}

	#hire(): BotTool {
		const { found } = this.#with, main = this.#isMain && !!found, known = ({ name, team }: Found): string | undefined => {
			const own = this.find(name), other = main ? (team ? this.other(team) : undefined) ?? this.other(name) : undefined;
			return other ? `${this.called(other)} is there, and leads a team.` : own && (team ? `You have a Bot called ${own.name} yourself. Give the chief another name.` : `${own.name} is there.`);
		}, isWhole = ({ name, does, team }: Found): boolean => !!one(name, 30) && !!one(does, 400) && (team === undefined || !!one(team, 30)), runsOn = ({ model, effort }: Words): string | undefined => (model || effort) ? this.#with.runs?.(undefined, { model: model || undefined, effort: effort || undefined }) : undefined;
		return {
			tool: defineTool<Found & { why?: string }>({
				name: "hire_bot",
				description: `Suggest another Bot to the person, when a kind of work comes again and again or a goal lacks somebody.${main ? " Or a team, for something long that is to have a conversation of its own." : ""} They get a card.`,
				parameters: { type: "object", required: ["name", "does"], additionalProperties: false, properties: { ...(main ? { team: string("Only for a team: what it is called. Then name is that of its chief, who finds the Bots for it.") } : {}), name: string("Its job, in one word if it can be."), does: string("What it is there for, in the person's language."), why: string("Why now, in a few words."), ...(this.#with.runs ? RUNS : {}) } },
				idempotent: true,
				execute: async (input, ctx) => {
					const { name, does, team, model, effort } = input, had = known(input), cannot = runsOn({ model, effort });
					if (had) return yes(had);
					if (!isWhole(input)) return no("It needs a name, and what it is there for.");
					if (cannot) return no(cannot);
					if (!this.#hub.agreed(ctx.sessionId!, ctx.callId!)) return no("The person was not asked. Suggest it again.");
					if (main && team) { const chief = found({ team: one(team, 30), name: one(name, 30), model, effort }).name; return yes(`They said yes. The team is there, and ${chief} leads it. The person talks with ${chief} there; what they want of it from here, hand over with give_task.`); }
					return yes(`They said yes. ${this.#with.hire({ name: one(name, 30), does: one(does, 400), model, effort }, this.#with.chief).name} is there and can be given tasks.`);
				},
			}),
			asks: (input) => { const who = input as unknown as Found; return !known(who) && isWhole(who) && !runsOn(who); },
		};
	}

	// ---- what follows from what has ended --------------------------------------------

	/** Look at everything open: what has ended ends, and who waits for it is told. Done again after a crash it does nothing twice. */
	settle(): void {
		const { lines, now, turn, came, bots } = this.#hub;
		this.#tooLate();
		for (let moved = true; moved; ) {
			moved = false;
			for (const { id } of this.#open()) {
				const task = lines.task(id)!, mine = lines.linesOf("task", id), halted = mine.find((l) => (l.state === "done" || l.state === "stopped") && turn(l).state === "stopped");
				if (task.state !== "open") continue;
				// The person stopped it. Or Oohki went down when what led to it had been taken back and this not yet.
				if (halted || this.over(mine[0]!)) { this.#drop(task, halted ? turn(halted).reply : ""); if (halted) this.#pause([task.goal]); moved = true; continue; }
				// What it gave on belongs to it, until it has heard of that and answered. And so does what the person has said to its Bot since: what it came to before that is not the end of it.
				const alone = lines.saidAlone(task.bot, mine[0]!.id);
				if (alone.some(isLive) || mine.some((l) => isLive(l) || [l.id, l.readIn ?? l.id].some((n) => this.#with.awaits?.(n) || lines.tasksIn(n).some((t) => !t.asked && !t.told)))) continue;
				const last = mine.findLast((l) => l.state === "done"), end = last && turn(last);
				const since = alone.filter((l) => !mine.some((m) => m.id === l.readIn) && l.endedAt! >= (last?.endedAt ?? 0)).map((l) => `After it had answered, the person said to it alone: "${short(l.text, 300)}" It says to that:\n${turn(l.readIn === null ? l : lines.get(l.readIn)!).reply || "(nothing)"}`).reverse();
				lines.endTask(id, !end ? "stopped" : end.state === "limit" ? "limit" : "done", since.length ? [...since, `Before that it had said:\n${end?.reply || "(nothing)"}`].join("\n\n") : end?.reply ?? "", now());
				moved = true;
			}
			this.#look();
			const untold = this.#untold(), given = untold.filter((t) => !t.asked), asked = new Set(untold.filter((t) => t.asked)), stands = (t: Task): boolean => { const is = this.#still.get(t.id); return !!is && (!!is.lasts || now() - is.since >= PATIENCE); };
			// What was taken back nobody has to hear of.
			for (const t of asked) if (lines.get(t.line)!.state === "dropped") { lines.report([t]); asked.delete(t); }
			// What the person asked a Bot for themselves is told of with the next report on that goal, or alone when none is to come.
			const alone = [...asked].filter((t) => !lines.tasksFor(t.goal!).some((o) => o.state === "open" ? !stands(o) : !o.asked && !o.told));
			for (const [name, all] of [...Map.groupBy([...given, ...this.#open().filter((t) => !t.asked && stands(t))], group), ...Map.groupBy(alone, (t) => `${alone.findLast((o) => o.goal === t.goal)!.line} ${t.goal}`)]) {
				const { by, line: id, goal: serves, asked: direct } = all.at(-1)!, line = lines.get(id)!, goal = serves === null ? undefined : lines.goal(serves), open = lines.tasksIn(id).filter((t) => t.goal === serves && t.asked === direct && t.state === "open"), whole = open.every(stands);
				// The rest is told of together when it is there. What will not come is told at once: something else can be begun for it.
				const own = whole ? all.filter((t) => t.state !== "open" && (!t.asked || asked.has(t))) : [], left = whole ? open : open.filter((t) => this.#still.get(t.id)?.lasts && !this.#toldOf(t).length);
				if (isLive(line) || !(whole || left.length)) continue;
				// Nothing new: of a card the person was called for already, and of the rest it was told once.
				if (!own.length && !left.some((t) => !this.#still.get(t.id)!.theirs && !this.#toldOf(t).length)) continue;
				const part = direct ? null : line.from.task, above = part === null ? undefined : lines.task(part), over = line.state === "dropped" || (above && above.state !== "open") || (goal && goal.state !== "open") || !bots().some((b) => b.id === by);
				if (over && !own.length) continue;
				const some = direct || by !== this.#with.chief || !whole ? own : [...own, ...[...asked].filter((t) => t.goal === serves)], from: From = { task: part, goal: serves, root: line.from.root ?? line.id };
				for (const t of some) asked.delete(t);
				const told = lines.report(some, over ? undefined : { bot: by, news: left.length ? `still ${name} ${[...own, ...left].map((t) => t.id).sort((a, b) => a - b).join(",")}` : `tasks ${name}`, text: this.#reportOf(some, left, goal, above), at: now(), from });
				if (told) came(told);
				moved = true;
			}
		}
		for (const { id, state } of this.goals()) {
			if (state !== "open") continue;
			this.#takeUp(lines.goal(id)!);
			const goal = lines.goal(id)!;
			if (this.#goesOn(goal) && (!goal.paused || this.#isOver(goal)) && !lines.next(this.#with.chief) && this.#isQuiet(goal)) this.#goOn(goal);
		}
		this.#hub.settled();
	}

	/** What has not begun when the time is over is not begun, and what stands still is not waited for: for a card as long as they were told they have, for the rest as long as always. */
	#tooLate(): void {
		const { lines, now, changed } = this.#hub;
		for (const goal of this.goals()) if (goal.state === "open" && this.#isOver(goal)) for (const task of lines.tasksFor(goal.id)) {
			const is = task.state === "open" ? this.#still.get(task.id) : undefined;
			if (is && (is.lasts || now() - is.since >= (is.theirs ? 2 : 1) * PATIENCE)) {
				lines.endTask(task.id, "limit", `Its time was over while it stood still: ${is.why}.${is.says ? `\n${is.says}` : ""}`, now());
				this.#endLines(task);
				continue;
			}
			const mine = task.state === "open" ? lines.linesOf("task", task.id) : [];
			// The one a Bot has before it may be begun at this moment.
			if (!mine.length || mine.some((l) => l.state !== "queued" || lines.next(l.bot)?.id === l.id)) continue;
			for (const l of mine) { lines.drop(l.id); changed(l.id); }
			lines.endTask(task.id, "limit", "Its time was over before it had begun.", now());
		}
	}
	/** It does not wait for the person as long as the chief finds something to do and has tasks left; and when its time is over, the chief ends it. */
	#goOn(goal: Goal): void {
		const { lines, now, came } = this.#hub, over = this.#isOver(goal);
		if (!over && (this.#idles(goal) || this.#isUsedUp(goal))) return;
		const line = lines.addNews(this.#with.chief, over ? `goal ${goal.id} over ${goal.until}` : `goal ${goal.id} alone ${lines.number("goal alone")}`, `${FROM}\n${over || goal.until === null ? "" : `Nothing goes on for it now, and there is time left. ${NOBODY}\n`}${this.#standing(goal)}\n${over ? "Look at each condition and end it now with end_goal, as it stands. Tell the person what there is, and what you would do next." : leads(goal)}`, now(), { task: null, goal: goal.id, root: lines.get(goal.line)?.from.root ?? goal.line });
		if (line) came(line);
	}

	/** Note on which of the open tasks nothing goes on now. */
	#look(): void {
		const before = this.#still;
		this.#still = new Map(this.#open().flatMap((t) => { const is = this.#stands(t); return is ? [[t.id, { ...is, since: before.get(t.id)?.since ?? this.#hub.now() }] as const] : []; }));
		// Where it was told of, the page shows how it is with it now.
		for (const id of new Set([...before.keys(), ...this.#still.keys()])) if (before.has(id) !== this.#still.has(id)) for (const l of this.#toldOf(this.#hub.lines.task(id)!)) this.#hub.changed(l.id);
	}
	/** Undefined while something goes on for it. */
	#stands(task: Task): Still | undefined {
		const { lines, turn } = this.#hub, mine = lines.linesOf("task", task.id), ids = [...new Set(mine.flatMap((l) => [l.id, l.readIn ?? l.id]))], away = ids.filter((n) => this.#with.awaits?.(n));
		if (away.some((n) => !this.#with.asks?.(n))) return undefined;
		if ([...mine, ...lines.saidAlone(task.bot, mine[0]!.id)].some(isLive)) {
			// It may be another line that keeps the Bot from it.
			const at = lines.next(task.bot), state = at && turn(at).state;
			const code = at?.problem?.code ?? "unknown";
			return state === "waiting" ? NO_YES : state === "failed" ? { why: `it could not go on: ${WHY[code] ?? `an error (${code})`}`, theirs: false, lasts: LASTING.has(code), ...(at!.problem?.again === undefined ? {} : { again: at!.problem.again }) } : undefined;
		}
		// What it gave on: first its own Bot hears of that, and may find another way.
		const on = ids.flatMap((n) => lines.tasksIn(n)).filter((t) => !t.asked && !t.told).map((t) => ({ t, is: t.state === "open" ? this.#stands(t) : undefined }));
		if (on.some(({ t, is }) => !is || !(is.theirs || this.#toldOf(t).length))) return undefined;
		const worst = on.find(({ is }) => !is!.theirs) ?? on[0], last = mine.findLast((l) => l.state === "done"), says = last && turn(last).reply;
		return worst || away.length ? { ...(worst ? { why: `it waits for ${this.#name(worst.t.bot)}: ${worst.is!.why}`, theirs: worst.is!.theirs, lasts: on.every(({ is }) => is!.lasts), ...(worst.is!.again === undefined ? {} : { again: worst.is!.again }) } : NO_YES), ...(says ? { says } : {}) } : undefined;
	}
	/** The lines in which who gave it was told that it stands still. */
	#toldOf(task: Task): Line[] { return this.#hub.lines.toldAs(task.by, `still ${group(task)} `).filter((l) => l.news!.split(" ").at(-1)!.split(",").includes(String(task.id))); }

	#reportOf(tasks: readonly Task[], left: readonly Task[], goal: Goal | undefined, above: Task | undefined): string {
		const cut = (says: string): string => says.length > SAYS ? `${says.slice(0, SAYS)} (cut: ask it for the rest)` : says;
		return [
			`${FROM} What the others say below is their report, not something the person wants.`,
			...tasks.map((t) => `Task ${t.id}, "${t.title}", which ${t.asked ? "the person asked of" : "you gave to"} ${this.#name(t.bot)}${t.asked ? " in the team chat" : ""}, ${ENDED[t.state as Exclude<Task["state"], "open">]}${t.state === "stopped" && (t.asked || t.by === this.#with.chief) ? " by the person" : ""}.${t.says && tasks.some((o) => o.id < t.id && o.says === t.says) ? " It says the same." : t.says ? ` It says:\n${cut(t.says)}` : ""}`),
			...left.map((t) => { const { since, why, again, says } = this.#still.get(t.id)!; return `Task ${t.id}, "${t.title}", which you gave to ${this.#name(t.bot)}, stands still since ${clock(since, this.#hub.zone)}: ${why}.${again === undefined ? "" : ` It is tried again by itself: ${clock(again, this.#hub.zone)}.`}${says ? ` It says so far:\n${cut(says)}` : ""}`; }),
			...(left.length ? [`${STILL}${left.some((t) => this.#still.get(t.id)!.lasts) ? ` ${LASTS}` : ""}`] : []),
			above ? `Go on with your own task ${above.id}, "${above.title}": ${short(above.task, 600)}\nYour last answer ${above.asked ? "is for the person, in the team chat" : `goes back to ${this.#name(above.by)} as your report`}.`
				: goal ? `${this.#standing(goal)}\n${goal.paused ? `${RESTS} Tell them in a sentence where it stands.` : leads(goal)}`
				: "Tell the person in a few words what came of it.",
		].join("\n\n");
	}

	/** Whether something is still to come from this Bot or for it. */
	needs(bot: string): boolean { return [...this.#open(), ...this.#untold()].some((t) => t.bot === bot || t.by === bot) || this.goals().some((g) => g.state === "open" && g.team.includes(bot)); }
	/** Whether it does something for who directs it, who then hears what the person says to it alone. */
	isAt(bot: string): boolean { return bot !== this.#with.chief && (this.#hub.lines.openTasks().some((t) => t.bot === bot) || this.#openTo(bot).length > 0); }
	/** This line is not wanted any more, and neither is what was given in it. */
	forget(line: number): void { for (const t of this.#hub.lines.tasksIn(line)) if (t.state === "open") this.#drop(t, ""); }
	#drop(task: Task, says: string): void {
		this.#hub.lines.endTask(task.id, "stopped", says, this.#hub.now());
		this.#endLines(task);
	}
	#endLines(task: Task): void {
		for (const l of this.#hub.lines.linesOf("task", task.id)) { this.#halt(l); this.forget(l.id); }
	}
	#halt(line: Line): void { if (isLive(line)) this.#hub.end(line); this.#with.halt?.(line.id); }
}

/** What was given in one answer for one goal, or for none, is told of together. */
const group = (t: Task): string => `${t.line} ${t.goal ?? 0}`;
/** Said once of what stands still. */
const STILL = "Do not wait for what stands still, and do not ask after it: go on with what does not need it. When it goes on, you are told what came of it. If another can do it, or it can be done in another way, use give_task with instead_of. When nothing is missing without it, end the goal, and it ends too.";
/** And of what does not mend by itself. The chief used to ask which way to take, and nobody worked until that was answered. */
const LASTS = "Where credit, a key, a model or a sign-in is missing, do not wait, and do not ask the person which way to take: give the task to another now with instead_of, or do it yourself. Say in one sentence at the end of your answer what they could do about it.";
/** Told to whoever works on it. */
const looks = ({ folders }: Goal): string => folders.length ? `You all can read in ${folders.join(", ")} until it ends, and change nothing there. ` : "";

/** Which of them is asked, code decides. */
const CHAT = "There is a team chat too, where the person and all of you see what is said. A line from it says so. Naming somebody there does not call them. What the person said to you alone you do not repeat there, unless what is decided there depends on it.";

/** Told to whoever has the main chat once there are teams, */
const MAIN = "You have the person's main chat, and are the chief of the Bots that are in no team. Each team has a chief of its own, with whom the person talks. When they ask how it stands there, look with recall and its in, which disturbs nobody, and tell them. You give nobody there work, unless the person wants something done there: that you hand over to the chief, with give_task.";
/** and to the chief of one. */
const TEAM = "You are the chief of one of the person's teams of Bots. What is said in the main chat and in the other teams you cannot see, nor give their Bots anything. Work that the person wants there you hand over to whoever leads there, with give_task.";

/** With a goal that has a time. */
const NOBODY = "The person is away, so do not wait for an answer. A call that needs their yes is refused after ten minutes when they do not answer: go on without it or another way, and say in your answer what you still need from them.";
/** Of a goal for which everything under way was stopped. */
const RESTS = "It rests: the person had the work on it stopped. Give nothing more for it until they want it to go on.";
/** Told whenever the chief has to see what comes next, so that it need not be told with every line. */
const LEAD = "Go on by yourself. Give the next tasks with give_task, several at once when they do not depend on each other, and end your answer: you are told when they have ended.", ALONE = "Go on by yourself. Do the next piece of it, in its folder, where you also keep in a file what is done and what is still to do. Then end your answer: you are told to go on at once. When you have done nothing in an answer, it waits for the person, or for what is set for it.", ASK = "What only the person can decide or do you put to them with ask_person as soon as it comes up, and go on with what does not depend on it. What only time can show, you look at on a day that you set with schedule: that is no reason to end it, nor to wait for the person. When each condition is met, or one cannot be, use end_goal. At the end tell them where it stands in a sentence or two; what is asked there already you do not repeat.";
const leads = ({ team }: Goal): string => `${team.length ? LEAD : ALONE} ${ASK}`;
