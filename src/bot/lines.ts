// Everything a Bot has to do is a stored line. A line is written down before anything else happens, the lines of one Bot
// are done in order, and a line is crossed off only when kiso's log shows that its run ended. This file is the paper;
// who does the lines is in bots.ts.
import { DatabaseSync } from "node:sqlite";

/** `queued`: not begun. `working`: begun, its run is in the log of `session` after event `after`. `failed`: the run could
 *  not go on, `problem` says why; it is still the Bot's to do. `done`: ended, at event `upto`. `dropped`: taken back. */
export type LineState = "queued" | "working" | "failed" | "done" | "dropped";

export interface Problem {
	readonly code: string;
	readonly message: string;
}

export interface Line {
	readonly id: number;
	readonly bot: string;
	readonly text: string;
	readonly state: LineState;
	readonly at: number;
	readonly session: string | null;
	readonly after: number | null;
	readonly upto: number | null;
	readonly endedAt: number | null;
	readonly problem: Problem | null;
	/** Set when Oohki says this and not the person: the name of what happened. */
	readonly news: string | null;
}

/** One stretch of a Bot's conversation: a kiso session, and exactly what it was told at its start. */
export interface Stretch {
	readonly id: string;
	readonly bot: string;
	readonly prompt: string;
	/** When it began: the day it was told. */
	readonly at: number;
	/** What was kept when its last line ended. Something else since then means that a file was changed by hand. */
	readonly knew: string | null;
	/** Set when the next line must begin a new stretch: what this one was told is no longer true. */
	readonly closed: boolean;
}

export interface MemoryChange {
	readonly execution: string;
	readonly bot: string;
	readonly added: number | null;
	readonly removed: number | null;
	readonly undone: boolean;
}

type Row = Record<string, string | number | null>;

const lineOf = (r: Row): Line => ({
	id: r["id"] as number, bot: r["bot"] as string, text: r["text"] as string, state: r["state"] as LineState, at: r["at"] as number,
	session: r["session"] as string | null, after: r["after"] as number | null, upto: r["upto"] as number | null,
	endedAt: r["ended_at"] as number | null, problem: r["problem"] === null ? null : JSON.parse(r["problem"] as string) as Problem, news: r["news"] as string | null,
});
const stretchOf = (r: Row): Stretch => ({ id: r["id"] as string, bot: r["bot"] as string, prompt: r["prompt"] as string, at: r["at"] as number, knew: r["knew"] as string | null, closed: r["closed"] === 1 });
const changeOf = (r: Row): MemoryChange => ({ execution: r["execution"] as string, bot: r["bot"] as string, added: r["added"] as number | null, removed: r["removed"] as number | null, undone: r["undone"] === 1 });

export class AlreadyRunningError extends Error {
	constructor() {
		super("Oohki is already running on this folder.");
		this.name = "AlreadyRunningError";
	}
}

export class Lines {
	readonly #db: DatabaseSync;

	constructor(file: string) {
		this.#db = new DatabaseSync(file);
		// One process does the lines. The lock is the file's own, so it goes when the process does, however it ends.
		try {
			this.#db.exec(`PRAGMA locking_mode = EXCLUSIVE; PRAGMA foreign_keys = ON;
				BEGIN IMMEDIATE;
				CREATE TABLE IF NOT EXISTS stretch (
					id TEXT PRIMARY KEY, bot TEXT NOT NULL, n INTEGER NOT NULL, prompt TEXT NOT NULL, at INTEGER NOT NULL, knew TEXT, closed INTEGER NOT NULL DEFAULT 0,
					UNIQUE (bot, n)) STRICT;
				CREATE TABLE IF NOT EXISTS line (
					id INTEGER PRIMARY KEY AUTOINCREMENT, bot TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', at INTEGER NOT NULL,
					session TEXT REFERENCES stretch (id), after INTEGER, upto INTEGER, ended_at INTEGER, problem TEXT, news TEXT) STRICT;
				CREATE INDEX IF NOT EXISTS line_of_bot ON line (bot, id);
				CREATE TABLE IF NOT EXISTS memory_change (
					execution TEXT PRIMARY KEY, bot TEXT NOT NULL, added INTEGER, removed INTEGER, undone INTEGER NOT NULL DEFAULT 0) STRICT;
				CREATE TABLE IF NOT EXISTS counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT;
				COMMIT;`);
			// From before anything but the person could say a line.
			if (!(this.#db.prepare("PRAGMA table_info(line)").all() as Row[]).some((c) => c["name"] === "news")) this.#db.exec("ALTER TABLE line ADD COLUMN news TEXT");
			this.#db.exec("CREATE UNIQUE INDEX IF NOT EXISTS news_of_bot ON line (bot, news)");
		} catch (e) {
			this.#db.close();
			if (/locked|busy/i.test(String(e))) throw new AlreadyRunningError();
			throw e;
		}
	}

	add(bot: string, text: string, at: number): Line {
		return lineOf(this.#db.prepare("INSERT INTO line (bot, text, at) VALUES (?, ?, ?) RETURNING *").get(bot, text, at) as Row);
	}

	/** Undefined when it was told under this name before. */
	addNews(bot: string, news: string, text: string, at: number): Line | undefined {
		const r = this.#db.prepare("INSERT INTO line (bot, text, at, news) VALUES (?, ?, ?, ?) ON CONFLICT (bot, news) DO NOTHING RETURNING *").get(bot, text, at, news) as Row | undefined;
		return r && lineOf(r);
	}

	get(id: number): Line | undefined {
		const r = this.#db.prepare("SELECT * FROM line WHERE id = ?").get(id) as Row | undefined;
		return r && lineOf(r);
	}

	/** The oldest line still to be done: the one the Bot is on, or will be. */
	next(bot: string): Line | undefined {
		const r = this.#db.prepare("SELECT * FROM line WHERE bot = ? AND state IN ('queued', 'working', 'failed') ORDER BY id LIMIT 1").get(bot) as Row | undefined;
		return r && lineOf(r);
	}

	begin(id: number, session: string, after: number): Line {
		return lineOf(this.#db.prepare("UPDATE line SET state = 'working', session = ?, after = ?, problem = NULL WHERE id = ? RETURNING *").get(session, after, id) as Row);
	}

	again(id: number): Line {
		return lineOf(this.#db.prepare("UPDATE line SET state = 'working', problem = NULL WHERE id = ? RETURNING *").get(id) as Row);
	}

	fail(id: number, problem: Problem): void {
		this.#db.prepare("UPDATE line SET state = 'failed', problem = ? WHERE id = ?").run(JSON.stringify(problem), id);
	}

	/** `knew`: what is kept now, which its stretch has seen come about. */
	done(id: number, upto: number, at: number, knew: string): void {
		this.#db.prepare("UPDATE stretch SET knew = ? WHERE id = (SELECT session FROM line WHERE id = ?)").run(knew, id);
		this.#db.prepare("UPDATE line SET state = 'done', upto = ?, ended_at = ?, problem = NULL WHERE id = ?").run(upto, at, id);
	}

	drop(id: number): void {
		this.#db.prepare("UPDATE line SET state = 'dropped' WHERE id = ?").run(id);
	}

	/** Oldest first. `before`: only lines older than this one; `limit`: the newest so many of them. */
	of(bot: string, { before = Number.MAX_SAFE_INTEGER, limit = -1 }: { readonly before?: number | undefined; readonly limit?: number | undefined } = {}): Line[] {
		return (this.#db.prepare("SELECT * FROM line WHERE bot = ? AND id < ? AND state <> 'dropped' ORDER BY id DESC LIMIT ?").all(bot, before, limit) as Row[]).reverse().map(lineOf);
	}

	stretch(id: string): Stretch | undefined {
		const r = this.#db.prepare("SELECT * FROM stretch WHERE id = ?").get(id) as Row | undefined;
		return r && stretchOf(r);
	}

	latestStretch(bot: string): (Stretch & { readonly lastAt: number }) | undefined {
		const r = this.#db.prepare("SELECT s.*, (SELECT COALESCE(MAX(ended_at), 0) FROM line WHERE session = s.id) AS last FROM stretch s WHERE bot = ? ORDER BY n DESC LIMIT 1").get(bot) as Row | undefined;
		return r && { ...stretchOf(r), lastAt: r["last"] as number };
	}

	newStretch(bot: string, prompt: string, at: number): Stretch {
		const n = (this.#db.prepare("SELECT COALESCE(MAX(n), 0) + 1 AS n FROM stretch WHERE bot = ?").get(bot) as Row)["n"] as number;
		return stretchOf(this.#db.prepare("INSERT INTO stretch (id, bot, n, prompt, at) VALUES (?, ?, ?, ?, ?) RETURNING *").get(`${bot}.${n}`, bot, n, prompt, at) as Row);
	}

	closeStretch(bot: string): void {
		this.#db.prepare("UPDATE stretch SET closed = 1 WHERE bot = ?").run(bot);
	}

	/** Numbers that are never given twice, even when what carried one is gone. */
	number(name: string): number {
		return (this.#db.prepare("INSERT INTO counter (name, value) VALUES (?, 1) ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value").get(name) as Row)["value"] as number;
	}

	noteChange(change: Omit<MemoryChange, "undone">): void {
		this.#db.prepare("INSERT OR REPLACE INTO memory_change (execution, bot, added, removed) VALUES (?, ?, ?, ?)").run(change.execution, change.bot, change.added, change.removed);
	}

	change(execution: string): MemoryChange | undefined {
		const r = this.#db.prepare("SELECT * FROM memory_change WHERE execution = ?").get(execution) as Row | undefined;
		return r && changeOf(r);
	}

	undo(execution: string): void {
		this.#db.prepare("UPDATE memory_change SET undone = 1 WHERE execution = ?").run(execution);
	}

	close(): void {
		this.#db.close();
	}
}
