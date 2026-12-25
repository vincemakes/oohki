// Another program does not work in the temporary folder that everybody shares.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";
import { begin, stand, todo, type Call } from "./stand.ts";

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
