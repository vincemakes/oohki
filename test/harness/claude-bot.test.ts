// A Bot that runs on Claude Code: how it is started, its steps in the Bot's log, and what it asks for.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Step } from "../../src/bot/index.ts";
import { isThere } from "../../src/harness/process.ts";
import { brain } from "./brain.ts";
import { until } from "../bot/scripted.ts";
import { talker } from "./stand.ts";

const line = (...steps: object[]): string => `Please.\ndo: ${JSON.stringify(steps)}`;
const short = (steps: readonly Step[]): string[] => steps.map((s) => `${s.tool} ${s.state}`);

test("it runs as it is: its own tools and sign-in, the role in a file, none of the person's settings; one session for a stretch", async () => {
	const b = brain(), one = await b.say("Good morning"), two = await b.say("And again"); assert.equal(one.state, "done"); assert.equal(one.reply, "I heard: Good morning"); assert.equal(two.reply, "I heard: And again");
	const [first, second] = b.stand.calls(), args = first!.args, after = (flag: string): string => args[args.indexOf(flag) + 1]!; assert.equal(b.stand.calls().length, 2); assert.equal(first!.cwd, b.bots.filesOf("nest"));
	assert.match(first!.role!, /You are Nest\. You plan trips\./); assert.ok(!args.join(" ").includes("plan trips"), "seen by everybody on this computer"); assert.ok(!fs.existsSync(after("--append-system-prompt-file")));
	assert.equal(after("--setting-sources"), ""); assert.equal(after("--allowedTools"), "mcp__oohki,Skill"); assert.ok(!args.includes("--plugin-dir"), "there are no skills"); assert.ok(!args.includes("--model")); assert.ok(!args.some((a) => /skip-permissions|bypass/.test(a))); assert.equal(second!.args[second!.args.indexOf("--resume") + 1], after("--session-id"));
	const s = JSON.parse(after("--settings")); assert.equal(s.sandbox.enabled, true); assert.equal(s.sandbox.failIfUnavailable, true); assert.equal(s.sandbox.allowUnsandboxedCommands, false); for (const p of [b.person, b.home]) assert.ok(s.sandbox.filesystem.denyRead.includes(p)); assert.ok(s.sandbox.filesystem.allowRead.includes(b.bots.filesOf("nest")));
	const offered = b.stand.all("offered")[0].map((t: { name: string }) => t.name); assert.deepEqual(offered.sort(), ["forget", "open_folder", "recall", "remember", "schedule"]); assert.equal(s.disableBundledSkills, true);
	// All else that it has is there twice, needs a terminal, or outlasts the answer. What is there from the start is paid for with every request.
	assert.equal(after("--tools"), "Agent,Bash,Edit,NotebookEdit,Read,Skill,ToolSearch,WebFetch,WebSearch,Write"); assert.deepEqual(b.stand.all("offered")[0].filter((t: { _meta?: object }) => t._meta).map((t: { name: string }) => t.name).sort(), ["recall", "remember"]); await b.close();
});

test("its commands have the person's node and npm, wherever those are, and not the one that Oohki itself runs on; what npm fetches goes with the run", async () => {
	const b = brain(), own = path.join(b.stand.home, ".node/bin"); fs.mkdirSync(own, { recursive: true }); fs.writeFileSync(path.join(own, "node"), "", { mode: 0o755 }); fs.symlinkSync(path.join(own, "node"), path.join(b.stand.home, "bin/node")); await b.say("hi");
	const { args, env } = b.stand.calls()[0]!, may = JSON.parse(args[args.indexOf("--settings") + 1]!).sandbox.filesystem.allowRead as string[]; assert.deepEqual(may.filter((p) => /node/.test(p)), [own, path.join(b.stand.home, ".node/lib")]); assert.ok(!may.some((p) => process.execPath.startsWith(p)));
	assert.equal(env["NPM_CONFIG_CACHE"], path.join(env["TMPDIR"]!, `claude-${process.getuid!()}`, "npm")); await b.close();
});

test("no key of Oohki's environment goes along", async () => {
	process.env["ANTHROPIC_API_KEY"] = "sk-ant-not-to-be-passed"; try { const b = brain(); await b.say("hi"); assert.equal(b.stand.calls()[0]!.env["ANTHROPIC_API_KEY"], undefined); await b.close(); } finally { delete process.env["ANTHROPIC_API_KEY"]; }
});

test("its steps are the ones the page knows; only what it may not do by itself is a card; a shut folder stays shut until it is opened", async () => {
	const b = brain({ yes: () => true }), docs = path.join(b.person, "Docs"), x = path.join(docs, "x.txt"); fs.mkdirSync(docs); fs.writeFileSync(x, "theirs");
	const t = await b.say(line({ text: "I look." }, { read: x }, { ours: "open_folder", input: { path: docs, why: "to look" } }, { read: x }, { write: "mine.txt", content: "m" }, { write: path.join(docs, "new.txt"), content: "n" }, { run: "ls" }, { run: "ls /", ruled: true }, { search: "trains" }, { says: "Done." }));
	assert.deepEqual(short(t.steps), ["read_file failed", "open_folder done", "read_file done", "write_file done", "write_file done", "run done", "run done", "search_web done"]); assert.equal(t.steps[0]!.before, "I look."); assert.equal(t.reply, "Done."); assert.match(t.steps[0]!.result!, /open_folder/); assert.equal(t.steps[2]!.result, "theirs");
	assert.deepEqual(b.asked.map((s) => [s.tool, s.input["path"] ?? s.input["command"]]), [["open_folder", docs], ["write_file", path.join(docs, "new.txt")], ["run", "ls /"]]);
	const all = b.stand.all("settings.jsonl"); assert.equal(all.length, 2, "told once that something is open"); assert.ok(!all[0].sandbox.filesystem.allowRead.includes(docs)); assert.ok(all[1].sandbox.filesystem.allowRead.includes(docs)); await b.close();
});

test("a command that stays in the sandbox is no card, also when the program cannot read it and asks: a yes would open nothing", async () => {
	const b = brain({ yes: (s) => s.tool !== "reach" }), t = await b.say(line({ run: "X=1; echo $X $?", odd: true }, { helper: [{ run: "Y=1; ls $Y", odd: true }] }, { run: "curl $Z", odd: true, net: "bad.example" }, { run: "W=1; rm $W", odd: true }, { run: "echo", ruled: true }, { says: "Done." })); assert.equal(t.reply, "Done.");
	assert.deepEqual(b.asked.map((s) => [s.tool, s.input["host"] ?? s.input["command"]]), [["reach", "bad.example"], ["run", "echo"]], "the internet, and what a rule of their house wants asked"); assert.equal(b.stand.all("ran").length, 5); await b.close();
});

test("two of them work on one goal: both write in its folder, from the yes on, and in nothing else of each other's", async () => {
	const b = brain({ yes: () => true, team: { chief: "nest", does: () => "builds" } }), goal = path.join(b.home, "goals/1"), task = line({ says: "The page is there." });
	const t = await b.say(line({ ours: "begin_goal", input: { title: "Games", what: "A site.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }] } }, { ours: "give_task", input: { to: "Builder", title: "Page", task } }, { says: "Given." })); assert.deepEqual(short(t.steps), ["begin_goal done", "give_task done"]); assert.deepEqual(b.asked.map((s) => s.tool), ["begin_goal"]);
	const all = b.stand.all("settings.jsonl") as { permissions: { additionalDirectories: string[] }; sandbox: { filesystem: { allowRead: string[]; allowWrite: string[] } } }[], can = all.map((s) => [s.permissions.additionalDirectories, s.sandbox.filesystem.allowWrite, s.sandbox.filesystem.allowRead.includes(goal)]);
	assert.deepEqual(can, [[[], [], false], [[goal], [goal], true], [[goal], [goal], true], [[goal], [goal], true]], "the chief's before and after the yes, the Builder's, the chief's again"); assert.ok(!all[2]!.sandbox.filesystem.allowRead.includes(b.bots.filesOf("nest")));
	assert.deepEqual(b.bots.turns("builder").map((x) => x.reply), ["The page is there."]); assert.match(b.bots.turns("nest")[1]!.reply, /I heard: \(From Oohki, not from the person\.\) What the others say below/); assert.deepEqual(b.stand.all("offered").map((o: { name: string }[]) => o.filter((x) => /goal|give|hire/.test(x.name)).length), [4, 1, 4]); await b.close();
});

test("the folders on the goal's card are open to its own tools and commands with the one yes, for the chief at once and for who gets a task, and to nobody's writing", async () => {
	const b = brain({ yes: (s) => s.tool === "begin_goal", team: { chief: "nest", does: () => "builds" } }), docs = path.join(b.person, "Docs"), page = path.join(docs, "a.txt"); fs.mkdirSync(docs); fs.writeFileSync(page, "a plan");
	const t = await b.say(line({ ours: "begin_goal", input: { title: "Games", what: "A site.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }], folders: ["~/Docs"] } }, { read: page }, { ours: "give_task", input: { to: "Builder", title: "Page", task: line({ read: page }, { says: "Read." }) } }, { says: "Given." }));
	assert.deepEqual(short(t.steps), ["begin_goal done", "read_file done", "give_task done"]); assert.deepEqual(short(b.bots.turns("builder")[0]!.steps), ["read_file done"]); assert.deepEqual(b.asked.map((s) => s.tool), ["begin_goal"]);
	const files = (b.stand.all("settings.jsonl") as { sandbox: { filesystem: { allowRead: string[]; allowWrite: string[] } } }[]).map((s) => s.sandbox.filesystem); assert.deepEqual(files.map((f) => f.allowRead.includes(docs)), [false, true, true, true]); assert.ok(files.every((f) => !f.allowWrite.includes(docs))); await b.close();
});

test("it reads pages with its own tool; which of them are asked for is as with every Bot, and what is in the person's network is not read", async () => {
	const b = brain({ yes: (s) => s.input["url"] !== "https://bad.example/x" }), t = await b.say(`Look at https://theirs.example/a.\n${line({ fetch: "https://theirs.example/a" }, { site: "made.example", at: "/up" }, { site: "made.example", at: "/again" }, { site: "bad.example", at: "/x" }, { fetch: "http://192.168.1.1/" }, { fetch: "http://localhost:8080/" }, { fetch: "https://docs.python.org/3/" }, { helper: [{ site: "other.example", at: "/x" }] })}`);
	assert.deepEqual(short(t.steps), ["read_page done", "read_page done", "read_page done", "read_page refused", "read_page failed", "read_page failed", "read_page done", "helper done", "read_page done"]); assert.deepEqual(b.asked.map((s) => s.input["url"]), ["https://made.example/up", "https://bad.example/x", "https://other.example/x"]); assert.deepEqual(b.bots.sites("nest").sort(), ["made.example", "other.example"]);
	assert.deepEqual(b.stand.all("fetched"), ["https://theirs.example/a", "https://made.example/up", "https://made.example/again", "https://docs.python.org/3/", "https://other.example/x"]); assert.match(t.steps[4]!.result!, /only the web is read/); assert.doesNotMatch(t.steps[4]!.result!, /side effects/); await b.close();
});

test("the whole web opened by the person: neither a page nor what a command wants to reach is asked for; what a rule wants asked, their folders and their network still are, or are shut", async () => {
	const b = brain({ web: () => true, yes: () => false }), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs);
	const t = await b.say(line({ site: "made.example", at: "/up" }, { helper: [{ site: "other.example", at: "/x" }] }, { run: "get", net: "files.example" }, { fetch: "http://192.168.1.1/" }, { run: "look", net: "192.168.1.1" }, { run: "rm", ruled: true }, { ours: "open_folder", input: { path: docs, why: "x" } }));
	assert.deepEqual(short(t.steps), ["read_page done", "helper done", "read_page done", "run done", "read_page failed", "run done", "reach refused", "run refused", "open_folder refused"]); assert.deepEqual(b.asked.map((s) => s.tool), ["reach", "run", "open_folder"]); assert.deepEqual(b.stand.all("fetched"), ["https://made.example/up", "https://other.example/x"]); await b.close();
});

test("when they open the whole web, what waits for a site goes on, and a command that a rule wants asked waits still", async () => {
	for (const [step, tool, goes] of [[{ site: "made.example", at: "/up" }, "read_page", true], [{ run: "get", net: "files.example" }, "reach", true], [{ run: "look", net: "192.168.1.1" }, "reach", false], [{ run: "rm", ruled: true }, "run", false]] as const) {
		let open = false; const b = brain({ web: () => open }), id = b.bots.say("nest", line(step)), waits = () => b.bots.turn(id)!.steps.find((s) => s.card); assert.equal((await until(waits)).tool, tool);
		open = true; await b.bots.webOpened(); if (goes) { await until(() => b.bots.turn(id)!.state === "done"); assert.ok(b.bots.turn(id)!.steps.every((s) => s.state === "done")); } else assert.equal(waits()?.tool, tool); await b.close();
	}
});

test("a no is a no: nothing is done, it is told, and it goes on", async () => {
	const b = brain({ yes: () => false }), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs);
	const t = await b.say(line({ run: "rm -r /", ruled: true }, { ours: "open_folder", input: { path: docs, why: "x" } }, { ours: "schedule", input: { title: "Look", task: "Look.", time: "09:00" } }, { says: "Then not." })); assert.deepEqual(short(t.steps), ["run refused", "open_folder refused", "schedule refused"]); assert.equal(t.reply, "Then not.");
	assert.equal(b.stand.text("ran"), ""); assert.deepEqual(b.bots.opened("nest"), []); assert.deepEqual(b.bots.times.of("nest"), []); assert.deepEqual(b.stand.all("said")[0].map((s: { text: string; failed: boolean }) => [/said no/.test(s.text), s.failed]), [[true, true], [true, true], [true, true]]); await b.close();
});

test("Oohki's memory is its memory", async () => {
	const b = brain(), t = await b.say(`I like tea.\n${line({ ours: "remember", input: { quote: "I like tea." } }, { ours: "remember", input: { quote: "They \"like\" coffee." } }, { ours: "recall", input: { query: "tea" } })}`); assert.deepEqual(short(t.steps), ["remember done", "remember failed", "recall done"]); assert.deepEqual(b.bots.facts("nest").map((f) => f.quote), ["I like tea."]);
	assert.deepEqual(b.stand.all("said")[0].map((s: { failed: boolean }) => s.failed), [false, true, false]); await b.close();
});

test("several steps at once, a helper of its own and a command that wants the internet: every question is asked, one after another", async () => {
	const b = brain({ yes: (s) => s.input["host"] !== "bad.example" }), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs);
	const t = await b.say(line({ atOnce: [{ run: "one" }, { ours: "recall", input: { query: "x" } }, { run: "two", ruled: true }] }, { helper: [{ ours: "open_folder", input: { path: docs, why: "for it" } }, { write: path.join(docs, "h.txt"), content: "h" }, { run: "three" }] }, { run: "get", net: "good.example" }, { run: "again", net: "good.example" }, { run: "bad", net: "bad.example" }, { says: "All." }));
	assert.deepEqual(short(t.steps), ["run done", "recall done", "run done", "helper done", "open_folder done", "write_file done", "run done", "reach done", "run done", "run done", "reach refused"]); assert.equal(t.reply, "All."); assert.equal(fs.readFileSync(path.join(docs, "h.txt"), "utf8"), "h");
	assert.equal(t.steps[7]!.result, "reached", "what came of the command"); assert.equal(t.steps[8]!.result, "reached", "asked once in a line"); assert.equal(b.asked.length, 5); await b.close();
});

test("no command leaves the sandbox: what asks to is held like the rest, by itself, among others and in a helper, and nobody is asked", async () => {
	const loose = (run: string) => ({ run, loose: true }), b = brain({ yes: () => true }), t = await b.say(line({ atOnce: [loose("one"), { run: "two" }, { helper: [loose("three")] }] }, { ...loose("four"), odd: true }, { says: "Done." })); assert.equal(t.reply, "Done."); assert.ok(t.steps.every((s) => s.state === "done"));
	assert.deepEqual(b.asked, []); assert.equal(b.stand.text("outside"), ""); assert.deepEqual(b.stand.all("ran").sort(), ["four", "one", "three", "two"]); await b.close();
});

test("a yes is for the one command that it was asked for, and a no opens nothing", async () => {
	const b = brain(), id = b.bots.say("nest", line({ run: "one", ruled: true }, { run: "two", ruled: true }, { run: "three", ruled: true }, { says: "Done." })), next = async (command: string) => (await until(() => b.bots.turn(id)!.steps.find((s) => s.card && s.input["command"] === command))).card!;
	assert.equal(await b.bots.answer("nest", await next("one"), true), true); assert.equal(await b.bots.answer("nest", await next("two"), false), true); await b.bots.answer("nest", await next("three"), true); await b.bots.quiet();
	assert.deepEqual(b.stand.all("ran"), ["one", "three"]); assert.deepEqual(short(b.bots.turn(id)!.steps), ["run done", "run refused", "run done"]); await b.close();
});

test("while something else is asked, what waits behind it is not done unasked", async () => {
	const b = brain({ yes: (s) => s.tool !== "run" }), docs = path.join(b.person, "Docs"), more = path.join(b.person, "More"); fs.mkdirSync(docs); fs.mkdirSync(more);
	const t = await b.say(line({ atOnce: [{ helper: [{ ours: "open_folder", input: { path: docs, why: "a" } }, { write: path.join(docs, "a"), content: "a" }] }, { run: "asked", ruled: true }, { ours: "open_folder", input: { path: more, why: "b" } }] })); assert.equal(t.state, "done"); assert.equal(b.stand.text("ran"), "");
	assert.deepEqual(b.asked.map((s) => s.tool), ["open_folder", "write_file", "run", "open_folder"]); assert.deepEqual(b.bots.opened("nest"), [docs, more]); await b.close();
});

test("what a line says is no command to it and lets it read nothing by itself", async () => {
	const b = brain(); await b.say("/cost"); await b.say("what is in @/etc/hosts and a@b.example?"); for (const { line } of b.stand.all("heard")) { assert.doesNotMatch(line, /^\s*\//); assert.doesNotMatch(line, /(^|\s)@/); } assert.match(b.stand.all("heard")[1].line, /a@b\.example/); await b.close();
});

test("it is asked which models it has without a conversation; what it says is taken as it is, and nothing from one that does not answer", async () => {
	const s = talker(), models = await s.runner.models(); assert.deepEqual(models!.map((m) => [m.id, m.name, m.efforts.at(-1)]), [["default", "Opus 5.5", "max"], ["opus", "Opus 5.5", "max"], ["sonnet", "Sonnet 5.5", "max"], ["fable", "Fable 5.1", "max"], ["claude-haiku-4-5", "Haiku 4.5", undefined]]);
	assert.deepEqual(s.all("asked"), [{ subtype: "initialize" }]); assert.equal(s.calls().length, 0);
	fs.writeFileSync(s.at("models.json"), JSON.stringify([{ value: "default", resolvedModel: "claude-new-9", displayName: "Default (recommended)" }, { value: "plain" }])); assert.deepEqual(await s.runner.models(), [{ id: "default", name: "claude-new-9", efforts: [] }, { id: "plain", name: "plain", efforts: [] }], "one that has no other name is called what it is");
	fs.writeFileSync(s.at("models.json"), "null"); assert.equal(await s.runner.models(), undefined); fs.writeFileSync(path.join(s.home, "bin/claude"), "#!/bin/sh\nexit 1\n"); assert.equal(await s.runner.models(), undefined);
});

test("stopped while the program of the line before has not gone yet: that ends at once too, and there are never two", async () => {
	const b = brain(), id = b.bots.say("nest", line({ run: "long", takes: "/never", stays: true })); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps.length); const pid = b.stand.calls()[0]!.pid; await b.bots.stop("nest", id); await b.bots.quiet();
	const next = b.bots.say("nest", "Go on."); await new Promise((r) => setTimeout(r, 200)); const from = Date.now(); assert.equal(await b.bots.stop("nest", next), true); await b.bots.quiet(); assert.ok(Date.now() - from < 1_000, `${Date.now() - from} ms`); assert.equal(b.bots.turn(next)!.state, "stopped"); assert.ok(isThere(pid), "it is still there");
	assert.equal((await b.say("And now?")).state, "done"); assert.ok(!isThere(pid)); assert.equal(b.stand.calls().length, 2); await b.close();
});

test("it may read what the program itself has put aside for it: a result that was too long, and this line's temporary files; not those of another Bot", async () => {
	const b = brain(), projects = path.join(b.stand.home, ".claude/projects"), kept = path.join(projects, b.bots.filesOf("nest").replace(/[^a-zA-Z0-9]/g, "-"), "s/tool-results/1.txt"), other = path.join(projects, "-other/1.txt"); for (const f of [kept, other]) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, "all of it"); }
	const go = b.stand.at("go"), line_ = b.say(line({ read: kept }, { read: other }, { write: path.join(path.dirname(kept), "2.txt"), content: "x" }, { wait: go }, { says: "ok" })); await until(() => b.stand.calls().length && b.stand.all("answers").length === 3); fs.writeFileSync(go, ""); const t = await line_;
	assert.deepEqual(short(t.steps), ["read_file done", "read_file failed", "write_file failed"]); assert.ok(b.stand.all("settings.jsonl")[0].sandbox.filesystem.allowRead.includes(path.dirname(path.dirname(path.dirname(kept))))); await b.close();
});

test("a command that Oohki ended for all that runs says so, in its result and to the program", async () => {
	const b = brain(), go = b.stand.at("go"), said = b.say(line({ run: "big", takes: go }, { tool: "ToolSearch", input: { query: "select:mcp__oohki__schedule" } }, { run: "small" }, { says: "ok" })); const { pid } = await until(() => b.stand.calls()[0]); await until(() => b.stand.text("ran")); const why = "Oohki ended this command: too much.";
	const { programs } = await import("../../src/harness/process.ts"); assert.ok(programs.get(pid)); programs.get(pid)!.lost(why); fs.writeFileSync(go, ""); const t = await said;
	assert.match(t.steps[0]!.result!, /ok\nOohki ended this command: too much\.$/); assert.equal(t.steps[1]!.result, "ok", "it is said once"); assert.equal(t.steps.length, 2, "what it fetches of a tool is no step"); assert.ok(b.stand.all("came").some((x) => x === `(From Oohki, not from the person.) ${why}`)); await b.close();
});
