// A site that needs a server: the Bot's own command serves it, in the Bot's box, on one port of this computer, for as long as
// the Bot tries it, or the person has it open. Nothing else on this computer is within its reach, and nothing outside of it can come in.
import { execFile } from "node:child_process";
import net from "node:net";
import type { Bots } from "../bot/index.ts";

/** So many seconds it may take until it listens, */
const COMES = 30;
/** and so long it goes on after the last try: as long as its page (`src/desktop/stage.ts`). */
const IDLE = 600_000;
/** Of what it prints, the end. */
const PRINTED = 1_500;

interface Served { readonly command: string; readonly port: number; readonly at: string; readonly stop: AbortController; readonly over: Promise<void>; /** For a Bot. */ readonly idle: NodeJS.Timeout | undefined; printed: string; ended: boolean }

/** The one that is wanted, or another when somebody has that. */
const freePort = (wanted = 0): Promise<number> => new Promise((yes, no) => { const s = net.createServer(); s.once("error", (e) => { if (wanted) freePort().then(yes, no); else no(e); }); s.listen(wanted, "127.0.0.1", () => { const { port } = s.address() as net.AddressInfo; s.close(() => yes(port)); }); });
const listens = (port: number): Promise<boolean> => new Promise((done) => { const s = net.connect({ port, host: "localhost" }); s.once("connect", () => { s.destroy(); done(true); }); s.once("error", () => done(false)); });
/** What the system says of processes: the lines that begin with this letter, without it. */
const asked = (letter: string, ...what: string[]): Promise<string[]> => new Promise((done) => execFile("/usr/sbin/lsof", ["-nP", ...what, `-F${letter}`], (_, out) => done(out.split("\n").filter((l) => l.startsWith(letter)).map((l) => l.slice(1)))));
const listening = (port: number): string[] => [`-iTCP:${port}`, "-sTCP:LISTEN"];
/** Whether others in the same network could reach it: the box cannot tell a server for everybody from one for this computer. The
 *  system is asked, for a connection proves nothing: a proxy's network says yes to every one. */
const isOpen = async (port: number): Promise<boolean> => (await asked("n", ...listening(port))).some((n) => !/^(127\.0\.0\.1|\[::1\]):/.test(n));

export class Serving {
	readonly #run: Bots["serve"];
	/** By the Bot that tries it, or by the folder of what the person has open. */
	readonly #now = new Map<string, Served>();
	readonly #opening = new Map<string, Promise<string>>();
	/** Where what the person had open was last. There again, its page finds what it has kept. */
	readonly #ports = new Map<string, number>();
	constructor(run: Bots["serve"]) { this.#run = run; }

	/** Where the command serves; begun if it is not there, or anew. Fails with a sentence for the Bot. */
	async at(bot: string, command: string, anew: boolean): Promise<{ readonly at: string; readonly begun: boolean }> {
		const there = this.#now.get(bot);
		if (there && !anew && !there.ended && there.command === command) { there.idle?.refresh(); await this.#shut(bot, there.port); return { at: there.at, begun: false }; }
		return { at: await this.#begin(bot, bot, command, setTimeout(() => void this.close(bot), IDLE).unref()), begun: true };
	}
	/** For the person: as it is now, until `close`. Two clicks are one. */
	open(folder: string, bot: string, command: string): Promise<string> {
		const now = this.#opening.get(folder) ?? this.#begin(folder, bot, command).finally(() => this.#opening.delete(folder));
		this.#opening.set(folder, now);
		return now;
	}

	async #begin(who: string, bot: string, command: string, idle?: NodeJS.Timeout): Promise<string> {
		await this.close(who);
		const port = await freePort(idle ? 0 : this.#ports.get(who)), stop = new AbortController();
		const s: Served = { command, port, at: `http://localhost:${port}`, stop, printed: "", ended: false, idle, over: Promise.resolve().then(() => this.#run(bot, command, { port, signal: stop.signal, heard: (text) => { s.printed = (s.printed + text).slice(-PRINTED); } })).then(({ end, output }) => { s.ended = true; if (end === "broken" && !s.printed) s.printed = output; }) };
		this.#now.set(who, s);
		if (!idle) this.#ports.set(who, port);
		// Looked at so often, and not until a time: a computer that slept meanwhile gave it none.
		for (let n = 0; n < COMES * 10 && !s.ended; n++, await new Promise((r) => setTimeout(r, 100))) if (await listens(port) && !s.ended) { await this.#shut(who, port); return s.at; }
		const why = s.ended ? "The server ended before it could be reached." : `Nothing listened on port $PORT within ${COMES} seconds.`, said = this.printed(who);
		await this.close(who);
		throw new Error(`${why}${said ? ` It printed:\n${said}` : " It printed nothing."}`);
	}
	/** Ended if it is there for others too. */
	async #shut(who: string, port: number): Promise<void> {
		if (!await isOpen(port)) return;
		await this.close(who);
		throw new Error("The server was ended: others in the same network could have reached it. Let it listen on 127.0.0.1 only, as in listen(process.env.PORT, \"127.0.0.1\").");
	}
	/** What it printed since this was last asked. */
	printed(bot: string): string { const s = this.#now.get(bot), text = s?.printed.trim() ?? ""; if (s) s.printed = ""; return text; }

	/** The folder that the server of a Bot runs in: that is where the site is. */
	async folderOf(bot: string): Promise<string | undefined> {
		const s = this.#now.get(bot), pid = s && (await asked("p", ...listening(s.port)))[0];
		return pid && (await asked("n", "-a", "-p", pid, "-d", "cwd"))[0];
	}

	/** `at`: only if it is still there. */
	async close(who?: string, at?: string): Promise<void> {
		await Promise.all([...this.#now].filter(([id, s]) => (who === undefined || id === who) && (at === undefined || s.at === at)).map(async ([id, s]) => { this.#now.delete(id); clearTimeout(s.idle); s.stop.abort(); await s.over; }));
	}
}
