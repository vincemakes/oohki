// A Bot that runs on Claude Code: how it is started, its steps in the Bot's log, and where it may go.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { brain, line, short } from "./brain.ts";
import { until } from "../bot/scripted.ts";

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

test("of a long result the log has both ends: what went wrong is said last", async () => {
	const b = brain(), log = path.join(b.bots.filesOf("nest"), "log.txt"); fs.mkdirSync(path.dirname(log), { recursive: true }); fs.writeFileSync(log, `${"It begins. ".repeat(400)}FAILED at the end.`);
	const { result } = (await b.say(line({ read: log }, { says: "Done." }))).steps[0]!; assert.match(result!, /^It begins\. [^]*\[2418 characters are left out here\][^]*FAILED at the end\.$/); await b.close();
});

test("a command that stays in the sandbox is no card, also when the program cannot read it and asks: a yes would open nothing", async () => {
	const b = brain({ yes: (s) => s.tool !== "reach" }), t = await b.say(line({ run: "X=1; echo $X $?", odd: true }, { helper: [{ run: "Y=1; ls $Y", odd: true }] }, { run: "curl $Z", odd: true, net: "bad.example" }, { run: "W=1; rm $W", odd: true }, { run: "echo", ruled: true }, { says: "Done." })); assert.equal(t.reply, "Done.");
	assert.deepEqual(b.asked.map((s) => [s.tool, s.input["host"] ?? s.input["command"]]), [["reach", "bad.example"], ["run", "echo"]], "the internet, and what a rule of their house wants asked"); assert.equal(b.stand.all("ran").length, 5); await b.close();
});

test("two of them work on one goal: both write in its folder, from the yes on, and in nothing else of each other's", async () => {
	const b = brain({ yes: () => true, team: { chief: "nest", does: () => "builds" } }), goal = path.join(b.home, "goals/g1"), task = line({ says: "The page is there." });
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
