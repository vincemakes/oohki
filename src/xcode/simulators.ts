// iPhones that a Bot has started on this computer. The system runs them, so they are nobody's children here: what tells them from
// the person's own is that a Bot had just named the device when it came up.
import { execFile } from "node:child_process";
import type { Apart, Outside, Process } from "../app/room.ts";

const ID = /\b[0-9A-F]{8}(?:-[0-9A-F]{4}){3}-[0-9A-F]{12}\b/g, IS = /^launchd_sim .*\/CoreSimulator\/Devices\/([0-9A-F-]{36})\//;
/** It comes up within this time after it was named. One that a Bot had used long before is the person's when they start it. */
const COMES = 30_000;
/** Nobody has named it for so long: it was forgotten. */
const FORGOTTEN = 5 * 60_000;
/** Their memory is counted again after this time. */
const COUNTED = 30_000;

/** What each process holds by the system's own count. What `ps` says has in it, for each of three hundred, all that they share. */
type Sizes = () => Promise<ReadonlyMap<number, number>>;
const UNIT: Readonly<Record<string, number>> = { B: 1, K: 2 ** 10, M: 2 ** 20, G: 2 ** 30 };
const sizes: Sizes = () => new Promise((done) => execFile("/usr/bin/top", ["-l", "1", "-n", "10000", "-stats", "pid,mem"], { maxBuffer: 16e6 }, (_, out) => done(new Map(out.split("\n").flatMap((l) => { const m = /^\s*(\d+)\S*\s+(\d+)([BKMG])/.exec(l); return m ? [[Number(m[1]), Number(m[2]) * UNIT[m[3]!]!] as const] : []; })))));
const shut = (id: string): void => { execFile("/usr/bin/xcrun", ["simctl", "shutdown", id], () => { /* it has just ended */ }); };
const idsIn = (text: string): string[] => text.match(ID) ?? [];

export class Simulators implements Outside {
	readonly #with: { readonly sizes: Sizes; readonly shut: (id: string) => void; readonly now: () => number };
	/** When a Bot last named it. */
	readonly #named = new Map<string, number>();
	/** Those that ran at the look before. Undefined: nobody has looked, so all that run may be the person's. */
	#ran: ReadonlySet<string> | undefined;
	/** Theirs, the first one first. */
	#theirs: readonly string[] = [];
	readonly #ending = new Set<string>();
	/** Why it was shut, until a Bot that names it is told. */
	readonly #why = new Map<string, string>();
	#size: ReadonlyMap<string, number> = new Map();
	#next = 0;
	/** For tests. */
	constructor(options: { readonly sizes?: Sizes; readonly shut?: (id: string) => void; readonly now?: () => number } = {}) { this.#with = { sizes, shut, now: Date.now, ...options }; }

	/** A Bot runs something with this in it. */
	named(text: string): void { for (const id of idsIn(text)) this.#named.set(id, this.#with.now()); }
	/** Why one in it was shut, said once. */
	why(text: string): string | undefined {
		return [...new Set(idsIn(text))].flatMap((id) => { const why = this.#why.get(id); this.#why.delete(id); return why === undefined ? [] : [`Oohki shut down the simulator ${id}: ${why}`]; }).join("\n") || undefined;
	}
	rest(): void { this.#ran = undefined; }

	/** Theirs that run. One at a time: of several the one that a command is using stays, and of those the first. */
	async look(rows: readonly Process[], commands: readonly Process[]): Promise<readonly Apart[]> {
		const now = this.#with.now(), using = new Set(commands.flatMap((c) => idsIn(c.says))), run = rows.flatMap((root) => { const id = IS.exec(root.says)?.[1]; return id ? [{ id, root }] : []; });
		for (const id of using) this.#named.set(id, now);
		const were = this.#theirs, before = this.#ran, since = (id: string): number => now - (this.#named.get(id) ?? Number.NEGATIVE_INFINITY), first = (id: string): number => were.includes(id) ? were.indexOf(id) : were.length;
		const mine = run.filter(({ id }) => were.includes(id) || before && !before.has(id) && since(id) <= COMES).sort((a, b) => Number(using.has(b.id)) - Number(using.has(a.id)) || first(a.id) - first(b.id));
		this.#ran = new Set(run.map((s) => s.id));
		this.#theirs = mine.map((s) => s.id);
		for (const id of this.#ending) if (!this.#ran.has(id)) this.#ending.delete(id);
		mine.forEach(({ id }, n) => { if (n > 0) this.#end(id, "there is one at a time for all Bots, and another was in use."); else if (since(id) > FORGOTTEN) this.#end(id, `nobody had used it for ${FORGOTTEN / 60_000} minutes.`); });
		const all = (r: Process): Process[] => [r, ...rows.filter((c) => c.parent === r.pid).flatMap(all)], theirs = mine.map(({ id, root }) => ({ id, parts: all(root) }));
		if (theirs.length && now >= this.#next) {
			const size = await this.#with.sizes();
			this.#size = new Map(theirs.map(({ id, parts }) => [id, parts.reduce((sum, p) => sum + (size.get(p.pid) ?? 0), 0)]));
			this.#next = now + COUNTED;
		}
		return theirs.map(({ id, parts }) => ({ size: this.#size.get(id) ?? 0, parts, end: (why) => this.#end(id, why) }));
	}
	#end(id: string, why: string): void { if (this.#ending.has(id)) return; this.#ending.add(id); this.#why.set(id, why); this.#with.shut(id); }
}
