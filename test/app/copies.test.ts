// Another version opens what is kept: before it does, a copy is put aside, and one can go back to it.
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import pkg from "../../package.json" with { type: "json" };
import { NotCopiedError, putAside } from "../../src/app/copies.ts";
import { KeysUntilExit } from "../../src/app/keys.ts";
import { AlreadyRunningError } from "../../src/bot/index.ts";
import { newHome } from "../bot/scripted.ts";
import { app, service } from "./page.ts";

const AT = Date.parse("2026-12-31T10:30:00"), DAY = 86_400_000;
const put = (home: string, files: Record<string, string>): void => { for (const [name, text] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(home, name)), { recursive: true }); fs.writeFileSync(path.join(home, name), text); } };
const base = (file: string, sql: string): void => { fs.mkdirSync(path.dirname(file), { recursive: true }); const db = new DatabaseSync(file); db.exec(sql); db.close(); };
const said = (file: string): unknown[] => { const db = new DatabaseSync(file, { readOnly: true }); try { return db.prepare("SELECT text FROM line").all().map((r) => r["text"]); } finally { db.close(); } };
const copies = (home: string): string[] => fs.existsSync(path.join(home, "copies")) ? fs.readdirSync(path.join(home, "copies")).sort() : [];
const all = (dir: string): string[] => (fs.readdirSync(dir, { recursive: true }) as string[]).filter((f) => fs.statSync(path.join(dir, f)).isFile()).sort();
/** What an earlier version left. */
function kept(): string {
	const home = newHome(); base(path.join(home, "oohki.sqlite"), "CREATE TABLE line (text TEXT); INSERT INTO line VALUES ('Hello.')"); base(path.join(home, "spending.sqlite"), "CREATE TABLE spent (x)");
	put(home, { "settings.json": "{}", "memory/10001.md": "Tea.", "sessions/nest.1.jsonl": "1\n", "bots/nest/bot.json": "{}", "bots/nest/memory/1.md": "Coffee.", "bots/nest/files/large.bin": "x", "goals/1/page.html": "x", "scratch/nest/x": "x", "window/size.json": "{}" }); return home;
}

test("before another version opens it, all that Oohki keeps is copied, and not what the Bots make", () => {
	const home = kept(); fs.chmodSync(path.join(home, "settings.json"), 0o600); putAside(home, "0.6.0", AT); assert.deepEqual(copies(home), ["2026-12-31-103000-earlier"]); const copy = path.join(home, "copies", copies(home)[0]!);
	assert.deepEqual(all(copy), ["bots/nest/bot.json", "bots/nest/memory/1.md", "memory/10001.md", "oohki.sqlite", "sessions/nest.1.jsonl", "settings.json", "spending.sqlite", "version"]); assert.deepEqual(said(path.join(copy, "oohki.sqlite")), ["Hello."]); assert.equal(fs.statSync(path.join(copy, "settings.json")).mode & 0o777, 0o600); assert.equal(fs.statSync(copy).mode & 0o777, 0o700);
	putAside(home, "0.6.0", AT + DAY); assert.equal(copies(home).length, 1, "the same version again"); putAside(home, "0.7.0", AT + DAY); assert.deepEqual(copies(home), ["2026-12-31-103000-earlier", "2027-01-01-103000-0.6.0"]);
	// Also when the one before is taken again: what has been said since is only here.
	for (const [n, v] of ["0.6.0", "0.7.0"].entries()) putAside(home, v, AT + (n + 2) * DAY); assert.deepEqual(copies(home).map((c) => c.slice(0, 10)), ["2027-01-01", "2027-01-02", "2027-01-03"], "the last three are kept");
	const fresh = newHome(); putAside(fresh, "0.6.0", AT); assert.deepEqual(copies(fresh), []); putAside(fresh, "0.6.0", AT); assert.deepEqual(all(fresh), ["version"], "there is nothing yet");
});

test("what was half written when it went down is not in the copy, and half a copy is none", () => {
	const home = kept(), file = path.join(home, "oohki.sqlite"), db = new DatabaseSync(file); db.exec("PRAGMA cache_size = 1; BEGIN; INSERT INTO line WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 3000) SELECT 'half ' || i FROM n");
	// As it lies there when the process is killed now.
	const killed = kept(); for (const f of ["oohki.sqlite", "oohki.sqlite-journal"]) fs.copyFileSync(path.join(home, f), path.join(killed, f)); db.exec("ROLLBACK"); db.close(); put(killed, { "copies/.part/settings.json": "old", "copies/.part/other": "old" });
	assert.ok(fs.statSync(path.join(killed, "oohki.sqlite")).size > 20_000, "some of it was written");
	putAside(killed, "0.6.0", AT); const copy = path.join(killed, "copies", copies(killed)[0]!); assert.deepEqual(copies(killed), ["2026-12-31-103000-earlier"]); assert.deepEqual(said(path.join(copy, "oohki.sqlite")), ["Hello."]); assert.equal(fs.existsSync(path.join(copy, "other")), false);
});

test("while Oohki runs nothing is copied; and where no copy can be made, the new version does not open the data", (t) => {
	const home = kept(), db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("PRAGMA locking_mode = EXCLUSIVE; BEGIN IMMEDIATE; INSERT INTO line VALUES ('More.'); COMMIT"); assert.throws(() => putAside(home, "0.6.0", AT), AlreadyRunningError); db.close(); assert.deepEqual([copies(home).filter((c) => c !== ".part"), fs.existsSync(path.join(home, "version"))], [[], false]);
	if (process.getuid?.() === 0) return t.skip("root may write everywhere");
	fs.rmSync(path.join(home, "copies"), { recursive: true, force: true }); fs.mkdirSync(path.join(home, "copies"), { mode: 0o500 }); assert.throws(() => putAside(home, "0.6.0", AT), (e: Error) => e instanceof NotCopiedError && /^This version of Oohki has not opened your data, for no copy of it could be put aside first\. /.test(e.message)); assert.equal(fs.existsSync(path.join(home, "version")), false, "it is tried again the next time"); fs.chmodSync(path.join(home, "copies"), 0o700);
});

test("one can go back to a copy, as the README says", async (t) => {
	const root = newHome(), keys = new KeysUntilExit(), s = await service(null, () => "Hello."), home = path.join(root, "oohki"); t.after(() => s.close());
	const opens = (minutes = 0): ReturnType<typeof app> => app({ home: root, keys, now: () => Date.now() + minutes * 60_000 }), a = await opens(), says = async (x: typeof a, text: string): Promise<void> => { x.oohki.bots.say("oohki", text); await x.oohki.bots.quiet(); }, heard = (x: typeof a): string[] => x.oohki.page("oohki", 1e6).turns.map((y) => y.said);
	await a.ask("connect", { source: "other", address: s.at, key: "", model: "small" }); await says(a, "One."); await a.close(); assert.equal(fs.readFileSync(path.join(home, "version"), "utf8"), pkg.version); fs.writeFileSync(path.join(home, "version"), "0.0.1");
	const b = await opens(1); await says(b, "Two."); assert.deepEqual(heard(b), ["One.", "Two."]); await b.close(); const [copy] = copies(home); assert.match(copy!, /-0\.0\.1$/);
	const [, command] = /```sh\n(cd ~\/\.oohki\/copies[^`]*)```/.exec(fs.readFileSync(new URL("../../README.md", import.meta.url), "utf8")) ?? []; execFileSync("/bin/sh", ["-ec", command!.replace("~/.oohki/copies/NAME", `"${home}/copies/${copy}"`)]);
	assert.equal(fs.readFileSync(path.join(home, "version"), "utf8"), "0.0.1"); const c = await opens(2); assert.deepEqual(heard(c), ["One."]); await says(c, "Three."); assert.deepEqual(heard(c), ["One.", "Three."]); assert.equal(copies(home).length, 2); await c.close();
});
