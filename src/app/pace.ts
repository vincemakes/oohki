// Holds commands to a share of the processor: each runs for its share of the time and stands still for the rest, so that all get
// slower together and none is ended.
const TICK = 100;

export class Pace {
	readonly #tell: (pid: number, to: "SIGSTOP" | "SIGCONT") => void;
	readonly #still = new Set<number>();
	/** With 1 or more a command runs for the next tick, and pays 1 for it. */
	#held = new Map<number, number>();
	#tick: NodeJS.Timeout | undefined;
	/** 1: nobody is held. */
	share = 1;
	/** Or they would stand still for ever. */
	readonly #over = (): void => { for (const pid of this.#still) this.#go(pid); };
	constructor(tell: (pid: number, to: "SIGSTOP" | "SIGCONT") => void) { this.#tell = tell; }

	/** These are held from now on, and no others. */
	hold(pids: readonly number[], share: number): void {
		this.share = pids.length ? share : 1;
		// Whoever is new begins somewhere else in its turn, or they would all run at the same time.
		this.#held = new Map(this.share < 1 ? pids.map((pid, i) => [pid, this.#held.get(pid) ?? i / pids.length]) : []);
		for (const pid of this.#still) if (!this.#held.has(pid)) this.#go(pid);
		if (this.#held.size > 0 === (this.#tick !== undefined)) return;
		if (this.#tick) { clearInterval(this.#tick); this.#tick = undefined; process.off("exit", this.#over); return; }
		this.#tick = setInterval(() => this.#next(), TICK).unref();
		process.on("exit", this.#over);
	}
	holds(pid: number): boolean { return this.#held.has(pid); }
	#next(): void {
		for (const [pid, had] of this.#held) {
			const has = had + this.share;
			this.#held.set(pid, has >= 1 ? has - 1 : has);
			if (has >= 1) this.#go(pid); else if (!this.#still.has(pid)) { this.#still.add(pid); this.#tell(pid, "SIGSTOP"); }
		}
	}
	#go(pid: number): void { if (this.#still.delete(pid)) this.#tell(pid, "SIGCONT"); }
}
