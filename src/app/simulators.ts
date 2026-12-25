// iPhones that a Bot's command has started on this computer. The system runs them, so they are nobody's children here: what tells
// them from the person's own is that a command of a Bot had named the device before it was there.
import { execFile } from "node:child_process";
import type { Process } from "./room.ts";

const ID = /\b[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\b/g, IS = /^launchd_sim .*\/CoreSimulator\/Devices\/([0-9A-F-]{36})\//;
/** No command has used it for so long: it was forgotten. */
const FORGOTTEN = 5 * 60_000;
/** Their memory is counted again after this time. */
const COUNTED = 30_000;

/** `root`: the one that all others of it come from. */
export interface Simulator { readonly id: string; readonly root: Process; readonly parts: readonly Process[] }
/** What each holds by the system's own count. What `ps` says has in it, for each of three hundred, all that they share. */
export type Sizes = () => Promise<ReadonlyMap<number, number>>;
const UNIT: Readonly<Record<string, number>> = { B: 1, K: 2 ** 10, M: 2 ** 20, G: 2 ** 30 };
export const sizes: Sizes = () => new Promise((done) => execFile("/usr/bin/top", ["-l", "1", "-n", "10000", "-stats", "pid,mem"], { maxBuffer: 16e6 }, (_, out) => done(new Map(out.split("\n").flatMap((l) => { const m = /^\s*(\d+)\S*\s+(\d+)([BKMG])/.exec(l); return m ? [[Number(m[1]), Number(m[2]) * UNIT[m[3]!]!] as const] : []; })))));
export const shut = (id: string): void => { execFile("/usr/bin/xcrun", ["simctl", "shutdown", id], () => { /* it has just ended */ }); };

export class Simulators {
	readonly #with: { readonly sizes: Sizes; readonly shut: (id: string) => void; readonly now: () => number };
	/** When a command of theirs last named it. */
	readonly #named = new Map<string, number>();
	/** Those that ran at the look before. Undefined: nobody has looked, so all that run may be the person's. */
	#ran: ReadonlySet<string> | undefined;
	#theirs: Simulator[] = [];
	readonly #ending = new Set<string>();
	#size = new Map<string, number>();
	#next = 0;
	constructor(options: { readonly sizes: Sizes; readonly shut: (id: string) => void; readonly now: () => number }) { this.#with = options; }

	get any(): boolean { return this.#theirs.length > 0; }
	/** Nobody looks for a while. */
	rest(): void { this.#ran = undefined; }
	sizeOf(id: string): number { return this.#size.get(id) ?? 0; }

	/** Theirs that run. One at a time: of several the one that a command is using stays, and of those the first. */
	async look(rows: readonly Process[], under: ReadonlyMap<number, readonly Process[]>, commands: readonly Process[]): Promise<readonly Simulator[]> {
		const now = this.#with.now(), using = new Set(commands.flatMap((c) => c.says.match(ID) ?? [])), run = rows.flatMap((root) => { const id = IS.exec(root.says)?.[1]; return id ? [{ id, root }] : []; });
		for (const id of using) this.#named.set(id, now);
		const were = this.#theirs.map((s) => s.id), first = (id: string): number => were.includes(id) ? were.indexOf(id) : were.length, all = (r: Process): Process[] => [r, ...(under.get(r.pid) ?? []).flatMap(all)];
		const mine = run.filter(({ id }) => were.includes(id) || this.#ran && !this.#ran.has(id) && this.#named.has(id)).sort((a, b) => Number(using.has(b.id)) - Number(using.has(a.id)) || first(a.id) - first(b.id));
		this.#ran = new Set(run.map((s) => s.id));
		this.#theirs = mine.map((s) => ({ ...s, parts: all(s.root) }));
		for (const id of this.#ending) if (!this.#ran.has(id)) this.#ending.delete(id);
		mine.forEach(({ id }, n) => { if (n > 0 || now - this.#named.get(id)! > FORGOTTEN) this.end(id); });
		if (this.any && now >= this.#next) {
			const size = await this.#with.sizes();
			this.#size = new Map(this.#theirs.map((s) => [s.id, s.parts.reduce((sum, p) => sum + (size.get(p.pid) ?? 0), 0)]));
			this.#next = now + COUNTED;
		}
		return this.#theirs;
	}
	end(id: string): void { if (this.#ending.has(id)) return; this.#ending.add(id); this.#with.shut(id); }
}
