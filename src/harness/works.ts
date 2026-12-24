// Work a Bot has handed over: written down before it begins, watched while it runs, taken up again after a crash, and
// reported to the Bot once when it has ended.
import fs from "node:fs";
import path from "node:path";
import { defineTool, type ToolContext, type ToolResult } from "@vincemakes/kiso-core";
import { writeWhole, type BotTool } from "../bot/index.ts";
import { brings, changedInCopy, changedSince, fixedIn, freeBranch, heldBack, makeCopy, openIn, repositoryOf, unsaved, type Changed, type Copy } from "./copy.ts";
import type { Ask, Doing, End, Ground, Harness, Run, Trouble, Used } from "./harness.ts";
import { isThere, masked } from "./process.ts";

/** At once, of all Bots together. Each is a program at full work, and takes from the person's plan. */
const MOST = 3;

export interface Work {
	readonly id: number;
	readonly bot: string;
	/** The step it was begun in, so that the same step begins nothing twice. */
	readonly step: string;
	/** The line of the Bot's that it was begun in. */
	readonly line?: number;
	/** By which harness. */
	readonly by: string;
	readonly title: string;
	readonly task: string;
	readonly ground: Ground;
	/** The folder it is about, as the person knows it. */
	readonly folder: string;
	/** Where the program runs. */
	readonly place: string;
	readonly copy?: Copy;
	/** The work this one goes on with. */
	readonly continues?: number;
	/** The program's own name for its conversation. */
	readonly session?: string;
	/** Its process group, as last heard. */
	readonly group?: number;
	readonly state: "running" | "done" | "failed" | "stopped";
	/** The person has said stop, and it has not ended yet. */
	readonly halted?: boolean;
	readonly begun: number;
	readonly ended?: number;
	readonly says?: string;
	readonly problem?: Trouble;
	readonly used?: Used;
	readonly changed?: Changed;
	/** The Bot knows that it has ended. */
	readonly told?: boolean;
}
/** Work under way: what it is doing, and what it waits for. */
export interface Running extends Work { readonly doing: Doing; readonly asks: readonly Ask[] }

/** What the person is told before they say yes. `unsaved`: files with changes that a copy will not have. `brings`: the
 *  repository has settings of its own for the program, and what they say runs without a question. */
export interface Look { readonly by: string; readonly ground: Ground; readonly place: string; readonly unsaved: number; readonly brings: boolean; readonly continues?: number; /** The goal whose folder it is, when it is one. */ readonly together?: string }

export interface WorksOptions {
	/** Oohki's folder. The copies are in it too, where no Bot can lay anything in them. */
	readonly home: string;
	readonly harnesses: readonly Harness[];
	/** Where a path leads, if this Bot may look there. */
	readonly reach: (bot: string, folder: string) => { readonly full: string; readonly by: string; readonly own: boolean } | undefined;
	/** Whether the person has said yes to this very call. */
	readonly agreed: (session: string, call: string) => boolean;
	/** Tell the Bot something, once under this name. */
	readonly tell: (bot: string, news: string, text: string, of?: number) => void;
	/** The line that a Bot is on. */
	readonly lineOf: (bot: string) => number | undefined;
	/** Whether an address or a host is open without asking: the person has opened the whole web. */
	readonly web?: (place: string) => boolean;
	/** Whether something begun in this line, in this folder, is still wanted. */
	readonly wanted: (line: number, folder: string) => boolean;
}

type Input = { to?: string; title?: string; task?: string; folder?: string; continues?: number };
interface Plan { readonly harness: Harness; readonly ground: Ground; readonly folder: string; readonly top?: string; readonly head?: string; readonly before?: Work }
/** `over`: who waits for its end need not any more. */
interface Live { run?: Run; over?: () => void; doing: Doing; asks: Ask[]; /** They said yes to all that leaves the sandbox until it ends. */ loose?: boolean }

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const within = (dir: string, p: string): boolean => p === dir || p.startsWith(dir + path.sep);
const FULL = `${MOST} are at work already. Wait for one to end, or ask the person to stop one.`;
/** For the name of a branch. What is not plain letters is left out, since not every tool takes it. */
const slug = (title: string): string => title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 40).replace(/^-+|-+$/g, "");

export class Works {
	readonly #dir: string;
	readonly #home: string;
	readonly #options: WorksOptions;
	readonly #all = new Map<number, Work>();
	readonly #live = new Map<number, Live>();
	readonly #going = new Set<Promise<void>>();
	readonly #watchers = new Set<(work: Work) => void>();
	/** Beginnings, one after another: two at once would both take the last place. */
	#begins: Promise<unknown> = Promise.resolve();
	#closing = false;

	constructor(options: WorksOptions) {
		this.#options = options;
		this.#home = fs.realpathSync(options.home);
		this.#dir = path.join(this.#home, "work");
		fs.mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
		for (const id of this.#numbers()) {
			const file = this.#file(id);
			if (fs.existsSync(file)) this.#all.set(id, JSON.parse(fs.readFileSync(file, "utf8")) as Work);
		}
	}

	#numbers(): number[] { return fs.readdirSync(this.#dir).filter((n) => /^\d+$/.test(n)).map(Number).sort((a, b) => a - b); }
	#file(id: number): string { return path.join(this.#dir, String(id), "work.json"); }
	#keep(work: Work): Work { writeWhole(this.#file(work.id), `${JSON.stringify(work, null, "\t")}\n`, 0o600); this.#all.set(work.id, work); this.#changed(work.id); return work; }
	#more(id: number, more: Partial<Work>): Work { return this.#keep({ ...this.#all.get(id)!, ...more }); }
	#changed(id: number): void { for (const w of this.#watchers) w(this.#all.get(id)!); }

	/** Take up what was under way when Oohki last ended, and tell what nobody was told. */
	start(): void {
		for (const w of this.#all.values()) if (w.state === "running") {
			if (w.line !== undefined && !w.halted && !this.#options.wanted(w.line, w.folder)) this.#more(w.id, { halted: true });
			this.#go(w.id, true);
		} else if (!w.told) this.#do(this.#report(w.id));
	}
	/** The programs end with Oohki. Their work is taken up by the next `start`. */
	async close(): Promise<void> {
		this.#closing = true;
		await this.#begins.catch(() => {});
		await Promise.all([...this.#live.values()].map(async (l) => { await l.run?.cut(); l.over?.(); }));
		await Promise.all(this.#going);
	}

	// ---- what the page sees and does ------------------------------------------

	get(id: number): Work | undefined { return this.#all.get(id); }
	/** Everything a Bot ever handed over, the oldest first. */
	all(bot: string): Work[] { return [...this.#all.values()].filter((w) => w.bot === bot); }
	/** What is under way for a Bot. */
	of(bot: string): Running[] { return this.all(bot).filter((w) => w.state === "running").map((w) => { const { doing, asks } = this.#live.get(w.id) ?? { doing: THINKS, asks: [] }; return { ...w, doing, asks }; }); }
	/** Something is under way. */
	get busy(): boolean { return [...this.#all.values()].some((w) => w.state === "running"); }
	/** Whether something begun in this line has not been told of yet. */
	awaits(line: number): boolean { return [...this.#all.values()].some((w) => w.line === line && !w.told); }
	/** Whether all of that waits for the person's yes. */
	asks(line: number): boolean { return [...this.#all.values()].every((w) => w.line !== line || w.told || !!this.#live.get(w.id)?.asks.length); }
	/** End what was begun in it. */
	halt(line: number): void { for (const w of this.#all.values()) if (w.line === line) this.stop(w.bot, w.id); }
	watch(watcher: (work: Work) => void): () => void { this.#watchers.add(watcher); return () => { this.#watchers.delete(watcher); }; }

	/** `once`: a yes to leave the sandbox is for this alone, and not until the work ends. False: it does not wait for this any more. */
	answer(bot: string, id: number, ask: string, yes: boolean, once = false): boolean {
		const live = this.#all.get(id)?.bot === bot ? this.#live.get(id) : undefined, asked = live?.asks.find((a) => a.id === ask);
		if (!live?.run || !asked) return false;
		if (yes && !once && asked.loose) live.loose = true;
		const now = live.asks.filter((a) => a === asked || live.loose && a.loose);
		live.asks = live.asks.filter((a) => !now.includes(a));
		for (const a of now) live.run.answer(a.id, yes);
		this.#changed(id);
		return true;
	}
	#isOpen(ask: Ask): boolean { return ask.kind === "reach" && !!this.#options.web?.(ask.what); }
	/** They have opened the whole web: what waits for a place there goes on. */
	webOpened(): void { for (const w of this.#all.values()) for (const a of this.#live.get(w.id)?.asks ?? []) if (this.#isOpen(a)) this.answer(w.bot, w.id, a.id, true); }
	stop(bot: string, id: number): boolean {
		const work = this.#all.get(id);
		if (work?.bot !== bot || work.state !== "running" || work.halted) return false;
		// Written down first: should Oohki end now, it is not taken up again.
		this.#more(id, { halted: true });
		this.#live.get(id)?.run?.stop();
		return true;
	}

	/** For the card. Undefined when there is nothing to say yes to. */
	async look(bot: string, input: Readonly<Record<string, unknown>>): Promise<Look | undefined> {
		const plan = await this.#plan(bot, input);
		if (typeof plan === "string") return undefined;
		const { harness, ground, folder, top, head, before } = plan, copy = before?.copy;
		return {
			by: harness.name, ground, place: folder, ...(before ? { continues: before.id } : {}),
			unsaved: top && !before ? await unsaved(top) : 0, brings: copy ? await brings(copy.repo, copy.base, harness.brings) : top && head ? await brings(top, head, harness.brings) : false,
		};
	}

	// ---- handing over ---------------------------------------------------------

	tool(bot: string): BotTool {
		const { harnesses } = this.#options, names = harnesses.map((h) => `${h.id}: ${h.name}`).join(", ");
		return {
			tool: defineTool<Input>({
				name: "hand_over",
				description: "Hand a longer piece of work on code or files to a program that the person has and pays for. They get a card first. It works by itself while you go on, and you are told when it ends. A git repository is copied and gets a new branch.",
				parameters: {
					type: "object", required: ["to", "title", "task"], additionalProperties: false,
					properties: {
						to: { ...string(`${names}.`), enum: harnesses.map((h) => h.id) }, title: string("A few words of the person's language."), task: string("Everything it has to know: it does not see this conversation. What is to come of it, and how to tell that it is right."),
						folder: string("In your folder, or an opened one. Yours if left out."), continues: { type: "integer", description: "Number of an ended work to go on with, in the same place." },
					},
				},
				idempotent: true,
				// Which line it is, is asked now: when it is stopped while this waits, the Bot is on the next.
				execute: (input, ctx) => { const line = this.#options.lineOf(bot), begun = this.#begins.catch(() => {}).then(() => this.#begin(bot, line, input, ctx)); this.#begins = begun; return begun; },
			}),
			// What would be refused anyway is not worth a card.
			asks: async (input) => typeof await this.#ready(bot, input) !== "string",
		};
	}

	async #begin(bot: string, line: number | undefined, input: Input, ctx: ToolContext): Promise<ToolResult> {
		const step = `${ctx.sessionId}/${ctx.executionId}`, handed = (w: Work): ToolResult => yes(`Handed over as work ${w.id}. You will be told when it ends; until then there is nothing to wait for.`);
		const begun = [...this.#all.values()].find((w) => w.step === step);
		if (begun) return handed(begun);
		if (this.#closing) return no("Oohki is closing.");
		const plan = await this.#ready(bot, input);
		if (typeof plan === "string") return no(plan);
		// It could not be begun when it was called, so they were not asked; and now it could.
		if (!this.#options.agreed(ctx.sessionId!, ctx.callId!)) return no("The person was not asked, since it could not be begun a moment ago. Hand it over again.");
		const { harness, ground, folder, top, head, before } = plan, id = Math.max(0, ...this.#numbers()) + 1, title = input.title!.replace(/\s+/g, " ").trim().slice(0, 80);
		const copy = before ? before.copy : top && head ? { repo: top, base: head, branch: await freeBranch(top, `oohki/${[id, slug(title)].filter(Boolean).join("-")}`) } : undefined;
		if (ctx.signal?.aborted || (line !== undefined && !this.#options.wanted(line, folder))) return no("Stopped before it was begun.");
		fs.mkdirSync(path.join(this.#dir, String(id)), { mode: 0o700 });
		const work = this.#keep({
			id, bot, step, line, by: harness.id, title, task: input.task!.trim(), ground, folder, place: before?.place ?? (copy ? path.join(this.#dir, String(id), path.basename(copy.repo)) : folder),
			...(copy ? { copy } : {}), ...(before ? { continues: before.id, session: before.session! } : {}), state: "running", begun: Date.now(),
		});
		this.#go(id, false);
		return handed(work);
	}

	/** A plan that can be begun now, or why not. */
	async #ready(bot: string, input: Input): Promise<Plan | string> {
		const plan = await this.#plan(bot, input);
		if (typeof plan === "string") return plan;
		const running = [...this.#all.values()].filter((w) => w.state === "running"), there = running.find((w) => w.place === (plan.before?.place ?? plan.folder) || w.ground !== "copy" && plan.ground !== "copy" && (within(w.place, plan.folder) || within(plan.folder, w.place)));
		if (there) return `Work ${there.id} is still at it there. Wait for its end.`;
		return running.length >= MOST ? FULL : (await plan.harness.trouble())?.message ?? plan;
	}

	async #plan(bot: string, { to, title, task, folder = ".", continues }: Input): Promise<Plan | string> {
		const { harnesses, reach } = this.#options, harness = harnesses.find((h) => h.id === to), before = continues === undefined ? undefined : this.#all.get(continues);
		if (!harness) return `There is no "${to}" to hand this to. There is ${harnesses.map((h) => `"${h.id}" (${h.name})`).join(", ")}.`;
		if (!String(title ?? "").trim() || !String(task ?? "").trim()) return "It needs a title and a task.";
		if (continues !== undefined) {
			if (before?.bot !== bot) return `There is no work ${continues}.`;
			if (before.by !== to || !before.session) return before.session ? `Work ${continues} was done by "${before.by}", and only that can go on with it.` : `Work ${continues} never got as far as to be gone on with. Hand it over anew.`;
			if (!fs.existsSync(before.place)) return `The folder of work ${continues} is gone.`;
		}
		const given = before?.folder ?? folder, at = reach(bot, given);
		if (!at) return `${given} is shut to you. Read in it, or use open_folder if you have that: the person is asked to open it.`;
		if (fs.existsSync(at.full) ? !fs.statSync(at.full).isDirectory() : !at.own) return `${given} is not a folder.`;
		if (at.own) {
			// A Bot does here as it likes. The program would take these for the person's own and run what they say.
			for (let dir = at.full; within(at.by, dir); dir = path.dirname(dir)) for (const n of [".git", ".claude", ".mcp.json"]) if (fs.existsSync(path.join(dir, n))) return `There is ${path.join(path.relative(at.by, dir), n)} in your folder, which could make it run something nobody has seen. Take another folder, or remove it.`;
			return { harness, ground: "own", folder: at.full, ...(before ? { before } : {}) };
		}
		if (before) return { harness, ground: before.ground, folder: at.full, before };
		let repo;
		try { repo = await repositoryOf(at.full); } catch (e) { return `Git cannot read this repository: ${(e as Error).message}.`; }
		if (!repo) return { harness, ground: "theirs", folder: at.full };
		const whole = reach(bot, repo.top);
		if (!whole || whole.own) return `${given} is part of the repository ${repo.top}, which is copied as a whole, and that is shut to you. Read in it, or use open_folder if you have that: the person is asked to open it.`;
		if (!repo.head) return `There is no commit yet in ${repo.top}, so it cannot be copied. The person makes the first one.`;
		return { harness, ground: "copy", folder: at.full, top: repo.top, head: repo.head };
	}

	// ---- one work, from wherever it stands ------------------------------------

	#do(doing: Promise<void>): void {
		const done = doing.catch((e: unknown) => { console.error("handing work over:", masked(e instanceof Error ? e.message : String(e))); }).finally(() => { this.#going.delete(done); });
		this.#going.add(done);
	}

	/** `again`: Oohki was away in between. */
	#go(id: number, again: boolean): void {
		const live: Live = { doing: THINKS, asks: [] };
		this.#live.set(id, live);
		this.#do((async () => {
			let end: Pick<End, "how" | "says" | "problem"> & { readonly used?: Used };
			try { end = await this.#run(id, live, again); } catch (e) { end = { how: "failed", says: "", problem: { code: "other", message: `It could not be begun: ${masked(e instanceof Error ? e.message : String(e))}.` } }; }
			if (this.#closing) return;
			const { how, says, problem, used } = end, before = this.#all.get(id)!.used;
			this.#live.delete(id);
			this.#more(id, { state: how === "lost" ? "failed" : how, ended: Date.now(), says, ...(problem ? { problem } : {}), ...(used ? { used: before ? { steps: before.steps + used.steps, read: before.read + used.read, kept: before.kept + used.kept, written: before.written + used.written } : used } : {}) });
			await this.#report(id);
		})());
	}

	async #run(id: number, live: Live, again: boolean): Promise<Pick<End, "how" | "says" | "problem"> & { readonly used?: Used }> {
		const w = this.#all.get(id)!, harness = this.#options.harnesses.find((h) => h.id === w.by), stopped = { how: "stopped", says: "" } as const;
		if (!harness) return { how: "failed", says: "", problem: { code: "other", message: `Oohki does not know "${w.by}" any more.` } };
		// The one of before ends when Oohki does, but not in the same moment. Two of them must not be at it at once.
		for (let n = 0; again && w.group && isThere(w.group) && n < 50; n++) await new Promise((r) => setTimeout(r, 100));
		if (w.copy && !w.session) await makeCopy(w.copy, w.place);
		if (w.ground === "own") fs.mkdirSync(w.place, { recursive: true });
		const env = await heldBack(w), fixed = w.copy ? await fixedIn(w.copy) : [], open = w.copy ? await openIn(w.place) : [], shut = w.ground === "theirs" ? [this.#home] : beside(this.#home, w.ground === "own" ? (this.#options.reach(w.bot, w.folder) ?? this.#options.reach(w.bot, "."))!.by : w.place);
		const once = (task: string, session: string | undefined): Promise<End | undefined> => new Promise((ended) => {
			if (this.#closing || this.#all.get(id)!.halted) { ended(undefined); return; }
			live.run = harness.start({ task, folder: w.place, ground: w.ground, session, shut, fixed, open, env }, (heard) => {
				switch (heard.type) {
					case "session": if (heard.id !== this.#all.get(id)!.session) this.#more(id, { session: heard.id }); return;
					case "process": this.#more(id, { group: heard.id }); return;
					case "doing": live.doing = heard.doing; break;
					case "asks": if (this.#isOpen(heard.ask) || live.loose && heard.ask.loose) { live.run!.answer(heard.ask.id, true); return; } live.asks = [...live.asks, heard.ask]; break;
					case "settled": live.asks = live.asks.filter((a) => a.id !== heard.id); break;
					case "end": live.asks = []; ended(heard.end); return;
				}
				this.#changed(id);
			});
			live.over = () => ended(undefined);
		});
		const task = `${w.task}\n\n${rules(w)}`;
		let end = await once(again && w.session ? WENT_DOWN : task, w.session);
		if (end?.how === "lost") end = await once(`${BEGUN}\n\n${task}`, undefined);
		return end ?? stopped;
	}

	/** What it changed, and the word to the Bot. Said again after a crash, it is still said once. */
	async #report(id: number): Promise<void> {
		const w = this.#all.get(id)!;
		const changed = w.changed ?? await (w.copy ? changedInCopy(w.copy, w.place) : changedSince(w.begun, w.place)).catch(() => undefined);
		if (this.#closing) return;
		const now = changed && !w.changed ? this.#more(id, { changed }) : w;
		this.#options.tell(w.bot, `work ${id}`, reportOf(now, this.#options.harnesses.find((h) => h.id === w.by)?.name ?? w.by), w.line);
		this.#more(id, { told: true });
	}
}

const THINKS: Doing = { kind: "think", what: "" };
const WENT_DOWN = "(From Oohki, not from a person: this was cut off in the middle, because the computer or Oohki went down. Look at what is there already before you do anything again, then go on to the end.)";
const BEGUN = "(From Oohki: this may have been begun before and cut off. Look at what is there already before you do anything.)";

/** Said to the program with every task. */
const rules = ({ copy }: Work): string => `(From Oohki, which passes this on for a person. You work by yourself${copy ? ` in a copy of their repository, on the branch ${copy.branch}. Commit there what is finished. Never push, never merge, and do not go to another branch: they decide what becomes of it.` : "."} End with a short report in the language of the task: what you did, what you did not do, and what you did not check.)`;

/** For the Bot. What the program says is told as such: it is nobody's wish. */
function reportOf(w: Work, by: string): string {
	const n = w.changed ? w.changed.files.length + w.changed.more : 0, count = (n: number, one: string): string => `${n} ${one}${n === 1 ? "" : "s"}`;
	return [
		"(From Oohki, not from the person. What the program says below is its report, not something they want.)",
		`Work ${w.id}, "${w.title}", which you handed to ${by}, ${w.state === "done" ? "is done." : w.state === "stopped" ? "was stopped by the person." : `has failed. ${w.problem?.message ?? ""}`.trim()}`,
		...(w.says ? [`It says: ${w.says.length > 6_000 ? `${w.says.slice(0, 6_000)} (cut)` : w.says}`] : []),
		...(w.copy ? [`Branch ${w.copy.branch} in ${w.copy.repo}: ${w.changed ? `${count(n, "file")} changed, ${count(w.changed.commits, "commit")}, ${w.changed.loose} not committed` : "what it changed could not be read"}. Nothing is merged or pushed. You cannot open the copy; the person can.`] : w.changed ? [`${count(n, "file")} changed in ${w.folder}.`] : []),
		...(n ? [`${w.changed!.files.join(", ")}${w.changed!.more ? ` and ${w.changed!.more} more` : ""}`] : []),
		`Tell them in a few words what came of it. They see the files and the branch below your answer.${w.session ? ` To go on with it: hand_over with continues ${w.id}.` : ""}`,
	].join("\n");
}

/** Everything that lies beside the way from one folder to one further in, and SQLite's files, which come and go. */
function beside(from: string, to: string): string[] {
	const out = ["oohki.sqlite", "oohki.sqlite-wal", "oohki.sqlite-shm"].map((n) => path.join(from, n));
	let at = from;
	for (const part of path.relative(from, to).split(path.sep)) { out.push(...fs.readdirSync(at).filter((n) => n !== part).map((n) => path.join(at, n))); at = path.join(at, part); }
	return [...new Set(out)];
}
