// Handing work over: the card, the copy, what is asked, and what comes back.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cardOf, gate, until } from "../bot/scripted.ts";
import { desk, ended, give, type Desk } from "./desk.ts";
import { git, repository } from "./stand.ts";

const running = (d: Desk) => until(() => d.works.of("nest")[0]);

test("a yes first; then in a copy on its own branch, and the person's files, branch and unsaved changes stay as they are", async () => {
	const d = desk(), repo = repository(path.join(d.person, "code/shop"), { "a.txt": "one\n", ".claude/settings.json": "{}" }); fs.writeFileSync(path.join(repo, "a.txt"), "not saved\n"); d.open(repo);
	const line = d.bots.say("nest", give({ folder: "~/code/shop", title: "Fix the login" }, { write: "new.txt" }, { says: "Fixed it." })), card = await cardOf(d.bots);
	assert.deepEqual(await d.works.look("nest", d.bots.turn(line)!.steps[0]!.input), { by: "Claude Code", ground: "copy", place: repo, unsaved: 1, brings: true }); await new Promise((r) => setTimeout(r, 150)); assert.equal(d.stand.calls().length, 0, "begun without a yes"); assert.equal(git(repo, "branch", "--list", "oohki/*"), "");
	await d.bots.answer("nest", card, true); const w = await ended(d); assert.equal(w.state, "done"); assert.equal(w.copy!.branch, "oohki/1-fix-the-login"); assert.equal(w.says, "Fixed it."); assert.deepEqual(w.changed, { files: ["new.txt"], more: 0, commits: 0, loose: 1 });
	assert.equal(fs.readFileSync(path.join(w.place, "new.txt"), "utf8"), "x"); assert.equal(fs.readFileSync(path.join(w.place, "a.txt"), "utf8"), "one\n"); assert.deepEqual(fs.readdirSync(repo).sort(), [".claude", ".git", "a.txt"]); assert.equal(fs.readFileSync(path.join(repo, "a.txt"), "utf8"), "not saved\n"); assert.equal(git(repo, "branch", "--show-current"), "main");
	const [call] = d.stand.calls(); assert.equal(call!.cwd, w.place); const deny = JSON.parse(call!.args[call!.args.indexOf("--settings") + 1]!).permissions.deny as string[]; for (const p of ["oohki.sqlite", "bots", "sessions"]) assert.ok(deny.includes(`Read(/${path.join(d.home, p)}/**)`), p); assert.ok(deny.includes(`Edit(/${repo}/a.txt)`)); assert.ok(!deny.some((r) => r === `Edit(/${repo}/.git)`), "it has to be able to commit"); assert.ok(deny.includes(`Edit(/${repo}/.git/refs/heads/main)`)); await d.close();
});

test("Codex is told which part of the person's repository it needs, and what a repository brings for it does not run", async () => {
	const d = desk({ yes: true, by: "codex" }), repo = repository(path.join(d.person, "shop"), { "a.txt": "one\n", ".codex/config.toml": "", ".claude/settings.json": "{}" }); d.open(repo); const job = give({ to: "codex", folder: repo }, { write: "new.txt" }, { says: "Fixed it." });
	assert.equal((await d.works.look("nest", JSON.parse(job.slice(5))))!.brings, false); await d.say(job); const w = await ended(d); assert.deepEqual([w.state, w.says, w.by], ["done", "Fixed it.", "codex"]); assert.deepEqual(w.changed!.files, ["new.txt"]);
	const files = d.stand.calls().at(-1)!.args.find((x) => x.startsWith("permissions."))!, says = (p: string): string | undefined => files.split(`${JSON.stringify(p)}="`)[1]?.split('"')[0], git = path.join(repo, ".git");
	assert.deepEqual([git, path.join(git, "worktrees/shop"), path.join(git, "refs/heads/main"), path.join(git, "config"), path.join(repo, "a.txt"), w.place, path.join(w.place, ".git"), path.join(d.home, "bots"), path.join(d.home, "work/1/work.json")].map(says), ["write", "write", "read", "read", "read", "write", "read", "deny", "deny"]); await d.close();
});

test("whatever way to push the repository or the person's own git knows, it leads nowhere", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); fs.writeFileSync(d.stand.at(".gitconfig"), `[url "git@github.com:"]\n\tpushInsteadOf = https://github.com/\n`);
	for (const [k, v] of [["remote.origin.url", "https://github.com/me/shop.git"], ["remote.fork.url", "https://github.com/you/shop.git"], ["remote.fork.pushurl", "git@github.com:me/fork.git"], ["remote.other.url", "ssh://git@example.com/x.git"]] as const) git(repo, "config", k, v);
	await d.say(give({ folder: repo }, { write: "f1" })); const w = await ended(d), { env } = d.stand.calls()[0]!, ways = execFileSync("git", ["remote", "-v"], { cwd: w.place, env, encoding: "utf8" }).trim().split("\n"); assert.equal(ways.length, 6);
	for (const way of ways.filter((x) => x.endsWith("(push)"))) assert.match(way, /\toohki-does-not-push:/); for (const way of ways.filter((x) => x.endsWith("(fetch)"))) assert.doesNotMatch(way, /oohki/, "it may still look what is new"); await d.close();
});

test("a no: nothing is begun and nothing is left", async () => {
	const d = desk(), repo = repository(path.join(d.person, "shop")); d.open(repo); d.bots.say("nest", give({ folder: repo }, { write: "new.txt" })); await d.bots.answer("nest", await cardOf(d.bots), false); await d.bots.quiet();
	assert.deepEqual(d.works.of("nest"), []); assert.equal(d.stand.calls().length, 0); assert.equal(git(repo, "worktree", "list").split("\n").length, 1); await d.close();
});

test("the Bot can be spoken to meanwhile, more than one runs, not more than three; it is told of each end once", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")), go = path.join(d.home, "go"); d.open(repo);
	for (const n of [1, 2, 3]) { await d.say(give({ folder: repo, title: `job ${n}` }, { write: `f${n}` }, { wait: go }, { says: `end ${n}` })); } assert.equal(d.works.of("nest").length, 3);
	assert.equal((await d.say("How are you?")).reply, "I heard: How are you?"); const fourth = await d.say(give({ folder: repo }, { write: "f4" })); assert.equal(fourth.steps[0]!.state, "failed"); assert.match(fourth.steps[0]!.result!, /3 are at work already/);
	fs.writeFileSync(go, ""); for (const n of [1, 2, 3]) { const w = await ended(d, n); assert.deepEqual(w.changed!.files, [`f${n}`]); assert.equal(w.says, `end ${n}`); }
	const told = d.bots.turns("nest").filter((t) => t.news); assert.deepEqual(told.map((t) => t.news).sort(), ["work 1", "work 2", "work 3"]); assert.match(told[0]!.said, /not from the person/); assert.match(told[0]!.said, /It says: end \d/); assert.match(told[0]!.said, /Branch oohki\/\d-job-\d/); await d.close();
});

test("what the program asks waits for the person, who is told what; yes and no go back to it", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { net: "registry.npmjs.org" }, { run: "docker ps", loose: true }));
	const first = await until(() => d.works.of("nest")[0]?.asks[0]); assert.deepEqual([first.kind, first.what], ["reach", "registry.npmjs.org"]); const line = d.works.get(1)!.line!; assert.deepEqual([d.works.awaits(line), d.works.asks(line)], [true, true]); assert.equal(d.works.answer("other", 1, first.id, true), false, "another Bot's"); assert.equal(d.works.answer("nest", 1, first.id, true), true); assert.equal(d.works.answer("nest", 1, first.id, false), false, "a yes counts once");
	const second = await until(() => d.works.of("nest")[0]?.asks.find((a) => a.kind === "run")); d.works.answer("nest", 1, second.id, false); assert.equal(d.works.asks(line), false, "it goes on"); await ended(d); assert.equal(d.stand.text("net"), "true\n"); assert.equal(d.stand.text("ran"), ""); await d.close();
});

test("a yes to leave the sandbox holds until the work ends, for what waits already too; for this once it does not, and no site is opened by it", async () => {
	const loose = (run: string) => ({ run, loose: true }), d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, loose("one"), loose("two"), loose("three"), { net: "one.example" }, loose("four"))); const next = async (what: string) => (await until(() => d.works.of("nest")[0]?.asks.find((a) => a.what === what))).id;
	assert.equal(d.works.answer("nest", 1, await next("one"), true, true), true); assert.equal(d.works.answer("nest", 1, await next("two"), true), true); assert.equal(d.works.answer("nest", 1, await next("one.example"), true), true); await ended(d); assert.equal(d.stand.text("ran").trim().split("\n").map((x) => x.replaceAll('"', "")).join(), "one,two,three,four");
	await d.say(give({ folder: repo }, loose("five"))); d.works.answer("nest", 2, await until(() => d.works.of("nest")[0]?.asks[0]?.id), false); await ended(d, 2); assert.doesNotMatch(d.stand.text("ran"), /five/, "another work asks anew"); await d.close();
});

test("the whole web opened by the person: a program does not ask for a site either, only for the rest; and what waits for one goes on", async () => {
	let open = false; const d = desk({ yes: true, web: () => open }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { net: "one.example" }, { net: "two.example" }, { run: "docker ps", loose: true }));
	await until(() => d.works.of("nest")[0]?.asks[0]?.kind === "reach"); open = true; d.works.webOpened(); const next = await until(() => d.works.of("nest")[0]?.asks[0]); assert.equal(next.kind, "run"); assert.equal(d.stand.text("net"), "true\ntrue\n"); d.works.answer("nest", 1, next.id, false); await ended(d); await d.close();
});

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
