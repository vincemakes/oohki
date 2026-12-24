// How much of the computer the Bots may take: memory for what runs for them, and disk for what they make. Nobody may be there
// for days, so it is looked at, and what takes too much is ended. The Bots know the limits from their instructions.
import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import { guards, programs } from "../harness/process.ts";
import type { PageRoom, RoomLimits } from "./api.ts";

export const GB = 1e9;
/** Until the person says otherwise: a quarter of the memory there is, but no less than a few programs need. */
export const roomFor = (memory = os.totalmem()): RoomLimits => ({ memory: Math.round(Math.max(4, Math.min(16, memory / GB / 4))), disk: 20 });
/** With less than this left on the disk, whoever still fills it is ended too: the person's own programs need some. */
const FLOOR = 5 * GB;
/** Ending something as small as this would not help. */
const SMALL = 50e6;
/** Oohki itself writes a little all the time. */
const GROWN = 100e6;
/** Looked at so often while a Bot is at work. */
const BEAT = 5_000;
/** To count a folder takes a while when there are many files in it: at most a twentieth of the time goes into it. */
const REST = { least: 60_000, times: 20 };

/** One that runs. `size`: the memory it holds. */
export interface Process { readonly pid: number; readonly parent: number; readonly group: number; readonly size: number }
/** Empty when it cannot be seen. */
const running = (): Promise<Process[]> => new Promise((done) => execFile("/bin/ps", ["-axo", "pid=,ppid=,pgid=,rss="], { maxBuffer: 16e6 }, (_, out) => done(out.split("\n").flatMap((l) => { const [pid, parent, group, size] = l.trim().split(/\s+/).map(Number); return size === undefined ? [] : [{ pid: pid!, parent: parent!, group: group!, size: size * 1024 }]; }))));
/** What vanishes while it is counted is complained of, and the sum is there all the same. */
const sizeOf = (folder: string): Promise<number> => new Promise((done) => execFile("/usr/bin/nice", ["/usr/bin/du", "-sk", folder], { maxBuffer: 64e6 }, (_, out) => done((Number.parseInt(out, 10) || 0) * 1024)));
const freeAt = (folder: string): number => { const { bavail, bsize } = fs.statfsSync(folder); return bavail * bsize; };
const kill = (pid: number): void => { try { process.kill(pid, "SIGKILL"); } catch { /* it has just ended */ } };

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
	readonly now?: () => number;
}

export class Room {
	readonly #with: Required<RoomOptions>;
	readonly #watchers = new Set<() => void>();
	/** Groups of processes that a program began, for as long as somebody is in them. What it leaves behind has no other mark. */
	#groups = new Map<number, number>();
	#memory = 0;
	#disk = 0;
	/** The disk is counted again at this time, or when much of it has gone since. */
	#next = 0;
	#left = Number.POSITIVE_INFINITY;
	#beat: NodeJS.Timeout | undefined;
	#looking: Promise<void> | undefined;
	limits: RoomLimits;

	constructor(options: RoomOptions) {
		this.#with = { look: running, count: sizeOf, free: freeAt, end: kill, now: Date.now, ...options };
		this.limits = options.limits;
	}
	start(): void { this.#beat ??= setInterval(() => void this.look(), BEAT).unref(); void this.look(true); }
	async close(): Promise<void> { clearInterval(this.#beat); await this.#looking; }
	/** Told when what is taken is another. */
	watch(w: () => void): () => void { this.#watchers.add(w); return () => { this.#watchers.delete(w); }; }

	get page(): PageRoom { const tenths = (n: number): number => Math.round(n / GB * 10) / 10; return { memory: tenths(this.#memory), disk: tenths(this.#disk), limits: this.limits }; }
	/** So little memory is left that no further Bot should begin. */
	get full(): boolean { const { memory } = this.limits; return memory !== null && this.#memory > memory * GB * 0.8; }
	/** For their instructions. */
	get told(): string | undefined {
		const { memory, disk } = this.limits, most = [memory === null ? "" : `${memory} GB of memory`, disk === null ? "" : `${disk} GB of disk`].filter(Boolean).join(" and ");
		return most && `What runs for you and the person's other Bots may take ${most} together. Over that the largest command is killed, and on the disk every command that still writes. So do not start more at once than you need, and when you are done with something delete what can be made again, such as node_modules.`;
	}
	/** When it gets tight. */
	get tight(): string | undefined {
		const { disk } = this.limits, most = disk === null ? Number.POSITIVE_INFINITY : disk * GB;
		return this.#disk < most * 0.8 && this.#left >= 2 * FLOOR ? undefined : `The disk gets full: what you all have made takes ${this.page.disk} GB${disk === null ? "" : ` of ${disk}`}. First delete what can be made again.`;
	}

	/** The limits are others: who waited for room may begin. */
	changed(): void { for (const w of this.#watchers) w(); void this.look(true); }

	/** One look at a time. */
	look(all = false): Promise<void> { return this.#looking ??= this.#look(all).catch(() => { /* looked at again */ }).finally(() => { this.#looking = undefined; }); }
	async #look(all: boolean): Promise<void> {
		const before = JSON.stringify(this.page);
		if (all || this.#with.busy() || this.#groups.size) {
			const commands = await this.#processes();
			await this.#files(commands);
		} else this.#memory = 0;
		if (JSON.stringify(this.page) !== before) for (const w of this.#watchers) w();
	}

	/** Those that are commands. */
	async #processes(): Promise<Process[]> {
		const rows = await this.#with.look(), under = new Map<number, Process[]>();
		for (const r of rows) under.set(r.parent, [...under.get(r.parent) ?? [], r]);
		// `of`: the program that it was begun by.
		const ours = new Map<number, Process & { readonly of: number | undefined }>(), groups = new Map<number, number>(), own = rows.find((r) => r.pid === process.pid)?.group;
		const take = (r: Process, of: number | undefined): void => {
			if (ours.has(r.pid) || r.pid === process.pid) return;
			const by = programs.has(r.pid) ? r.pid : of;
			ours.set(r.pid, { ...r, of: by });
			if (by !== undefined && r.group !== own) groups.set(r.group, by);
			for (const c of under.get(r.pid) ?? []) take(c, by);
		};
		for (const r of under.get(process.pid) ?? []) take(r, undefined);
		for (const r of rows) { const by = this.#groups.get(r.group); if (by !== undefined) take(r, by); }
		this.#groups = groups;
		const mine = [...ours.values()].filter((r) => !guards.has(r.pid)), isProgram = (r: Process): boolean => programs.has(r.pid);
		// Whoever began it is gone: a server that was started to try something, and forgotten.
		const left = mine.filter((r) => r.of !== undefined && !programs.has(r.of)), rest = mine.filter((r) => !left.includes(r));
		for (const r of left) this.#with.end(r.pid);
		this.#memory = rest.reduce((sum, r) => sum + r.size, 0);
		const most = this.limits.memory === null ? Number.POSITIVE_INFINITY : this.limits.memory * GB, commands = rest.filter((r) => !isProgram(r));
		// A program that is ended breaks off a Bot's line, so it is its commands first.
		for (const r of [...commands, ...rest.filter(isProgram)].filter((r) => r.size >= SMALL).sort((a, b) => Number(isProgram(a)) - Number(isProgram(b)) || b.size - a.size)) {
			if (this.#memory <= most) break;
			programs.get(r.pid)?.(`What runs for your Bots took more than the ${this.limits.memory} GB of memory that you allow.`);
			this.#with.end(r.pid);
			this.#memory -= r.size;
		}
		return commands;
	}

	async #files(commands: readonly Process[]): Promise<void> {
		const { home, count, free, now, end } = this.#with, left = free(home), was = this.#disk;
		if (now() < this.#next && this.#left - left < GB) return;
		const begun = now();
		this.#disk = await count(home);
		this.#left = left;
		this.#next = now() + Math.max(REST.least, (now() - begun) * REST.times);
		const over = left <= FLOOR || this.limits.disk !== null && this.#disk > this.limits.disk * GB;
		// Who makes room is not ended for it.
		if (over && was && this.#disk > was + GROWN) for (const r of commands) end(r.pid);
	}
}
