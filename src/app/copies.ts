// Before another version of Oohki opens what is kept, a copy of it is put beside it. A version writes the data in its own way
// as soon as it opens it, and a fault in one must not cost the person their Bots.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AlreadyRunningError } from "../bot/index.ts";

/** So many are kept, the newest. */
const KEPT = 3;
/** Not copied: what the Bots make, what is made anew by itself, and the copies. No version changes it, and it can be large. */
const LEFT = new Set(["copies", "dismissed", "goals", "pictures", "scratch", "temporary", "uploads", "window"]);
const isCopy = (name: string): boolean => /^\d{4}-\d\d-\d\d-\d{6}-/.test(name);

export class NotCopiedError extends Error {
	constructor(why: unknown) {
		super(`This version of Oohki has not opened your data, for no copy of it could be put aside first. ${why instanceof Error ? why.message : String(why)}`);
		this.name = "NotCopiedError";
	}
}

/** A database is copied as it is after its last whole step, also when Oohki went down in the middle of one. */
function copyDatabase(from: string, to: string): void {
	const db = new DatabaseSync(from);
	try { db.exec("BEGIN IMMEDIATE; COMMIT"); db.prepare("VACUUM INTO ?").run(to); } catch (e) { throw /locked|busy/i.test(String(e)) ? new AlreadyRunningError() : e; } finally { db.close(); }
}

/** macOS's own command shares the space on the disk with what it copies, until one of the two changes. Node's does not. */
function duplicate(from: string, to: string): void {
	fs.mkdirSync(path.dirname(to), { recursive: true });
	if (process.platform === "darwin") execFileSync("/bin/cp", ["-Rpc", from, to], { stdio: "pipe" }); else fs.cpSync(from, to, { recursive: true });
}

/** Nothing happens when this version was the last one here, or when there is nothing yet. */
export function putAside(home: string, version: string, now = Date.now()): void {
	const note = path.join(home, "version"), was = fs.existsSync(note) ? fs.readFileSync(note, "utf8").replace(/[^\w.-]/g, "") : "earlier", copies = path.join(home, "copies");
	if (was === version) return;
	if (fs.existsSync(path.join(home, "oohki.sqlite"))) try {
		// It has its name when all of it is there.
		const part = path.join(copies, ".part"), copy = (from: string): void => duplicate(path.join(home, from), path.join(part, from));
		fs.rmSync(part, { recursive: true, force: true });
		fs.mkdirSync(part, { recursive: true, mode: 0o700 });
		for (const name of fs.readdirSync(home)) {
			if (LEFT.has(name) || /\.sqlite-/.test(name)) continue;
			if (name.endsWith(".sqlite")) copyDatabase(path.join(home, name), path.join(part, name));
			else if (name !== "bots") copy(name);
			// Of a Bot all but the files that it works with.
			else for (const bot of fs.readdirSync(path.join(home, name), { withFileTypes: true })) if (bot.isDirectory()) for (const its of fs.readdirSync(path.join(home, name, bot.name))) if (its !== "files") copy(path.join(name, bot.name, its));
		}
		fs.writeFileSync(path.join(part, "version"), was);
		fs.renameSync(part, path.join(copies, `${new Date(now).toLocaleString("sv-SE").replace(" ", "-").replaceAll(":", "")}-${was}`));
		for (const old of fs.readdirSync(copies).filter(isCopy).sort().slice(0, -KEPT)) fs.rmSync(path.join(copies, old), { recursive: true });
	} catch (e) { throw e instanceof AlreadyRunningError ? e : new NotCopiedError(e); }
	fs.writeFileSync(note, version);
}
