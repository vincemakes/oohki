// Handing work over: where it may be done, how it goes on and is stopped, and what is stored of it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { gate, until } from "../bot/scripted.ts";
import { desk, ended, give, running } from "./desk.ts";
import { git, repository } from "./stand.ts";

test("in a folder of theirs without git every change is asked for; what changed is told; a repository is not entered by a side door", async () => {
	const d = desk({ yes: true }), notes = path.join(d.person, "notes"); fs.mkdirSync(notes); fs.writeFileSync(path.join(notes, "old.txt"), "old"); fs.utimesSync(path.join(notes, "old.txt"), 1, 1); d.open(notes); await d.say(give({ folder: notes }, { write: "new.txt" }));
	const ask = await until(() => d.works.of("nest")[0]?.asks[0]); assert.ok(!fs.existsSync(path.join(notes, "new.txt")), "written without a yes"); d.works.answer("nest", 1, ask.id, true); assert.deepEqual((await ended(d)).changed, { files: ["new.txt"], more: 0, commits: 0, loose: 0 }); assert.deepEqual(fs.readdirSync(notes).sort(), ["new.txt", "old.txt"]);
	const repo = repository(path.join(d.person, "shop"), { "docs/a.txt": "a" }); d.open(path.join(repo, "docs")); const part = await d.say(give({ folder: path.join(repo, "docs") }, { write: "x" })); assert.match(part.steps[0]!.result!, /part of the repository .*shop/);
	const fresh = path.join(d.person, "fresh"); fs.mkdirSync(fresh); git(fresh, "init", "-q"); d.open(fresh); assert.match((await d.say(give({ folder: fresh }, { write: "x" }))).steps[0]!.result!, /no commit yet/); await d.close();
});

test("only where the Bot may look, and what cannot be is not put to the person", async () => {
	const d = desk({ yes: false }), repo = repository(path.join(d.person, "shop")), out = async (more: object) => { const t = await d.say(give(more, { write: "x" })); assert.equal(t.steps[0]!.state, "failed"); return t.steps[0]!.result!; };
	assert.match(await out({ folder: repo }), /is shut to you/); assert.match(await out({ folder: "~/nowhere" }), /is shut to you/); assert.match(await out({ to: "nobody" }), /\/to must be equal to one of the allowed values/); assert.match(await out({ continues: 7 }), /There is no work 7/); fs.writeFileSync(d.stand.at("signed-out"), ""); assert.match(await out({}), /not signed in/); assert.equal(d.stand.calls().length, 0); await d.close();
});

test("what could not be put to them is not begun either, when it could be a moment later", async () => {
	let looked = 0; const d = desk({ harness: (h) => ({ ...h, trouble: async () => looked++ ? undefined : { code: "missing", message: "Not there." } }) }), t = await d.say(give({}, { write: "x" })); assert.match(t.steps[0]!.result!, /was not asked/); assert.equal(d.stand.calls().length, 0, "begun without a yes"); assert.deepEqual(d.works.all("nest"), []); await d.close();
});

test("in the Bot's own folder, but not where it could have laid something that runs", async () => {
	const d = desk({ yes: true }), own = d.bots.filesOf("nest"); await d.say(give({ folder: "site" }, { write: "index.html" })); const w = await ended(d); assert.equal(w.ground, "own"); assert.equal(fs.readFileSync(path.join(own, "site/index.html"), "utf8"), "x"); assert.deepEqual(w.changed!.files, ["index.html"]);
	const { env } = d.stand.calls()[0]!, told = (key: string) => execFileSync("git", ["config", "--get", key], { cwd: d.person, env, encoding: "utf8" }).trim(); assert.deepEqual([told("core.hooksPath"), told("core.fsmonitor"), env["GIT_CEILING_DIRECTORIES"]], ["/dev/null", "false", own], "what the Bot lays there later does not run either");
	const deny = JSON.stringify(d.stand.calls()[0]!.args); assert.ok(deny.includes(`${path.join(d.home, "bots/nest/bot.json")}`)); assert.ok(!deny.includes(`(/${own})`), "its own place is not shut");
	await d.say(give({ folder: "site" }, { write: "more.html" })); assert.equal((await ended(d, 2)).state, "done", "what the program left behind does not shut the folder"); assert.deepEqual(fs.readdirSync(path.join(own, "site")).sort(), ["index.html", "more.html"]);
	for (const trap of [".claude", ".mcp.json", ".git"]) { fs.mkdirSync(path.join(own, trap)); assert.match((await d.say(give({ folder: "site" }, { write: "x" }))).steps[0]!.result!, /could make it run/, trap); fs.rmdirSync(path.join(own, trap)); } fs.symlinkSync("/etc", path.join(own, "way")); assert.match((await d.say(give({ folder: "way" }, { write: "x" }))).steps[0]!.result!, /is shut to you/); await d.close();
});

test("it is gone on with in the same session and the same copy, with a yes of its own", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo, title: "one" }, { write: "f1" })); const one = await ended(d); await d.say(give({ continues: 1, title: "two" }, { write: "f2" })); const two = await ended(d, 2);
	assert.deepEqual([two.place, two.copy, two.session, two.continues], [one.place, one.copy, one.session, 1]); assert.deepEqual(two.changed!.files, ["f1", "f2"]); assert.ok(d.stand.calls()[1]!.args.includes("--resume")); assert.equal(d.cards(), 2); await d.close();
});

test("stop: it ends, says so, and what it had done is still there", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { write: "f1" }, { wait: "/never" })); const w = await running(d); await until(() => fs.existsSync(path.join(w.place, "f1"))); assert.equal(d.works.stop("other", 1), false); assert.equal(d.works.stop("nest", 1), true);
	const end = await ended(d); assert.equal(end.state, "stopped"); assert.deepEqual(end.changed!.files, ["f1"]); assert.equal(d.works.stop("nest", 1), false); await d.close();
});

test("stopped while it is still looked at whether it can be begun, it is not begun; what the next line hands over is", async () => {
	const looked = gate(); let looks = 0; const d = desk({ yes: true, harness: (h) => ({ ...h, trouble: async () => { if (++looks === 2) await looked.shut; return h.trouble(); } }) }), id = d.bots.say("nest", give({}, { says: "One." })); await until(() => looks === 2);
	assert.equal(await d.bots.stop("nest", id), true); const next = d.bots.say("nest", give({}, { says: "Two." })); looked.open(); assert.equal((await ended(d)).says, "Two."); assert.equal(d.bots.turn(id)!.state, "stopped"); assert.deepEqual(d.works.all("nest").map((w) => w.line), [next]); assert.equal(d.stand.calls().length, 1); await d.close();
});

test("no key of Oohki's and no sign-in is in anything that is stored", async () => {
	const d = desk({ yes: true, env: { ANTHROPIC_API_KEY: "sk-ant-secret-0001", CLAUDE_CODE_OAUTH_TOKEN: "secret-0003" } }); await d.say(give({}, { ends: 3 })); const w = await ended(d); assert.equal(w.state, "failed"); assert.match(w.problem!.message, /ended before it was done/); await d.close();
	const all = fs.readdirSync(d.root, { recursive: true, encoding: "utf8" }).map((f) => path.join(d.root, f)).filter((f) => fs.statSync(f).isFile() && !f.endsWith(".ts")).map((f) => fs.readFileSync(f, "latin1")).join("\n"); assert.ok(!all.includes("secret-0")); assert.ok(!all.includes("person@example.com"), "nor who is signed in"); assert.doesNotMatch(all, /cli\.js:1:1/);
});
