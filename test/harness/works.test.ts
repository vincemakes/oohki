// Handing work over: the card, the copy, and what is asked.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cardOf, until } from "../bot/scripted.ts";
import { desk, ended, give } from "./desk.ts";
import { git, repository } from "./stand.ts";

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
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { net: "registry.npmjs.org" }, { run: "docker ps", ruled: true }));
	const first = await until(() => d.works.of("nest")[0]?.asks[0]); assert.deepEqual([first.kind, first.what], ["reach", "registry.npmjs.org"]); const line = d.works.get(1)!.line!; assert.deepEqual([d.works.awaits(line), d.works.asks(line)], [true, true]); assert.equal(d.works.answer("other", 1, first.id, true), false, "another Bot's"); assert.equal(d.works.answer("nest", 1, first.id, true), true); assert.equal(d.works.answer("nest", 1, first.id, false), false, "a yes counts once");
	const second = await until(() => d.works.of("nest")[0]?.asks.find((a) => a.kind === "run")); d.works.answer("nest", 1, second.id, false); assert.equal(d.works.asks(line), false, "it goes on"); await ended(d); assert.equal(d.stand.text("net"), "true\n"); assert.equal(d.stand.text("ran"), ""); await d.close();
});

test("no command of a program leaves its sandbox: it runs inside, and nobody is asked", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { run: "one", loose: true }, { run: "two", ruled: true }, { run: "three", loose: true })); const ask = await until(() => d.works.of("nest")[0]?.asks[0]);
	assert.equal(ask.what, "two"); d.works.answer("nest", 1, ask.id, true); await ended(d); assert.equal(d.stand.text("outside"), ""); assert.equal(d.stand.text("ran").trim().split("\n").map((x) => x.replaceAll('"', "")).join(), "one,two,three"); await d.close();
});

test("the whole web opened by the person: a program does not ask for a site either, only for the rest; and what waits for one goes on", async () => {
	let open = false; const d = desk({ yes: true, web: () => open }), repo = repository(path.join(d.person, "shop")); d.open(repo); await d.say(give({ folder: repo }, { net: "one.example" }, { net: "two.example" }, { run: "docker ps", ruled: true }));
	await until(() => d.works.of("nest")[0]?.asks[0]?.kind === "reach"); open = true; d.works.webOpened(); const next = await until(() => d.works.of("nest")[0]?.asks[0]); assert.equal(next.kind, "run"); assert.equal(d.stand.text("net"), "true\ntrue\n"); d.works.answer("nest", 1, next.id, false); await ended(d); await d.close();
});
