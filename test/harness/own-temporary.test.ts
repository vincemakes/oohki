// Another program does not work in the temporary folder that everybody shares.
import test, { after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { app } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";
import { begin, stand, talker, todo, type By, type Call } from "./stand.ts";

/** Whoever runs it has work in the temporary folder of all, and so has the program in the one it was given: a link to it too. */
async function tried(calls: () => Call[], go: () => void, over: () => Promise<unknown>, shared: string): Promise<string> {
	const { env } = await until(() => calls().at(-1)), own = env["TMPDIR"]!, theirs = path.join(shared, "work.txt"); fs.writeFileSync(theirs, "x");
	try {
		assert.ok(path.relative(shared, own).startsWith(".."), own); assert.equal(env["CLAUDE_CODE_TMPDIR"], own); assert.equal(fs.statSync(own).mode & 0o777, 0o700);
		// With a long one Claude Code was seen to take the one that all its sessions share, without a word.
		assert.ok(own.length < 40, own);
		fs.mkdirSync(path.join(own, "s")); fs.writeFileSync(path.join(own, "s/a.txt"), "x"); fs.symlinkSync(shared, path.join(own, "link"));
	} finally { go(); await over(); }
	await until(() => !fs.existsSync(own)); assert.equal(fs.readFileSync(theirs, "utf8"), "x"); return own;
}

for (const by of ["claude", "codex"] as const) test(`${by}: each work has a temporary folder of its own, and it goes with it`, async () => {
	const shared = fs.realpathSync(newHome()), s = stand({ by, env: { TMPDIR: shared } }), had: string[] = [];
	for (const n of [1, 2]) { const w = begin(s, todo({ wait: s.at(`go-${n}`) }, { says: "ok" }), { ground: "own" }); await until(() => s.calls().length === n); had.push(await tried(s.calls, () => fs.writeFileSync(s.at(`go-${n}`), ""), () => w.end, shared)); assert.equal((await w.end).how, "done"); }
	assert.notEqual(had[0], had[1]);
});

test("a Bot that runs on Claude Code: the same for each line", async () => {
	const shared = fs.realpathSync(newHome()), was = process.env["TMPDIR"]; process.env["TMPDIR"] = shared; const b = brain(); if (was === undefined) delete process.env["TMPDIR"]; else process.env["TMPDIR"] = was;
	const had: string[] = []; for (const n of [1, 2]) { const line = b.say(`Please.\ndo: ${JSON.stringify([{ wait: b.stand.at(`go-${n}`) }, { says: "ok" }])}`); await until(() => b.stand.calls().length === n); had.push(await tried(b.stand.calls, () => fs.writeFileSync(b.stand.at(`go-${n}`), ""), () => line, shared)); assert.equal((await line).state, "done"); }
	assert.notEqual(had[0], had[1]); await b.close();
});

/** Ends Oohki while its Bot is at work. The folders that the program had then: one to work in, one with what it was told, and one with whom its
 *  commands trust. */
async function ends(root: string, on: By, by: NodeJS.Signals): Promise<string[]> {
	const child = spawn(process.execPath, [path.join(import.meta.dirname, "child-temporary.ts"), root, on], { stdio: ["ignore", "pipe", "inherit"] }), over = new Promise((r) => child.on("exit", r)); after(() => { child.kill("SIGKILL"); });
	await new Promise<void>((ready, failed) => { child.stdout.on("data", () => ready()); child.on("exit", () => failed(new Error("ended by itself"))); });
	const notes = path.join(root, "temporary"), own = talker(path.join(root, on), on).calls()[0]!.env["TMPDIR"]!, all = fs.readdirSync(notes).map((n) => fs.readFileSync(path.join(notes, n), "utf8")); assert.equal(all.length, 3); assert.ok(all.includes(own));
	for (let i = 0; i < 300; i++) fs.writeFileSync(path.join(own, `${i}`), "x");
	assert.deepEqual(all.map((f) => fs.existsSync(f)), [true, true, true]); child.kill(by); await over; return all;
}
const there = (folders: readonly string[]): string[] => folders.filter((f) => fs.existsSync(f));

for (const by of ["claude", "codex"] as const) test(`Oohki ends while a Bot is at work on ${by}: its temporary folders go before it does`, async () => {
	const root = newHome(); assert.deepEqual(there(await ends(root, by, "SIGTERM")), []); assert.deepEqual(fs.readdirSync(path.join(root, "temporary")), []);
});

test("what a crash leaves goes at the next start, and nothing that only looks like it", async () => {
	const home = path.join(newHome(), "oohki"), notes = path.join(home, "temporary"), root = newHome(), other = newHome(), left = [...await ends(root, "claude", "SIGKILL"), ...await ends(other, "codex", "SIGKILL")], theirs = ["oohki.try", "oohki-abc123", "oohki-abc124"].map((n) => path.join(root, n)); assert.deepEqual(there(left), left);
	for (const f of theirs) { fs.mkdirSync(f); fs.writeFileSync(path.join(f, "work.txt"), "x"); }
	fs.renameSync(path.join(root, "temporary"), (fs.mkdirSync(home), notes)); for (const n of fs.readdirSync(path.join(other, "temporary"))) fs.copyFileSync(path.join(other, "temporary", n), path.join(notes, n)); const link = path.join(root, "oohki-abc125"); fs.symlinkSync(theirs[1]!, link);
	// Notes that are not as Oohki writes them: of a name it does not give, of another folder than they say, and of a link.
	for (const [name, folder] of [["oohki.try", theirs[0]!], ["oohki-abc126", theirs[2]!], ["oohki-abc125", link]] as const) fs.writeFileSync(path.join(notes, name), folder);
	const a = await app({ home: path.dirname(home) }); await until(() => !there(left).length && !fs.readdirSync(notes).length, 12_000); assert.deepEqual(there([...theirs, link]), [...theirs, link]); assert.ok(theirs.every((f) => fs.existsSync(path.join(f, "work.txt")))); await a.close();
});
