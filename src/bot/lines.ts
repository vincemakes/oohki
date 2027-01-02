// Everything a Bot has to do is a stored line. A line is written down before anything else happens, the lines of one Bot
// are done in order, and a line is crossed off only when kiso's log shows that its run ended. This file is the paper;
// who does the lines is in bots.ts.
import { randomInt } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import type { Shown } from "./turns.ts";

/** `queued`: not begun. `working`: begun, its run is in the log of `session` after event `after`. `failed`: the run could
 *  not go on, `problem` says why; it is still the Bot's to do. `done`: ended, at event `upto`. `dropped`: taken back.
 *  `stopped`: begun, and not wanted any more while nobody was at it, so that the log does not say how it ended. `read`: the Bot
 *  has read it while it was at another, `readIn`; it ends with that one and as that one does. */
export type LineState = "queued" | "working" | "failed" | "read" | "done" | "dropped" | "stopped";

export interface Problem {
	readonly code: string;
	readonly message: string;
	/** The program that could not go on, when the Bot runs on one. */
	readonly by?: string;
	/** When it is tried again without the person; */
	readonly again?: number;
	/** and how often in a row it could not go on. */
	readonly tries?: number;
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
	readonly from: From;
	/** Said in the team chat: the post it is. */
	readonly post: number | null;
	/** Up to which post of the team chat the Bot was told with this line. */
	readonly heard: number | null;
	/** The line that the Bot was at when it read this one. The log of that one says so. */
	readonly readIn: number | null;
	/** Set when another chief handed work over with it. */
	readonly handed: Handed | null;
	/** The names of the pictures the person sent with it, and of other files: `isFile`. */
	readonly pictures: readonly string[];
	/** The question that they answer with it, as it was put to them. */
	readonly question: string | null;
	/** The pictures and videos the Bot showed in its answer. */
	readonly shows: readonly Shown[];
	/** Set when the person said it to this Bot alone while it had something to do for who directs it: the line in which that one was told of it, or 0. */
	readonly toldIn: number | null;
}
/** What goes from one team to another. Kept with the line that tells of it, for who gave it away may be gone later. */
export interface Handed {
	/** The step it was done in, so that the same step hands nothing over twice. */
	readonly step: string;
	/** The line it was done in, which shows where it stands. Absent: from before anybody was told that. */
	readonly line?: number;
	/** The chief whose it was. */
	readonly by: string;
	readonly title: string;
	readonly task: string;
	/** Whole paths, where they are now. */
	readonly files: readonly string[];
}

/** Which posts: numbers between these two, neither of them included. `team`: of all teams when it is not named. */
export interface Page { readonly team?: string | undefined; readonly after?: number | undefined; readonly before?: number | undefined; readonly limit?: number | undefined; readonly byPerson?: boolean; readonly kinds?: readonly Post["kind"][] }
/** One thing in the team chat. It is written down in the same step as what it is about, and holds none of it: `what` is the
 *  number of the line that was said or answered, of the task that was given or has ended, or of the goal that was begun or
 *  has ended. So nothing said is there twice, and what is taken back is gone here too. */
export interface Post {
	readonly id: number;
	readonly kind: "said" | "answer" | "given" | "report" | "begun" | "ended";
	readonly what: number;
	/** The Bot. Null: the person. */
	readonly by: string | null;
	readonly at: number;
	/** The chief whose team it was said in. */
	readonly team: string;
}

/** What a line belongs to. The person's own lines belong to nothing, unless a goal is begun or worked for in one. */
export interface From {
	/** The task it is a part of, */
	readonly task: number | null;
	/** the goal that it serves, */
	readonly goal: number | null;
	/** and the person's line that all this came from. */
	readonly root: number | null;
}
const NOTHING: From = { task: null, goal: null, root: null };
/** Still to be done, or to its end. */
export const isLive = (l: Line): boolean => l.state === "queued" || l.state === "working" || l.state === "failed" || l.state === "read";

/** A piece of work that one Bot gave another. `open`: until the last line it led to has ended. */
export interface Task {
	readonly id: number;
	/** The step it was given in, so that the same step gives nothing twice. */
	readonly step: string;
	readonly goal: number | null;
	readonly root: number;
	/** Who gave it, and in which line. */
	readonly by: string;
	readonly line: number;
	/** Whose it is. */
	readonly bot: string;
	readonly title: string;
	readonly task: string;
	readonly state: "open" | "done" | "stopped" | "limit";
	readonly at: number;
	readonly endedAt: number | null;
	/** What came of it, in the words of who did it. */
	readonly says: string | null;
	/** Who gave it knows, or need not know any more. */
	readonly told: boolean;
	/** The one it took the place of, which was taken back. */
	readonly instead: number | null;
	/** The person asked for it, in the team chat, for a goal that the Bot is in on. `line` is what they said, and the chief is told
	 *  what came of it. */
	readonly asked: boolean;
}
const ASKED = "said ";

/** What a Bot does at a set time. */
export interface Schedule {
	readonly id: number;
	/** The step it was set in, so that the same step sets nothing twice. */
	readonly step: string;
	readonly bot: string;
	readonly title: string;
	readonly task: string;
	/** "09:00", as the person's clock shows it: */
	readonly time: string;
	/** on these days of the week, every day when there are none; */
	readonly days: readonly string[];
	/** or once, on this one. */
	readonly date: string | null;
	/** The last day of those that come again, if there is one. */
	readonly until: string | null;
	/** `over`: its last time has been. */
	readonly state: "on" | "paused" | "over" | "removed";
	/** The Bot has set it by itself, and nobody was asked. */
	readonly own: boolean;
	/** Instead of a time: a command that is run every so many minutes. Only when it prints another thing than before is there something to do. */
	readonly watch: string | null;
	readonly every: number | null;
	/** What it printed when it was last looked at, */
	readonly saw: string | null;
	/** and how many times in a row since then it could not be. */
	readonly fails: number;
	/** Every time up to this one has been done, made up for, or is not wanted. */
	readonly upto: number;
	/** It was asked for in the team chat: what comes of it is said there. */
	readonly chat: boolean;
	/** The goal that it is for. */
	readonly goal: number | null;
}

export interface Check { readonly met: boolean; readonly how: string; readonly file?: string }
/** What the person wants to be reached, and has agreed to be worked for without being asked at each turn. */
export interface Goal {
	readonly id: number;
	/** What it is called among Bots, and its folder. */
	readonly code: string;
	readonly step: string;
	/** The line it was agreed to in. */
	readonly line: number;
	readonly title: string;
	readonly what: string;
	readonly doneWhen: readonly string[];
	/** The Bots that are in on it. */
	readonly team: readonly string[];
	/** `missed`: ended without all that was wanted. `stopped`: by the person. `replaced`: they agreed to another in its place. */
	readonly state: "open" | "done" | "missed" | "stopped" | "replaced";
	/** The one that it took the place of, and goes on from what was made for that. */
	readonly instead: number | null;
	readonly at: number;
	readonly endedAt: number | null;
	/** How many tasks it may take, without those that come with its time. */
	readonly most: number;
	/** When they gave it a time: until then nobody is waited for. */
	readonly until: number | null;
	/** Sites that are read and loaded from for it without asking. */
	readonly sites: readonly string[];
	/** Folders of the person's, whole paths, that all who are in on it read in while it is open. */
	readonly folders: readonly string[];
	/** When the person had the work on it stopped: nobody goes on with it until they want that. */
	readonly paused: number | null;
	/** At its end: how each condition stands, in their order. */
	readonly checks: readonly Check[] | null;
}

/** What a chief wants to know of the person for a goal, and goes on without. */
export interface Question {
	readonly id: number;
	/** The step it was asked in, so that the same step asks nothing twice. */
	readonly step: string;
	readonly goal: number;
	readonly ask: string;
	/** What the chief suggests, and what is done until there is an answer. */
	readonly note: string;
	readonly choices: readonly string[];
	/** `answered`: by the person, right there. `settled`: they said it in the conversation, and the chief has taken it from there. One
	 *  that is still open when its goal ends was never answered. */
	readonly state: "open" | "answered" | "settled" | "withdrawn";
	readonly at: number;
	readonly answer: string | null;
	/** The person's line that has answered it. */
	readonly line: number | null;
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
	readonly removed: readonly number[];
	readonly undone: boolean;
}

type Row = Record<string, string | number | null>;

const lineOf = (r: Row): Line => ({
	id: r["id"] as number, bot: r["bot"] as string, text: r["text"] as string, state: r["state"] as LineState, at: r["at"] as number,
	session: r["session"] as string | null, after: r["after"] as number | null, upto: r["upto"] as number | null,
	endedAt: r["ended_at"] as number | null, problem: r["problem"] === null ? null : JSON.parse(r["problem"] as string) as Problem, news: r["news"] as string | null,
	from: { task: r["task"] as number | null, goal: r["goal"] as number | null, root: r["root"] as number | null }, post: r["post"] as number | null, heard: r["heard"] as number | null, readIn: r["read_in"] as number | null, handed: r["handed"] === null ? null : JSON.parse(r["handed"] as string) as Handed, pictures: r["pictures"] === null ? [] : JSON.parse(r["pictures"] as string) as string[], question: r["question"] as string | null, shows: r["shows"] === null ? [] : JSON.parse(r["shows"] as string) as Shown[], toldIn: r["told_in"] as number | null,
});
const taskOf = (r: Row): Task => ({
	id: r["id"] as number, step: r["step"] as string, goal: r["goal"] as number | null, root: r["root"] as number, by: r["by"] as string, line: r["line"] as number, bot: r["bot"] as string, title: r["title"] as string, task: r["task"] as string,
	state: r["state"] as Task["state"], at: r["at"] as number, endedAt: r["ended_at"] as number | null, says: r["says"] as string | null, told: r["told"] === 1, instead: r["instead"] as number | null, asked: (r["step"] as string).startsWith(ASKED),
});
/** Of letters and digits, with both in it: no word, and no number that a task or a question has too. Without what looks alike. */
export function newCode(): string {
	for (;;) {
		const code = Array.from({ length: 4 }, () => "23456789bcdfghjkmnpqrstvwxyz"[randomInt(28)]).join("");
		if (/\d/.test(code) && /\D/.test(code)) return code;
	}
}
/** The one of these that a Bot means. */
export const goalCalled = (goals: readonly Goal[], name: unknown): Goal | undefined => { const code = String(name).trim().toLowerCase().replace(/^goal\s+/, ""); return goals.find((g) => g.code === code); };
export const isNone = (name: unknown): boolean => /^none$/i.test(String(name).trim());
const goalOf = (r: Row): Goal => ({
	// From before they had one: what was told of it, and its folder, is by its number.
	code: r["code"] as string | null ?? String(r["id"]), id: r["id"] as number, step: r["step"] as string, line: r["line"] as number, title: r["title"] as string, what: r["what"] as string, doneWhen: JSON.parse(r["done_when"] as string) as string[], team: JSON.parse(r["team"] as string) as string[],
	state: r["state"] as Goal["state"], at: r["at"] as number, endedAt: r["ended_at"] as number | null, most: r["most"] as number, until: r["until"] as number | null, paused: r["paused"] as number || null, instead: r["instead"] as number | null, sites: JSON.parse(r["sites"] as string) as string[], folders: JSON.parse(r["folders"] as string) as string[], checks: r["checks"] === null ? null : JSON.parse(r["checks"] as string) as Check[],
});
const scheduleOf = (r: Row): Schedule => ({
	id: r["id"] as number, step: r["step"] as string, bot: r["bot"] as string, title: r["title"] as string, task: r["task"] as string, time: r["time"] as string, days: JSON.parse(r["days"] as string) as string[], date: r["date"] as string | null, until: r["until"] as string | null,
	state: r["state"] as Schedule["state"], upto: r["upto"] as number, chat: r["chat"] === 1, own: r["own"] === 1, goal: r["goal"] as number | null,
	watch: r["watch"] as string | null, every: r["every"] as number | null, saw: r["saw"] as string | null, fails: r["fails"] as number,
});
const questionOf = (r: Row): Question => ({ id: r["id"] as number, step: r["step"] as string, goal: r["goal"] as number, ask: r["ask"] as string, note: r["note"] as string, choices: JSON.parse(r["choices"] as string) as string[], state: r["state"] as Question["state"], at: r["at"] as number, answer: r["answer"] as string | null, line: r["line"] as number | null });
const stretchOf = (r: Row): Stretch => ({ id: r["id"] as string, bot: r["bot"] as string, prompt: r["prompt"] as string, at: r["at"] as number, knew: r["knew"] as string | null, closed: r["closed"] === 1 });
const postOf = (r: Row): Post => ({ id: r["id"] as number, kind: r["kind"] as Post["kind"], what: r["what"] as number, by: r["by"] as string | null, at: r["at"] as number, team: r["team"] as string | null ?? "" });
const changeOf = (r: Row): MemoryChange => ({ execution: r["execution"] as string, bot: r["bot"] as string, added: r["added"] as number | null, removed: r["removed"] === null ? [] : [r["removed"] as number, ...JSON.parse(r["also"] as string) as number[]], undone: r["undone"] === 1 });

export class AlreadyRunningError extends Error {
	constructor() {
		super("Oohki is already running on this folder.");
		this.name = "AlreadyRunningError";
	}
}

/** Whose team chat something is in: every team is named by its chief. `first`: of what was there before there were several. */
export interface Teams { readonly first: string; readonly of: (bot: string) => string }

export class Lines {
	readonly #db: DatabaseSync;
	readonly #teams: Teams | undefined;
	/** Within a step that is written down as one. */
	#inOne = false;
	readonly #codes: (n: number) => string;

	/** `codes`: what the next goal is called, the `n`th. */
	constructor(file: string, teams?: Teams, codes: (n: number) => string = newCode) {
		this.#codes = codes;
		this.#db = new DatabaseSync(file);
		this.#teams = teams;
		// One process does the lines. The lock is the file's own, so it goes when the process does, however it ends.
		try {
			this.#db.exec(`PRAGMA locking_mode = EXCLUSIVE; PRAGMA foreign_keys = ON;
				BEGIN IMMEDIATE;
				CREATE TABLE IF NOT EXISTS stretch (
					id TEXT PRIMARY KEY, bot TEXT NOT NULL, n INTEGER NOT NULL, prompt TEXT NOT NULL, at INTEGER NOT NULL, knew TEXT, closed INTEGER NOT NULL DEFAULT 0,
					UNIQUE (bot, n)) STRICT;
				CREATE TABLE IF NOT EXISTS line (
					id INTEGER PRIMARY KEY AUTOINCREMENT, bot TEXT NOT NULL, text TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'queued', at INTEGER NOT NULL,
					session TEXT REFERENCES stretch (id), after INTEGER, upto INTEGER, ended_at INTEGER, problem TEXT, news TEXT, task INTEGER, goal INTEGER, root INTEGER, post INTEGER, heard INTEGER) STRICT;
				CREATE INDEX IF NOT EXISTS line_of_bot ON line (bot, id);
				CREATE TABLE IF NOT EXISTS memory_change (
					execution TEXT PRIMARY KEY, bot TEXT NOT NULL, added INTEGER, removed INTEGER, undone INTEGER NOT NULL DEFAULT 0, also TEXT NOT NULL DEFAULT '[]') STRICT;
				CREATE TABLE IF NOT EXISTS counter (name TEXT PRIMARY KEY, value INTEGER NOT NULL) STRICT;
				CREATE TABLE IF NOT EXISTS goal (
					id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, line INTEGER NOT NULL, title TEXT NOT NULL, what TEXT NOT NULL, done_when TEXT NOT NULL, team TEXT NOT NULL,
					state TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, ended_at INTEGER, most INTEGER NOT NULL, checks TEXT, until INTEGER, sites TEXT NOT NULL DEFAULT '[]', folders TEXT NOT NULL DEFAULT '[]', paused INTEGER NOT NULL DEFAULT 0, instead INTEGER, code TEXT) STRICT;
				CREATE TABLE IF NOT EXISTS task (
					id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, goal INTEGER REFERENCES goal (id), root INTEGER NOT NULL, by TEXT NOT NULL, line INTEGER NOT NULL, bot TEXT NOT NULL, title TEXT NOT NULL, task TEXT NOT NULL,
					state TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, ended_at INTEGER, says TEXT, told INTEGER NOT NULL DEFAULT 0, instead INTEGER) STRICT;
				CREATE TABLE IF NOT EXISTS post (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, what INTEGER NOT NULL, by TEXT, at INTEGER NOT NULL, team TEXT, UNIQUE (kind, what)) STRICT;
				CREATE TABLE IF NOT EXISTS schedule (
					id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, bot TEXT NOT NULL, title TEXT NOT NULL, task TEXT NOT NULL, time TEXT NOT NULL, days TEXT NOT NULL, date TEXT, until TEXT,
					state TEXT NOT NULL DEFAULT 'on', upto INTEGER NOT NULL, chat INTEGER NOT NULL DEFAULT 0, own INTEGER NOT NULL DEFAULT 0,
					watch TEXT, every INTEGER, saw TEXT, fails INTEGER NOT NULL DEFAULT 0, goal INTEGER) STRICT;
				CREATE TABLE IF NOT EXISTS question (
					id INTEGER PRIMARY KEY AUTOINCREMENT, step TEXT NOT NULL UNIQUE, goal INTEGER NOT NULL REFERENCES goal (id), ask TEXT NOT NULL, note TEXT NOT NULL, choices TEXT NOT NULL,
					state TEXT NOT NULL DEFAULT 'open', at INTEGER NOT NULL, answer TEXT, line INTEGER) STRICT;
				COMMIT;`);
			// From before anything but the person could say a line, before Bots worked together, before the team chat, before a goal could have a time, before a Bot read one while it was at another, before a task could take the place of another, before a goal had folders to read in, before there were several teams, before one could hand over to another, before a line could have pictures, before one could answer a question, before an answer could have pictures, before a goal could rest, before one could take the place of another, before a schedule could have a last day, before several facts could go at once, before a Bot could set itself a day, before it could be told when something changes, before that could be for a goal, before who directs a Bot heard what they said to it, and before a goal was called by more than its number.
			for (const [table, columns] of [["line", [["news", "TEXT"], ["task", "INTEGER"], ["goal", "INTEGER"], ["root", "INTEGER"], ["post", "INTEGER"], ["heard", "INTEGER"], ["read_in", "INTEGER"], ["handed", "TEXT"], ["pictures", "TEXT"], ["question", "TEXT"], ["shows", "TEXT"], ["told_in", "INTEGER"]]], ["schedule", [["chat", "INTEGER NOT NULL DEFAULT 0"], ["until", "TEXT"], ["own", "INTEGER NOT NULL DEFAULT 0"], ["watch", "TEXT"], ["every", "INTEGER"], ["saw", "TEXT"], ["fails", "INTEGER NOT NULL DEFAULT 0"], ["goal", "INTEGER"]]], ["goal", [["until", "INTEGER"], ["sites", "TEXT NOT NULL DEFAULT '[]'"], ["folders", "TEXT NOT NULL DEFAULT '[]'"], ["paused", "INTEGER NOT NULL DEFAULT 0"], ["instead", "INTEGER"], ["code", "TEXT"]]], ["task", [["instead", "INTEGER"]]], ["post", [["team", "TEXT"]]], ["memory_change", [["also", "TEXT NOT NULL DEFAULT '[]'"]]]] as const) {
				const has = new Set((this.#db.prepare(`PRAGMA table_info(${table})`).all() as Row[]).map((c) => c["name"]));
				for (const [name, type] of columns) if (!has.has(name)) this.#db.exec(`ALTER TABLE ${table} ADD COLUMN ${name} ${type}`);
			}
			this.#db.exec("CREATE UNIQUE INDEX IF NOT EXISTS news_of_bot ON line (bot, news); CREATE INDEX IF NOT EXISTS line_of_task ON line (task) WHERE task IS NOT NULL; CREATE INDEX IF NOT EXISTS line_of_goal ON line (goal) WHERE goal IS NOT NULL; CREATE INDEX IF NOT EXISTS line_of_post ON line (post) WHERE post IS NOT NULL; CREATE INDEX IF NOT EXISTS line_read_in ON line (read_in) WHERE read_in IS NOT NULL; CREATE INDEX IF NOT EXISTS line_handed ON line (id) WHERE handed IS NOT NULL; CREATE INDEX IF NOT EXISTS line_told_in ON line (told_in) WHERE told_in IS NOT NULL; CREATE INDEX IF NOT EXISTS question_of_goal ON question (goal); CREATE INDEX IF NOT EXISTS question_of_line ON question (line) WHERE line IS NOT NULL");
			if (teams) this.#db.prepare("UPDATE post SET team = ? WHERE team IS NULL").run(teams.first);
		} catch (e) {
			this.#db.close();
			if (/locked|busy/i.test(String(e))) throw new AlreadyRunningError();
			throw e;
		}
	}

	/** `tell`: who directs it is to be told. */
	add(bot: string, text: string, at: number, pictures: readonly string[] = [], tell = false): Line {
		return lineOf(this.#db.prepare("INSERT INTO line (bot, text, at, pictures, told_in) VALUES (?, ?, ?, ?, ?) RETURNING *").get(bot, text, at, pictures.length ? JSON.stringify(pictures) : null, tell ? 0 : null) as Row);
	}
	/** What the person said to these Bots alone, and who directs them has not heard. */
	unheardOf(bots: readonly string[]): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE told_in = 0 AND state <> 'dropped' AND bot IN (SELECT value FROM json_each(?)) ORDER BY id").all(JSON.stringify(bots)) as Row[]).map(lineOf); }
	/** That one heard it in this line. False: that is known. */
	heardIn(id: number, line: number): boolean { return this.#db.prepare("UPDATE line SET told_in = ? WHERE id = ? AND told_in = 0").run(line, id).changes > 0; }
	toldIn(line: number): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE told_in = ? AND state <> 'dropped' ORDER BY id").all(line) as Row[]).map(lineOf); }
	/** Since this line of the Bot's. */
	saidAlone(bot: string, since: number): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE told_in IS NOT NULL AND bot = ? AND id > ? AND state <> 'dropped' ORDER BY id").all(bot, since) as Row[]).map(lineOf); }

	/** Undefined when it was told under this name before. */
	addNews(bot: string, news: string, text: string, at: number, { task, goal, root }: From = NOTHING): Line | undefined {
		const r = this.#db.prepare("INSERT INTO line (bot, text, at, news, task, goal, root) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (bot, news) DO NOTHING RETURNING *").get(bot, text, at, news, task, goal, root) as Row | undefined;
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

	begin(id: number, session: string, after: number, heard: number | null = null): Line {
		return lineOf(this.#db.prepare("UPDATE line SET state = 'working', session = ?, after = ?, heard = ?, problem = NULL WHERE id = ? RETURNING *").get(session, after, heard, id) as Row);
	}

	again(id: number): Line {
		return lineOf(this.#db.prepare("UPDATE line SET state = 'working', problem = NULL WHERE id = ? RETURNING *").get(id) as Row);
	}

	fail(id: number, problem: Problem): void {
		this.#db.prepare("UPDATE line SET state = 'failed', problem = ? WHERE id = ?").run(JSON.stringify(problem), id);
	}

	/** `knew`: what is kept now, which its stretch has seen come about. `quiet`: there was nothing to tell, so nothing is said in the
	 *  team chat. */
	done(id: number, upto: number, at: number, knew: string, quiet = false, shows: readonly Shown[] = []): void {
		this.#whole(() => {
			this.#db.prepare("UPDATE stretch SET knew = ? WHERE id = (SELECT session FROM line WHERE id = ?)").run(knew, id);
			this.#db.prepare("UPDATE line SET state = 'done', upto = ?, ended_at = ?, problem = NULL, shows = ? WHERE id = ?").run(upto, at, shows.length ? JSON.stringify(shows) : null, id);
			this.#withIt(id, "done", at);
			if (!quiet) this.#answered(id, at);
		});
	}

	/** Under which name that is kept which one of these Bots showed so last. */
	shown(bots: readonly string[], said: string): string | undefined {
		for (const r of this.#db.prepare("SELECT shows FROM line WHERE shows IS NOT NULL AND bot IN (SELECT value FROM json_each(?)) ORDER BY id DESC LIMIT 100").iterate(JSON.stringify(bots))) { const it = (JSON.parse((r as Row)["shows"] as string) as Shown[]).find((x) => x.said === said); if (it) return it.name; }
		return undefined;
	}

	/** See `stopped`. */
	leave(id: number, upto: number, at: number): void {
		this.#whole(() => { this.#db.prepare("UPDATE line SET state = 'stopped', upto = ?, ended_at = ?, problem = NULL WHERE id = ?").run(upto, at, id); this.#withIt(id, "stopped", at); this.#answered(id, at); });
	}

	/** What it had answered is open again, and what was told in it is still to be told. */
	drop(id: number): void {
		this.#whole(() => {
			this.#db.prepare("UPDATE line SET told_in = 0 WHERE told_in = ?").run(id);
			this.#db.prepare("UPDATE question SET state = 'open', answer = NULL, line = NULL WHERE line IN (SELECT id FROM line WHERE id = ? OR read_in = ?)").run(id, id);
			this.#db.prepare("UPDATE line SET state = 'dropped' WHERE id = ? OR read_in = ?").run(id, id);
		});
	}

	/** What the person has said and the Bot has not begun on, oldest first. */
	unread(bot: string): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE bot = ? AND state = 'queued' AND news IS NULL ORDER BY id").all(bot) as Row[]).map(lineOf); }
	/** The Bot has read this one, and with it what was said in the team chat until then, while it was at that one. False: it is not such a line, or that is known. */
	read(id: number, into: Line, text: string): boolean {
		return this.#db.prepare("UPDATE line SET state = 'read', read_in = ?, heard = post WHERE id = ? AND bot = ? AND text = ? AND news IS NULL AND state = 'queued'").run(into.id, id, into.bot, text).changes > 0;
	}
	readIn(id: number): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE read_in = ? AND state <> 'dropped' ORDER BY id").all(id) as Row[]).map(lineOf); }
	#withIt(id: number, state: "done" | "stopped", at: number): void { this.#db.prepare("UPDATE line SET state = ?, ended_at = ? WHERE read_in = ? AND state = 'read'").run(state, at, id); }

	/** Oldest first. `before`: only lines older than this one; `limit`: the newest so many of them; `own`: without those that were read while the Bot was at another; `receipts`: with those, which are for the person only. */
	of(bot: string, { before = Number.MAX_SAFE_INTEGER, limit = -1, own = false, receipts = false }: { readonly before?: number | undefined; readonly limit?: number | undefined; readonly own?: boolean; readonly receipts?: boolean } = {}): Line[] {
		return (this.#db.prepare(`SELECT * FROM line WHERE bot = ? AND id < ? AND state <> 'dropped'${own ? " AND read_in IS NULL" : ""}${receipts ? "" : " AND (news IS NULL OR news NOT LIKE 'receipt %')"} ORDER BY id DESC LIMIT ?`).all(bot, before, limit) as Row[]).reverse().map(lineOf);
	}

	/** When the person last said something to it. */
	lastSaid(bot: string): number { return (this.#db.prepare("SELECT COALESCE(MAX(at), 0) AS at FROM line WHERE bot = ? AND news IS NULL AND state <> 'dropped'").get(bot) as Row)["at"] as number; }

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

	// ---- what Bots do together --------------------------------------------------

	/** All of it or nothing: a task without its line would never be done, and a report without its mark would be told again. */
	#whole<T>(what: () => T): T {
		if (this.#inOne) return what();
		this.#db.exec("BEGIN IMMEDIATE"); this.#inOne = true;
		try { const made = what(); this.#db.exec("COMMIT"); return made; } catch (e) { this.#db.exec("ROLLBACK"); throw e; } finally { this.#inOne = false; }
	}
	#tasks(where: string, ...by: (string | number)[]): Task[] { return (this.#db.prepare(`SELECT * FROM task WHERE ${where} ORDER BY id`).all(...by) as Row[]).map(taskOf); }

	/** `text`: what the other Bot is told, which names the task's number. The one it takes the place of ends in the same step, and nobody is told of that: who gave both knows. */
	give({ step, goal, root, by, line, bot, title, task, at, instead }: Omit<Task, "id" | "state" | "endedAt" | "says" | "told" | "asked">, text: (id: number) => string): { readonly task: Task; readonly line: Line } {
		return this.#whole(() => {
			if (instead !== null) { this.endTask(instead, "stopped", "", at); this.report([this.task(instead)!]); }
			const given = taskOf(this.#db.prepare("INSERT INTO task (step, goal, root, by, line, bot, title, task, at, instead) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *").get(step, goal, root, by, line, bot, title, task, at, instead) as Row);
			if (goal !== null) this.join(goal, bot);
			this.#post("given", given.id, by, by, at);
			return { task: given, line: this.addNews(bot, `task ${given.id}`, text(given.id), at, { task: given.id, goal, root })! };
		});
	}
	task(id: number): Task | undefined { return this.#tasks("id = ?", id)[0]; }
	taskAt(step: string): Task | undefined { return this.#tasks("step = ?", step)[0]; }
	/** What was given in the place of this one. */
	insteadOf(id: number): Task | undefined { return this.#tasks("instead = ?", id)[0]; }
	openTasks(): Task[] { return this.#tasks("state = 'open'"); }
	/** Ended, and who gave them has not heard of it. */
	untold(): Task[] { return this.#tasks("state <> 'open' AND told = 0"); }
	tasksIn(line: number): Task[] { return this.#tasks("line = ?", line); }
	tasksFor(goal: number): Task[] { return this.#tasks("goal = ?", goal); }
	/** Given for no goal, out of one line of the person's. */
	tasksFrom(root: number): Task[] { return this.#tasks("goal IS NULL AND root = ?", root); }
	endTask(id: number, state: Exclude<Task["state"], "open">, says: string, at: number): void {
		this.#whole(() => {
			const r = this.#db.prepare("UPDATE task SET state = ?, says = ?, ended_at = ? WHERE id = ? AND state = 'open' RETURNING *").get(state, says, at, id) as Row | undefined, task = r && taskOf(r);
			// What the person asked for was answered in the line itself.
			if (task && !task.asked) this.#post("report", id, task.bot, task.bot, at);
		});
	}
	/** The line that tells who gave them, or none when there is nobody to tell. */
	report(tasks: readonly Task[], line?: { readonly bot: string; readonly news: string; readonly text: string; readonly at: number; readonly from: From }): Line | undefined {
		return this.#whole(() => {
			for (const { id } of tasks) this.#db.prepare("UPDATE task SET told = 1 WHERE id = ?").run(id);
			return line && this.addNews(line.bot, line.news, line.text, line.at, line.from);
		});
	}
	/** What a Bot was told under a name that begins like this. */
	toldAs(bot: string, start: string): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE bot = ? AND substr(news, 1, ?) = ? ORDER BY id").all(bot, start.length, start) as Row[]).map(lineOf); }
	/** Every line that belongs to a task or serves a goal, also those taken back. */
	linesOf(what: "task" | "goal", id: number): Line[] { return (this.#db.prepare(`SELECT * FROM line WHERE ${what} = ? ORDER BY id`).all(id) as Row[]).map(lineOf); }

	/** `instead`: if that one is still open, it ends with this. */
	beginGoal({ step, line, title, what, doneWhen, team, at, most, until, sites, folders, instead }: Omit<Goal, "id" | "code" | "state" | "endedAt" | "checks" | "paused">): Goal {
		return this.#whole(() => {
			const taken = this.goals().map((g) => g.code);
			let code: string;
			do code = this.#codes(taken.length + 1); while (taken.includes(code));
			const { bot } = this.get(line)!, goal = goalOf(this.#db.prepare("INSERT INTO goal (code, step, line, title, what, done_when, team, at, most, until, sites, folders, instead) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *").get(code, step, line, title, what, JSON.stringify(doneWhen), JSON.stringify(team), at, most, until, JSON.stringify(sites), JSON.stringify(folders), instead) as Row);
			if (instead !== null && this.goal(instead)!.state === "open") {
				this.endGoal(instead, "replaced", null, at, bot);
				this.#leaveTasks(instead, at);
				// What the person wrote for it and nobody has read yet is read for this one.
				this.#db.prepare("UPDATE line SET goal = ? WHERE goal = ? AND bot = ? AND news IS NULL AND state = 'queued'").run(goal.id, instead, bot);
			}
			this.serve(line, goal.id);
			this.#post("begun", goal.id, bot, bot, at);
			return goal;
		});
	}
	/** What is done in this line from now on is done for this goal. */
	serve(line: number, goal: number): void { this.#db.prepare("UPDATE line SET goal = ? WHERE id = ?").run(goal, line); }
	/** Those that this chief has begun, oldest first. */
	/** Of every team, when no chief is named. */
	goals(chief?: string): Goal[] { return (chief === undefined ? this.#db.prepare("SELECT * FROM goal ORDER BY id").all() as Row[] : this.#db.prepare("SELECT goal.* FROM goal JOIN line ON line.id = goal.line WHERE line.bot = ? ORDER BY goal.id").all(chief) as Row[]).map(goalOf); }
	goal(id: number): Goal | undefined { const r = this.#db.prepare("SELECT * FROM goal WHERE id = ?").get(id) as Row | undefined; return r && goalOf(r); }
	join(goal: number, bot: string): void {
		const { team } = this.goal(goal)!;
		if (!team.includes(bot)) this.#db.prepare("UPDATE goal SET team = ? WHERE id = ?").run(JSON.stringify([...team, bot]), goal);
	}
	/** `by`: who ended it. Nobody named is the person. */
	/** `left`: the tasks that end with it, unfinished. */
	endGoal(id: number, state: Exclude<Goal["state"], "open">, checks: readonly Check[] | null, at: number, by: string | null = null, left: readonly { readonly id: number; readonly says: string }[] = []): void {
		this.#whole(() => {
			for (const t of left) { this.endTask(t.id, "limit", t.says, at); this.report([this.task(t.id)!]); }
			if (this.#db.prepare("UPDATE goal SET state = ?, checks = ?, ended_at = ? WHERE id = ? AND state = 'open'").run(state, checks && JSON.stringify(checks), at, id).changes) this.#post("ended", id, this.get(this.goal(id)!.line)!.bot, by, at);
		});
	}
	/** All at once: nobody goes on with it, nobody is told, and who leads it is told anew what there is. */
	stopGoal(id: number, chief: string, at: number): void {
		this.#whole(() => {
			this.endGoal(id, "stopped", null, at);
			this.#leaveTasks(id, at);
			this.closeStretch(chief);
		});
	}
	#leaveTasks(goal: number, at: number): void { this.#db.prepare("UPDATE task SET state = CASE state WHEN 'open' THEN 'stopped' ELSE state END, ended_at = COALESCE(ended_at, ?), told = 1 WHERE goal = ?").run(at, goal); }
	/** One chief hands work over in its `line`, to another. With a `goal` that is led by the other from then on: those who were at it
	 *  leave it, nobody of them is told what came of it, and its Bots are whom the other gives a task. `text`: what the other is told. */
	handOver({ to, line, goal, handed, at }: { readonly to: string; readonly line: Line; readonly goal: number | null; readonly handed: Handed; readonly at: number }, text: () => string): Line {
		return this.#whole(() => {
			if (goal !== null) {
				this.#leaveTasks(goal, at);
				// The answer to the person is still to come, and that belongs to nothing any more.
				this.#db.prepare("UPDATE line SET goal = NULL WHERE id = ?").run(line.id);
				this.closeStretch(line.bot);
			}
			const { id } = this.addNews(to, `handed ${goal ?? 0} ${handed.step}`, text(), at, { task: null, goal, root: null })!;
			this.#db.prepare("UPDATE line SET handed = ? WHERE id = ?").run(JSON.stringify(handed), id);
			if (goal !== null) { this.#db.prepare("UPDATE goal SET line = ?, team = '[]' WHERE id = ?").run(id, goal); this.#db.prepare("UPDATE schedule SET bot = ? WHERE goal = ? AND state IN ('on', 'paused')").run(to, goal); }
			return this.get(id)!;
		});
	}
	/** The line that a step has handed something over with. */
	handedIn(step: string): Line | undefined { return (this.#db.prepare("SELECT * FROM line WHERE handed IS NOT NULL").all() as Row[]).map(lineOf).find((l) => l.handed!.step === step); }
	/** What this chief has handed over and has no receipt for. */
	noReceipt(chief: string): Line[] { return (this.#db.prepare("SELECT * FROM line AS l WHERE handed IS NOT NULL AND json_extract(handed, '$.by') = ? AND json_extract(handed, '$.line') IS NOT NULL AND NOT EXISTS (SELECT 1 FROM line WHERE bot = ? AND news = 'receipt ' || l.id) ORDER BY id").all(chief, chief) as Row[]).map(lineOf); }
	/** It has ended: the one who gave it away has a line of that, which nobody has to do. `seen`: or only a note that there is nothing more to say. */
	receipt(chief: string, of: number, at: number, seen: boolean): Line { return lineOf(this.#db.prepare("INSERT INTO line (bot, text, at, state, ended_at, news) VALUES (?, '', ?, ?, ?, ?) RETURNING *").get(chief, at, seen ? "done" : "dropped", at, `receipt ${of}`) as Row); }
	/** The line that a Bot was at then. */
	atThen(bot: string, then: number): Line | undefined { const r = this.#db.prepare("SELECT * FROM line WHERE bot = ? AND session IS NOT NULL AND read_in IS NULL AND state <> 'dropped' AND (ended_at IS NULL OR ended_at >= ?) ORDER BY id LIMIT 1").get(bot, then) as Row | undefined; return r && lineOf(r); }
	/** All that has come of a line so far, that one included. A goal that takes the place of one of these comes of it too. */
	ledTo({ id, from }: Line): { readonly lines: Line[]; readonly tasks: Task[]; readonly goals: Goal[] } {
		const goals = (this.#db.prepare(`WITH RECURSIVE its (id) AS (SELECT id FROM goal WHERE id = ? OR line IN (SELECT id FROM line WHERE id = ? OR root = ?) UNION SELECT goal.id FROM goal JOIN its ON goal.instead = its.id)
			SELECT * FROM goal WHERE id IN its ORDER BY id`).all(from.goal, id, id) as Row[]).map(goalOf), its = JSON.stringify(goals.map((g) => g.id));
		return {
			goals, lines: (this.#db.prepare("SELECT * FROM line WHERE (id = ? OR root = ? OR goal IN (SELECT value FROM json_each(?))) AND id >= ? AND state <> 'dropped' ORDER BY id").all(id, id, its, id) as Row[]).map(lineOf),
			tasks: (this.#db.prepare("SELECT * FROM task WHERE (root = ? OR goal IN (SELECT value FROM json_each(?))) AND line >= ? ORDER BY id").all(id, its, id) as Row[]).map(taskOf),
		};
	}
	/** With which line a task went to another team, when that is how it ended here. */
	handedFrom({ goal, state, endedAt }: Task): Line | undefined { const r = goal === null || state !== "stopped" ? undefined : this.#db.prepare("SELECT * FROM line WHERE handed IS NOT NULL AND goal = ? AND at = ?").get(goal, endedAt) as Row | undefined; return r && lineOf(r); }
	extend(goal: number, more: number): void { this.#db.prepare("UPDATE goal SET most = most + ? WHERE id = ?").run(more, goal); }
	/** Since `at`, or not any more. */
	pause(goal: number, at: number | null): void { this.#db.prepare("UPDATE goal SET paused = ? WHERE id = ?").run(at ?? 0, goal); }
	/** All at once, as when it is stopped, but it stays open. */
	restGoal(id: number, chief: string, at: number): void {
		this.#whole(() => {
			this.pause(id, at);
			this.#leaveTasks(id, at);
			this.closeStretch(chief);
		});
	}
	prolong(goal: number, until: number): void { this.#db.prepare("UPDATE goal SET until = ? WHERE id = ?").run(until, goal); }

	// ---- what the person is asked, and nobody waits for ----------------------------

	/** The same step asks it once. `instead`: the one it takes the place of. */
	ask({ step, goal, ask, note, choices, at, instead }: Pick<Question, "step" | "goal" | "ask" | "note" | "choices" | "at"> & { readonly instead?: number | undefined }): Question {
		return this.#whole(() => {
			if (instead !== undefined) this.withdraw(instead);
			this.#db.prepare("INSERT INTO question (step, goal, ask, note, choices, at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (step) DO NOTHING").run(step, goal, ask, note, JSON.stringify(choices), at);
			return this.questionAt(step)!;
		});
	}
	question(id: number): Question | undefined { const r = this.#db.prepare("SELECT * FROM question WHERE id = ?").get(id) as Row | undefined; return r && questionOf(r); }
	questionAt(step: string): Question | undefined { const r = this.#db.prepare("SELECT * FROM question WHERE step = ?").get(step) as Row | undefined; return r && questionOf(r); }
	/** Those that are not answered, oldest first. */
	questions(goal: number): Question[] { return (this.#db.prepare("SELECT * FROM question WHERE goal = ? AND state = 'open' ORDER BY id").all(goal) as Row[]).map(questionOf); }
	/** What the chief has taken from this line of the person's. */
	settledIn(line: number): Question[] { return (this.#db.prepare("SELECT * FROM question WHERE line = ? AND state = 'settled' ORDER BY id").all(line) as Row[]).map(questionOf); }
	settle(id: number, answer: string, line: number): void { this.#db.prepare("UPDATE question SET state = 'settled', answer = ?, line = ? WHERE id = ? AND state = 'open'").run(answer, line, id); }
	withdraw(id: number): void { this.#db.prepare("UPDATE question SET state = 'withdrawn' WHERE id = ? AND state = 'open'").run(id); }
	/** It was not what they meant. */
	reopen(id: number): boolean { return this.#db.prepare("UPDATE question SET state = 'open', answer = NULL, line = NULL WHERE id = ? AND state = 'settled'").run(id).changes > 0; }
	/** The person answers: a line of theirs for that goal, and with it the question is closed. Closed already, or its goal over, the words are kept all the same. */
	reply(id: number, bot: string, text: string, at: number): Line {
		return this.#whole(() => {
			const q = this.question(id)!, line = this.add(bot, text, at).id;
			const open = this.goal(q.goal)!.state === "open";
			this.#db.prepare("UPDATE line SET question = ?, goal = ? WHERE id = ?").run(q.ask, open ? q.goal : null, line);
			if (open) this.#db.prepare("UPDATE question SET state = 'answered', answer = ?, line = ? WHERE id = ? AND state = 'open'").run(text, line, id);
			return this.get(line)!;
		});
	}

	// ---- the team chat -----------------------------------------------------------

	/** The same thing is not there twice, also when a crash made the step be done again. `of`: one whose team it is said in. */
	#post(kind: Post["kind"], what: number, of: string, by: string | null, at: number): void { this.#db.prepare("INSERT INTO post (kind, what, by, at, team) VALUES (?, ?, ?, ?, ?) ON CONFLICT (kind, what) DO NOTHING").run(kind, what, by, at, this.#teams?.of(of) ?? null); }
	/** What the person says there: one post, and a line for each Bot it is for. With a `goal` it is a task of that one as well,
	 *  for those who are in on it, and one more than was agreed to, for they have just asked for it. */
	say(to: readonly string[], text: string, at: number, goal?: { readonly id: number; readonly chief: string; readonly title: string }, pictures: readonly string[] = []): Line[] {
		return this.#whole(() => {
			const lines = to.map((bot) => this.add(bot, text, at, pictures).id), post = this.#db.prepare("INSERT INTO post (kind, what, at, team) VALUES ('said', ?, ?, ?) RETURNING id").get(lines[0]!, at, this.#teams?.of(to[0]!) ?? null) as { id: number }, team = goal && this.goal(goal.id)!.team;
			for (const [i, line] of lines.entries()) {
				this.#db.prepare("UPDATE line SET post = ? WHERE id = ?").run(post.id, line);
				if (!goal || !team!.includes(to[i]!)) continue;
				const { id } = this.#db.prepare("INSERT INTO task (step, goal, root, by, line, bot, title, task, at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id").get(`${ASKED}${line}`, goal.id, line, goal.chief, line, to[i]!, goal.title, text, at) as { id: number };
				this.#db.prepare("UPDATE line SET task = ?, goal = ? WHERE id = ?").run(id, goal.id, line);
				this.extend(goal.id, 1);
			}
			return lines.map((id) => this.get(id)!);
		});
	}
	#root(line: Line): Line | undefined { return line.from.root === null ? line : this.get(line.from.root); }
	/** The schedule that all this began with, if it did with one. */
	timedBy(line: Line): Schedule | undefined { const [, id] = /^time (\d+) /.exec(this.#root(line)?.news ?? "") ?? []; return id === undefined ? undefined : this.schedule(Number(id)); }
	/** Whether it began with something said there: then the answer is given there too. What is done at a set time began where that was asked for. */
	inChat(line: Line): boolean { return this.timedBy(line)?.chat ?? this.#root(line)?.post != null; }
	/** Whether what comes of it is an answer to the person, and not a report to another Bot. */
	isAnswer({ from: { task } }: Line): boolean { return task === null || this.task(task)!.asked; }
	#answered(id: number, at: number): void { const line = this.get(id)!; if (this.isAnswer(line) && this.inChat(line)) this.#post("answer", id, line.bot, line.bot, at); }
	/** The same for one that was read while the Bot was at another, and answered before that was done. */
	answeredAtOnce(id: number, at: number): void { const { bot } = this.get(id)!; this.#post("answer", id, bot, bot, at); }
	postsOf(id: number): Post[] { return (this.#db.prepare("SELECT * FROM post WHERE kind = 'said' AND id = (SELECT post FROM line WHERE id = ?) OR kind = 'answer' AND what = ? ORDER BY id").all(id, id) as Row[]).map(postOf); }
	/** Oldest first. `limit`: the newest so many of them. */
	posts({ team, after = 0, before = Number.MAX_SAFE_INTEGER, limit = -1, byPerson, kinds }: Page = {}): Post[] {
		return (this.#db.prepare(`SELECT * FROM post WHERE id > ? AND id < ?${team === undefined ? "" : " AND team = ?"}${byPerson === undefined ? "" : ` AND by IS ${byPerson ? "" : "NOT "}NULL`}${kinds ? ` AND kind IN (${kinds.map(() => "?").join(", ")})` : ""} ORDER BY id DESC LIMIT ?`).all(after, before, ...(team === undefined ? [] : [team]), ...(kinds ?? []), limit) as Row[]).reverse().map(postOf);
	}
	/** The lines that one post was, but for those taken back. */
	linesAt(post: number): Line[] { return (this.#db.prepare("SELECT * FROM line WHERE post = ? AND state <> 'dropped' ORDER BY id").all(post) as Row[]).map(lineOf); }
	/** Up to where a Bot has read, before this line. Only what is in the log was read: a line that never got there does not count. */
	heardBy(bot: string, before: number): number { return (this.#db.prepare("SELECT COALESCE(MAX(heard), 0) AS n FROM line WHERE bot = ? AND id < ? AND state = 'done'").get(bot, before) as Row)["n"] as number; }

	// ---- what is done at a set time ----------------------------------------------

	/** Of all Bots, oldest first, without those that are over or taken off. */
	schedules(): Schedule[] { return (this.#db.prepare("SELECT * FROM schedule WHERE state IN ('on', 'paused') ORDER BY id").all() as Row[]).map(scheduleOf); }
	schedule(id: number): Schedule | undefined { const r = this.#db.prepare("SELECT * FROM schedule WHERE id = ?").get(id) as Row | undefined; return r && scheduleOf(r); }
	setIn(step: string): Schedule | undefined { const r = this.#db.prepare("SELECT * FROM schedule WHERE step = ?").get(step) as Row | undefined; return r && scheduleOf(r); }
	/** The same step sets it once. */
	addSchedule({ step, bot, title, task, time, days, date, until, upto, chat, own, watch, every, saw, goal }: Omit<Schedule, "id" | "state" | "fails">): Schedule {
		this.#db.prepare("INSERT INTO schedule (step, bot, title, task, time, days, date, until, upto, chat, own, watch, every, saw, goal) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (step) DO NOTHING").run(step, bot, title, task, time, JSON.stringify(days), date, until, upto, chat ? 1 : 0, own ? 1 : 0, watch, every, saw, goal);
		return this.setIn(step)!;
	}
	setSchedule({ id, title, task, time, days, date, until, state, upto, own, watch, every, saw, fails, goal }: Schedule): void {
		this.#db.prepare("UPDATE schedule SET title = ?, task = ?, time = ?, days = ?, date = ?, until = ?, state = ?, upto = ?, own = ?, watch = ?, every = ?, saw = ?, fails = ?, goal = ? WHERE id = ?").run(title, task, time, JSON.stringify(days), date, until, state, upto, own ? 1 : 0, watch, every, saw, fails, goal, id);
	}
	/** Its line and the note that this time is done with: both or neither, or it would be done twice or never. `goal`: what is done in it is for that. */
	due(schedule: Schedule, news: string, text: string, at: number, goal: number | null): Line | undefined {
		return this.#whole(() => { const line = this.addNews(schedule.bot, news, text, at, { ...NOTHING, goal }); this.setSchedule(schedule); return line; });
	}
	/** The lines it has led to, the newest first. */
	runsOf(schedule: number, most: number): Line[] {
		return (this.#db.prepare("SELECT * FROM line WHERE news GLOB ? AND state <> 'dropped' ORDER BY id DESC LIMIT ?").all(`time ${schedule} *`, most) as Row[]).map(lineOf);
	}

	/** Numbers that are never given twice, even when what carried one is gone. */
	number(name: string): number {
		return (this.#db.prepare("INSERT INTO counter (name, value) VALUES (?, 1) ON CONFLICT (name) DO UPDATE SET value = value + 1 RETURNING value").get(name) as Row)["value"] as number;
	}

	noteChange(change: Omit<MemoryChange, "undone">): void {
		this.#db.prepare("INSERT OR REPLACE INTO memory_change (execution, bot, added, removed, also) VALUES (?, ?, ?, ?, ?)").run(change.execution, change.bot, change.added, change.removed[0] ?? null, JSON.stringify(change.removed.slice(1)));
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
