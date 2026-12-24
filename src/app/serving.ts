// A site that needs a server: the Bot's own command serves it, in the Bot's box, on one port of this computer, for as long as
// somebody tries it. Nothing else on this computer is within its reach, and nothing outside of it can come in.
import { execFile } from "node:child_process";
import net from "node:net";
import type { Bots } from "../bot/index.ts";

/** So long it may take until it listens, */
const COMES = 30_000;
/** and so long it goes on after the last try: as long as its page (`src/desktop/stage.ts`). */
const IDLE = 600_000;
/** Of what it prints, the end. */
const PRINTED = 1_500;

interface Served { readonly command: string; readonly port: number; readonly at: string; readonly stop: AbortController; readonly over: Promise<void>; idle: NodeJS.Timeout; printed: string; ended: boolean }

const freePort = (): Promise<number> => new Promise((yes, no) => { const s = net.createServer(); s.once("error", no); s.listen(0, "127.0.0.1", () => { const { port } = s.address() as net.AddressInfo; s.close(() => yes(port)); }); });
const listens = (port: number): Promise<boolean> => new Promise((done) => { const s = net.connect({ port, host: "localhost" }); s.once("connect", () => { s.destroy(); done(true); }); s.once("error", () => done(false)); });
/** Whether others in the same network could reach it: the box cannot tell a server for everybody from one for this computer. The
 *  system is asked, for a connection proves nothing: a proxy's network says yes to every one. */
const isOpen = (port: number): Promise<boolean> => new Promise((done) => execFile("/usr/sbin/lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN", "-Fn"], (_, out) => done(out.split("\n").some((l) => l.startsWith("n") && !/^n(127\.0\.0\.1|\[::1\]):/.test(l)))));

export class Serving {
	readonly #run: Bots["serve"];
	readonly #now = new Map<string, Served>();
	constructor(run: Bots["serve"]) { this.#run = run; }

	/** Where the command serves; begun if it is not there, or anew. Fails with a sentence for the Bot. */
	async at(bot: string, command: string, anew: boolean): Promise<{ readonly at: string; readonly begun: boolean }> {
		const there = this.#now.get(bot);
		if (there && !anew && !there.ended && there.command === command) { there.idle.refresh(); await this.#shut(bot, there.port); return { at: there.at, begun: false }; }
		await this.close(bot);
		const port = await freePort(), stop = new AbortController();
		const s: Served = { command, port, at: `http://localhost:${port}`, stop, printed: "", ended: false, idle: setTimeout(() => void this.close(bot), IDLE).unref(), over: Promise.resolve().then(() => this.#run(bot, command, { port, signal: stop.signal, heard: (text) => { s.printed = (s.printed + text).slice(-PRINTED); } })).then(({ end, output }) => { s.ended = true; if (end === "broken" && !s.printed) s.printed = output; }) };
		this.#now.set(bot, s);
		for (const until = Date.now() + COMES; Date.now() < until && !s.ended; await new Promise((r) => setTimeout(r, 100))) if (await listens(port) && !s.ended) { await this.#shut(bot, port); return { at: s.at, begun: true }; }
		const why = s.ended ? "The server ended before it could be reached." : `Nothing listened on port $PORT within ${COMES / 1000} seconds.`, said = this.printed(bot);
		await this.close(bot);
		throw new Error(`${why}${said ? ` It printed:\n${said}` : " It printed nothing."}`);
	}
	/** Ended if it is there for others too. */
	async #shut(bot: string, port: number): Promise<void> {
		if (!await isOpen(port)) return;
		await this.close(bot);
		throw new Error("The server was ended: others in the same network could have reached it. Let it listen on 127.0.0.1 only, as in listen(process.env.PORT, \"127.0.0.1\").");
	}
	/** What it printed since this was last asked. */
	printed(bot: string): string { const s = this.#now.get(bot), text = s?.printed.trim() ?? ""; if (s) s.printed = ""; return text; }

	async close(bot?: string): Promise<void> {
		await Promise.all([...this.#now].filter(([id]) => bot === undefined || id === bot).map(async ([id, s]) => { this.#now.delete(id); clearTimeout(s.idle); s.stop.abort(); await s.over; }));
	}
}
