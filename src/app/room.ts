// How much of the computer the Bots may take: memory and processor for what runs for them, and disk for what they make. Nobody may be
// there for days, so it is looked at. What takes too much memory or disk is ended; over the processor it is slowed down, for that is
// noise and heat and nothing breaks from it. A Bot is told of a limit when it has met it, in what comes of that command.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { boxes } from "../bot/index.ts";
import { guards, programs } from "../harness/process.ts";
import type { PageRoom, RoomLimits } from "./api.ts";
import { Pace } from "./pace.ts";

export const GB = 1e9;
/** Until the person says otherwise: a quarter of the memory there is, but no less than a few programs need, and a third of the cores. */
export const roomFor = (memory = os.totalmem(), cores = os.cpus().length): RoomLimits => ({ memory: Math.round(Math.max(4, Math.min(16, memory / GB / 4))), disk: 20, cores: Math.max(2, Math.round(cores / 3)) });
/** With less than this left on the disk, whoever still fills it is ended too: the person's own programs need some. */
const FLOOR = 5 * GB;
/** Ending something as small as this would not help. */
const SMALL = 50e6;
/** Oohki itself writes a little all the time. */
const GROWN = 100e6;
/** Looked at so often while a Bot is at work. */
const BEAT = 5_000;
/** And so often while commands are held back: what they take changes quickly. */
const SOON = 1_000;
/** Holding back what takes less than this would not help. */
const IDLE = 0.05;
/** To count a folder takes a while when there are many files in it: at most a twentieth of the time goes into it. */
const REST = { least: 60_000, times: 20 };

/** One that runs. `size`: the memory it holds. `spent`: the seconds of a core that it has had. */
export interface Process { readonly pid: number; readonly parent: number; readonly group: number; readonly size: number; readonly spent: number; readonly says: string }
/** `of`: the program that it was begun by. `box`: the first of what Oohki itself began. */
type Command = Process & { readonly of: number | undefined; readonly box: number };
/** What runs for the Bots and is no process of theirs, for the system has begun it. Whoever can tell it from the person's own looks for it. */
export interface Outside {
	/** What there is of it now. `rows`: all that runs. `commands`: what of it the Bots run. */
	look(rows: readonly Process[], commands: readonly Process[]): Promise<readonly Apart[]>;
	/** Nobody looks for a while: no Bot is at work. */
	rest(): void;
}
/** One such thing. `size`: the memory it holds. */
export interface Apart { readonly size: number; readonly parts: readonly Process[]; readonly end: (why: string) => void }
/** Empty when it cannot be seen. */
const running = (): Promise<Process[]> => new Promise((done) => execFile("/bin/ps", ["-axwwo", "pid=,ppid=,pgid=,rss=,time=,command="], { maxBuffer: 64e6 }, (_, out) => done(out.split("\n").flatMap((l) => { const m = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s+([\d:.-]+)\s+(.*)/.exec(l); return m ? [{ pid: Number(m[1]), parent: Number(m[2]), group: Number(m[3]), size: Number(m[4]) * 1024, spent: secondsIn(m[5]!), says: m[6]! }] : []; }))));
/** `1-02:03:04`, `62:03.45`. */
const secondsIn = (time: string): number => { const [days, rest] = time.includes("-") ? time.split("-") : ["0", time]; return Number(days) * 86_400 + rest!.split(":").reduce((sum, x) => sum * 60 + Number(x), 0); };
/** What vanishes while it is counted is complained of, and the sum is there all the same. */
const sizeOf = (folder: string): Promise<number> => new Promise((done) => execFile("/usr/bin/nice", ["/usr/bin/du", "-sk", folder], { maxBuffer: 64e6 }, (_, out) => done((Number.parseInt(out, 10) || 0) * 1024)));
const freeAt = (folder: string): number => { const { bavail, bsize } = fs.statfsSync(folder); return bavail * bsize; };
const tell = (pid: number, what: NodeJS.Signals): void => { try { process.kill(pid, what); } catch { /* it has just ended */ } }, kill = (pid: number): void => tell(pid, "SIGKILL");

export interface RoomOptions {
	readonly home: string;
	readonly limits: RoomLimits;
	/** Whether a Bot is at work, or something it has handed over. */
	readonly busy: () => boolean;
	/** For tests. */
	readonly look?: () => Promise<Process[]>;
	readonly count?: (folder: string) => Promise<number>;
	readonly free?: (folder: string) => number;
	readonly end?: (pid: number) => void;
	readonly tell?: (pid: number, to: "SIGSTOP" | "SIGCONT") => void;
	readonly now?: () => number;
}

export class Room {
	readonly #with: Required<RoomOptions>;
	readonly #watchers = new Set<() => void>();
	/** Groups of processes that a program began, for as long as somebody is in them. What it leaves behind has no other mark. */
	#groups = new Map<number, number>();
	#memory = 0;
	#disk = 0;
	#cores = 0;
	/** What each had had of the processor at the look before. */
	#had: { readonly at: number; readonly by: ReadonlyMap<number, number> } | undefined;
	readonly #pace: Pace;
	readonly #outside = new Set<Outside>();
	#apart: readonly Apart[] = [];
	/** The disk is counted again at this time, or when much of it has gone since. */
	#next = 0;
	#left = Number.POSITIVE_INFINITY;
	#beat: NodeJS.Timeout | undefined;
	#looking: Promise<void> | undefined;
	limits: RoomLimits;

	constructor(options: RoomOptions) {
		this.#with = { look: running, count: sizeOf, free: freeAt, end: kill, tell, now: Date.now, ...options };
		this.#pace = new Pace(this.#with.tell);
		this.limits = options.limits;
	}
	start(): void { let beats = 0; this.#beat ??= setInterval(() => { if (++beats % (BEAT / SOON) === 0 || this.#pace.share < 1) void this.look(); }, SOON).unref(); void this.look(true); }
	async close(): Promise<void> { clearInterval(this.#beat); await this.#looking; this.#pace.hold([], 1); }
	/** From now on this counts too. Said again it is the same. */
	counts(o: Outside): void { this.#outside.add(o); }
	/** Told when what is taken is another. */
	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }

	get page(): PageRoom { const tenths = (n: number): number => Math.round(n / GB * 10) / 10; return { memory: tenths(this.#memory), disk: tenths(this.#disk), cores: Math.round(this.#cores), limits: this.limits }; }
	/** So little memory is left that no further Bot should begin. */
	get full(): boolean { const { memory } = this.limits; return memory !== null && this.#memory > memory * GB * 0.8; }
	/** When it gets tight. */
	get tight(): string | undefined {
		const { disk } = this.limits, most = disk === null ? Number.POSITIVE_INFINITY : disk * GB;
		return this.#disk < most * 0.8 && this.#left >= 2 * FLOOR ? undefined : `The disk gets full: what you all have made takes ${this.page.disk} GB${disk === null ? "" : ` of ${disk}`}. First delete what can be made again.`;
	}

	/** The limits are others: who waited for room may begin, and who was held back goes on. */
	changed(): void { if (this.limits.cores === null) this.#pace.hold([], 1); for (const w of this.#watchers) w(); void this.look(true); }

	/** One look at a time. */
	look(all = false): Promise<void> { return this.#looking ??= this.#look(all).catch(() => { /* looked at again */ }).finally(() => { this.#looking = undefined; }); }
	async #look(all: boolean): Promise<void> {
		const before = JSON.stringify(this.page);
		if (all || this.#with.busy() || this.#groups.size || this.#apart.length) {
			const commands = await this.#processes();
			await this.#files(commands);
		} else {
			this.#memory = this.#cores = 0;
			this.#had = undefined;
			for (const o of this.#outside) o.rest();
			this.#pace.hold([], 1);
		}
		if (JSON.stringify(this.page) !== before) for (const w of this.#watchers) w();
	}

	/** Those that are commands. */
	async #processes(): Promise<Command[]> {
		const rows = await this.#with.look(), under = new Map<number, Process[]>();
		for (const r of rows) under.set(r.parent, [...under.get(r.parent) ?? [], r]);
		const ours = new Map<number, Command>(), groups = new Map<number, number>(), own = rows.find((r) => r.pid === process.pid)?.group;
		const take = (r: Process, of: number | undefined, box = r.pid): void => {
			if (ours.has(r.pid) || r.pid === process.pid) return;
			const by = programs.has(r.pid) ? r.pid : of;
			ours.set(r.pid, { ...r, of: by, box });
			if (by !== undefined && r.group !== own) groups.set(r.group, by);
			for (const c of under.get(r.pid) ?? []) take(c, by, box);
		};
		for (const r of under.get(process.pid) ?? []) take(r, undefined);
		for (const r of rows) { const by = this.#groups.get(r.group); if (by !== undefined) take(r, by); }
		this.#groups = groups;
		const mine = [...ours.values()].filter((r) => !guards.has(r.pid)), isProgram = (r: Process): boolean => programs.has(r.pid);
		// Whoever began it is gone: a server that was started to try something, and forgotten.
		const left = mine.filter((r) => r.of !== undefined && !programs.has(r.of)), rest = mine.filter((r) => !left.includes(r));
		for (const r of left) this.#with.end(r.pid);
		const most = this.limits.memory === null ? Number.POSITIVE_INFINITY : this.limits.memory * GB, commands = rest.filter((r) => !isProgram(r)), why = `what runs for all Bots took more than the ${this.limits.memory} GB of memory that the person allows. Run less at once.`;
		const apart = this.#apart = (await Promise.all([...this.#outside].map((o) => o.look(rows, commands)))).flat();
		this.#memory = [...rest, ...apart].reduce((sum, { size }) => sum + size, 0);
		this.#slow(rows, commands, [...rest.filter(isProgram), ...apart.flatMap((a) => a.parts)]);
		// A program that is ended breaks off a Bot's line, so it is its commands first.
		for (const r of [...commands, ...rest.filter(isProgram)].filter((r) => r.size >= SMALL).sort((a, b) => Number(isProgram(a)) - Number(isProgram(b)) || b.size - a.size)) {
			// Without what runs apart a Bot goes on, without its program it does not.
			if (this.#memory <= most || isProgram(r) && apart.length) break;
			if (isProgram(r)) programs.get(r.pid)!.ended(`What runs for your Bots took more than the ${this.limits.memory} GB of memory that you allow.`);
			else this.#tell(r, `Oohki ended this command: ${why}`);
			this.#with.end(r.pid);
			this.#memory -= r.size;
		}
		if (this.#memory > most) for (const a of apart) a.end(why);
		return commands;
	}

	/** Whoever began it reads this in its result. */
	#tell({ of, box }: Command, why: string): void { if (of === undefined) boxes.get(box)?.(why); else programs.get(of)?.lost(why); }

	/** Over the processor that is allowed, commands get as much less as it takes. `others`: a Bot's program, and what runs apart, count but are left alone. */
	#slow(rows: readonly Process[], commands: readonly Process[], others: readonly Process[]): void {
		const at = this.#with.now(), had = this.#had, most = this.limits.cores, { share } = this.#pace;
		if (had && at - had.at < SOON / 2) return;
		this.#had = { at, by: new Map(rows.map((r) => [r.pid, r.spent])) };
		if (!had) return;
		const taken = (some: readonly Process[]): number => some.reduce((sum, r) => sum + Math.max(0, r.spent - (had.by.get(r.pid) ?? 0)), 0) * 1_000 / (at - had.at);
		const now = taken(commands), rest = taken(others);
		this.#cores = now + rest;
		if (most === null) return;
		// Something is always left for them, or a Bot would wait for ever.
		const left = Math.max(most / 4, most - rest), next = Math.min(1, Math.max(0.02, share * Math.min(2, Math.max(0.5, left / (now || Number.EPSILON)))));
		this.#pace.hold(commands.filter((r) => this.#pace.holds(r.pid) || taken([r]) > IDLE).map((r) => r.pid), next);
	}

	async #files(commands: readonly Command[]): Promise<void> {
		const { home, count, free, now, end } = this.#with, left = free(home), was = this.#disk;
		if (now() < this.#next && this.#left - left < GB) return;
		const begun = now();
		this.#disk = await count(home);
		this.#left = left;
		this.#next = now() + Math.max(REST.least, (now() - begun) * REST.times);
		const over = left <= FLOOR || this.limits.disk !== null && this.#disk > this.limits.disk * GB;
		// Who makes room is not ended for it.
		if (over && was && this.#disk > was + GROWN) for (const r of commands) { this.#tell(r, `Oohki ended this command: ${left <= FLOOR ? "hardly any disk is left on this computer" : `what all Bots have made takes more than the ${this.limits.disk} GB of disk that the person allows`}. Delete first what can be made again.`); end(r.pid); }
	}
}
