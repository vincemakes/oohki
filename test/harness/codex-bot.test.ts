// A Bot that runs on Codex: how it is started, its steps in the Bot's log, and what it asks for.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Step } from "../../src/bot/index.ts";
import { newHome, RED, until } from "../bot/scripted.ts";
import { bare } from "../../src/harness/codex.ts";
import { isThere } from "../../src/harness/process.ts";
import { brain, type Brain } from "./brain.ts";
import { talker, todo } from "./stand.ts";

const on = (more: Parameters<typeof brain>[0] = {}): Brain => brain({ by: "codex", ...more });
const short = (steps: readonly Step[]): string[] => steps.map((s) => `${s.tool} ${s.state}`);
const asked = (b: Brain): unknown[] => b.asked.map((s) => { const { why: _, ...input } = s.input; return [s.tool, input]; });
/** What it is started with: its settings for this run. */
const set = (b: Brain, name: string, call = 0): string | undefined => b.stand.calls()[call]!.args.find((a) => a.startsWith(`${name}=`))?.slice(name.length + 1);
const files = (b: Brain, call = 0): Map<string, string> => new Map([...set(b, "permissions.oohki", call)!.matchAll(/"([^"]+)"="(read|write|deny)"/g)].map((m) => [m[1]!, m[2]!]));
const seen = (b: Brain): string[][] => b.stand.all("turns").map((t) => t.environments[0].runtimeWorkspaceRoots.filter((p: string) => !p.includes("/pictures/")));

test("it runs as it is, with its own sign-in and without what is the person's own; one thread for a stretch", async () => {
	const b = on(), one = await b.say("Good morning"), two = await b.say("And again"), own = b.bots.filesOf("nest"); assert.deepEqual([one.state, one.reply, two.reply], ["done", "I heard: Good morning", "I heard: And again"]);
	const calls = b.stand.calls(), [first, second] = b.stand.all("threads"); assert.equal(calls.length, 2); assert.equal(calls[0]!.args[0], "app-server"); assert.equal(calls[0]!.cwd, own); assert.deepEqual([first.method, second.method], ["thread/start", "thread/resume"]); assert.equal(second.threadId, b.stand.all("heard")[0].id);
	assert.match(first.developerInstructions, /You are Nest\. You plan trips\.[^]+namespace oohki/); assert.ok(!calls[0]!.args.join(" ").includes("plan trips"), "seen by everybody on this computer");
	for (const t of [first, second]) assert.deepEqual([t.config.mcp_servers, t.config.skills.bundled], [{ mail: { enabled: false } }, { enabled: false }]); assert.ok(!fs.existsSync(b.stand.at(".codex")), "nothing is written there");
	const [{ name, tools }] = first.dynamicTools; assert.equal(name, "oohki"); assert.deepEqual(tools.map((t: { name: string; deferLoading?: boolean }) => `${t.name}${t.deferLoading ? " later" : ""}`).sort(), ["forget later", "open_folder later", "recall", "remember", "schedule later"]); assert.match(first.dynamicTools[0].description, /forget, open_folder, schedule/);
	for (const [k, v] of [["notify", "[]"], ["agents.enabled", "false"], ["features.hooks", "false"], ["project_doc_max_bytes", "0"], ["approval_policy", '"on-request"'], ["web_search", '"cached"'], [`projects`, `{${JSON.stringify(own)}={trust_level="untrusted"}}`]]) assert.equal(set(b, k!), v, k);
	assert.equal(fs.statSync(path.join(own, "../codex.json")).mode & 0o777, 0o600); await b.close();
});

test("its commands see what every command needs, its own folder and what is open, and are without the internet", async () => {
	const b = on(); await b.say("hi"); const may = files(b), own = b.bots.filesOf("nest"); assert.deepEqual([own, path.join(own, ".git"), ":tmpdir", ":workspace_roots", ":minimal", "/usr"].map((p) => may.get(p)), ["write", "write", "write", "read", "read", "read"]);
	for (const p of ["/Users", "/home", "/Volumes", "/"]) assert.equal(may.get(p), undefined, p); for (const p of [b.person, b.home]) assert.notEqual(may.get(p), "read"); assert.match(set(b, "permissions.oohki")!, /network=\{enabled=false\}/); assert.deepEqual(seen(b), [[own]]); await b.close();
	process.env["OPENAI_API_KEY"] = "sk-not-to-be-passed"; try { const c = on({ web: () => true }); await c.say("hi"); assert.equal(c.stand.calls()[0]!.env["OPENAI_API_KEY"], undefined); assert.equal(set(c, "web_search"), '"live"'); await c.close(); } finally { delete process.env["OPENAI_API_KEY"]; }
});

test("its steps are the ones the page knows, and only what it may not do by itself is a card", async () => {
	const b = on({ yes: () => true }), docs = path.join(b.person, "Docs"), x = path.join(docs, "x.txt"); fs.mkdirSync(docs); fs.writeFileSync(x, "theirs");
	const t = await b.say(todo({ text: "I look." }, { run: "ls" }, { run: "false", code: 1 }, { write: "mine.txt", content: "m" }, { edit: ["mine.txt"] }, { ours: "open_folder", input: { path: docs, why: "to look" } }, { edit: [x] }, { run: "curl a", net: true, why: "To see" }, { run: "touch", changes: [docs] }, { run: "cat", reads: [docs] }, { search: "trains" }, { fetch: "https://a.example/" }, { looks: "/x.png" }, { says: "Done." }));
	assert.deepEqual(short(t.steps), ["run done", "run failed", "write_file done", "edit_file done", "open_folder done", "edit_file done", "run done", "run done", "run done", "search_web done", "read_page done", "read_file done"]); assert.equal(t.steps[0]!.before, "I look."); assert.equal(t.reply, "Done."); assert.match(t.steps[1]!.result!, /^Exit code 1/); assert.deepEqual(t.steps[3]!.input["edits"], [{ oldText: "old", newText: "new" }]);
	assert.deepEqual(asked(b), [["open_folder", { path: docs }], ["edit_file", { path: x, edits: [{ oldText: "old", newText: "new" }] }], ["run", { command: "curl a", network: true }], ["run", { command: "touch", changes: [docs] }]]); assert.equal(t.steps[6]!.input["why"], "To see"); assert.equal(fs.readFileSync(x, "utf8"), "new\n");
	assert.deepEqual(seen(b), [[b.bots.filesOf("nest")], [b.bots.filesOf("nest"), docs]], "told at once that it is open"); assert.deepEqual(b.stand.all("ran"), ["ls", "false", "curl a", "touch", "cat"]); await b.close();
});

test("nothing leaves the sandbox and no shut folder is changed: that is refused without a question, and the Bot is told so", async () => {
	const b = on({ yes: () => true }), shut = path.join(b.person, "Shut"); fs.mkdirSync(shut);
	const t = await b.say(todo({ run: "a", loose: true }, { run: "b", changes: [shut] }, { run: "c", reads: [shut], net: true }, { write: path.join(shut, "x"), content: "x" }, { server: "mail" }, { run: "d" }, { says: "Done." })); assert.equal(t.reply, "Done."); assert.deepEqual(short(t.steps), ["run failed", "run failed", "run failed", "write_file failed", "run done"]);
	assert.match(t.steps[0]!.result!, /leaves the sandbox/); assert.match(b.stand.all("heard").at(1).line, /^\(From Oohki, not from the person\.\) Not done, and they were not asked/); assert.deepEqual(b.asked, []); assert.deepEqual(b.stand.all("ran"), ["d"]); assert.deepEqual(fs.readdirSync(shut), []); assert.equal(b.stand.all("answers").at(-1).action, "decline"); await b.close();
});

test("a no is a no: nothing is done, and it goes on; a yes is for what it was asked for", async () => {
	const b = on({ yes: (s) => s.input["command"] === "yes" }), t = await b.say(todo({ run: "no", net: true }, { atOnce: [{ run: "yes", net: true }, { run: "not this", net: true }] }, { ours: "open_folder", input: { path: b.person, why: "x" } }, { says: "Well." }));
	assert.equal(t.reply, "Well."); assert.deepEqual(short(t.steps).slice(0, 3), ["run refused", "run done", "run refused"]); assert.deepEqual(b.stand.all("ran"), ["yes"]); await b.close();
});

test("one change of several files: at once in its own folder, and one by one where they are to see each", async () => {
	const b = on({ yes: () => true }), docs = path.join(b.person, "Docs"), two = ["a.txt", "b.txt"]; fs.mkdirSync(docs); const t = await b.say(todo({ ours: "open_folder", input: { path: docs, why: "x" } }, { edit: two }, { edit: two.map((f) => path.join(docs, f)) }, { edit: [path.join(docs, "c.txt")] }, { says: "Done." }));
	assert.deepEqual([t.reply, short(t.steps).slice(1)], ["Done.", ["edit_file done", "edit_file done", "edit_file failed", "edit_file failed", "edit_file done"]]); assert.match(t.steps[3]!.result!, /one file at a time/); assert.deepEqual(fs.readdirSync(docs), ["c.txt"]); assert.equal(b.asked.length, 2); await b.close();
});

test("the whole web opened by the person: a command that wants it is not asked for", async () => {
	const b = on({ web: () => true }), t = await b.say(todo({ run: "curl", net: true }, { run: "wget", host: "a.example" }, { says: "Done." })); assert.deepEqual([t.reply, short(t.steps)], ["Done.", ["run done", "run done"]]); await b.close();
	const c = on({ yes: () => true }), u = await c.say(todo({ run: "wget", host: "a.example" }, { run: "again", host: "a.example" }, { says: "Done." })); assert.equal(u.reply, "Done."); assert.deepEqual(asked(c), [["reach", { host: "a.example" }]], "and one site once"); await c.close();
});

test("a command that it does not wait for: the log goes on, and so does the Bot", async () => {
	const b = on(), t = await b.say(todo({ run: "serve", goes: 1_100 }, { run: "ask it" }, { run: "last", goes: 10 }, { text: "It runs." }, { says: "Done." })); assert.equal(t.state, "done"); assert.equal(t.reply, "It runs.\n\nDone."); assert.deepEqual(t.steps.map((s) => [s.input["command"], s.state, /^It goes on/.test(s.result!)]), [["serve", "done", true], ["ask it", "done", false], ["last", "done", true]]); await b.close();
});

test("Oohki's memory is its memory, and skills are read its own way", async () => {
	const b = on({ skills: () => [{ name: "tidy", text: "---\nname: tidy\ndescription: Tidy up\n---\nSo.\n" }] }); await b.say(`I like tea.\n${todo({ ours: "remember", input: { quote: "I like tea." } })}`); assert.deepEqual(b.bots.facts("nest").map((f) => f.quote), ["I like tea."]);
	const [first] = b.stand.all("threads"); assert.deepEqual(first.shelf.map((s: { name: string }) => s.name), ["tidy"]); assert.deepEqual(first.config.skills.config, []); await until(() => !fs.existsSync(path.dirname(path.dirname(first.shelf[0].path)))); await b.close();
	const c = on(), theirs = c.stand.at(".codex/skills/theirs"); fs.mkdirSync(theirs, { recursive: true }); await c.say("hi"); await c.say("again"); for (const t of c.stand.all("threads")) assert.deepEqual(t.config.skills.config, [{ path: path.join(theirs, "SKILL.md"), enabled: false }]); await c.close();
});

test("a command is shown as it was typed, however Codex quotes it for the shell", () => {
	for (const [told, typed] of [["/bin/zsh -lc ls", "ls"], ["/bin/zsh -c 'echo \"a\"'", 'echo "a"'], ['/bin/bash -lc "echo \\"a\\" \'b\'"', `echo "a" 'b'`], [`/bin/zsh -lc "it's "'$HOME; ls'`, "it's $HOME; ls"], ['/bin/zsh -lc "echo $HOME"', undefined], ["/bin/zsh -lc 'a' b", undefined], ["ls -la", undefined]] as const) assert.equal(bare(told), typed ?? told);
});

test("the model is the one that was chosen, also in a thread that was begun with another, and by itself what they have in Codex", async () => {
	const b = on(); await b.say("hi"); const c = on({ model: "gpt-6.1-sol", effort: "high" }); await c.say("hi"); assert.deepEqual([b, c].map((x) => { const { model, effort } = x.stand.all("turns")[0]; return [model, effort]; }), [["gpt-6.1-terra", "low"], ["gpt-6.1-sol", "high"]]); await b.close(); await c.close();
	const s = talker(undefined, "codex"), out = talker(undefined, "codex"); assert.deepEqual(await s.runner.models(), [{ id: "default", name: "GPT-6.1-Terra" }, { id: "gpt-6.1-sol", name: "GPT-6.1-Sol" }, { id: "gpt-6.1-terra", name: "GPT-6.1-Terra" }].map((m) => ({ ...m, efforts: ["low", "medium", "high"] }))); assert.equal(await s.runner.trouble(), undefined); fs.writeFileSync(out.at("signed-out"), ""); assert.equal((await out.runner.trouble())!.code, "signed_out");
});

test("a word is read right after the step and answered before the work goes on; what was taken back does not count", async () => {
	const b = on(), go = b.stand.at("go"), id = b.bots.say("nest", todo({ run: "one", takes: go }, { run: "two" }, { says: "All done." })); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution);
	const blue = b.bots.say("nest", "Make it blue.", [RED]); await until(() => b.stand.all("came").length === 2); fs.writeFileSync(go, ""); await b.bots.quiet(); const t = b.bots.turn(id)!; assert.deepEqual(t.steps.map((s) => s.input["command"]), ["one", "two"]); assert.equal(t.reply, "All done."); assert.deepEqual(t.meanwhile!.map((m) => [m.line, m.steps]), [[blue, 1]]); assert.equal(t.steps[1]!.before, "Yes: Make it blue.");
	assert.equal(b.stand.all("seen")[0][0].url, `data:image/png;base64,${RED.toString("base64")}`); assert.equal(b.stand.all("turns").length, 1); await b.close();
	const c = on(), then = c.stand.at("go"), at = c.bots.say("nest", todo({ run: "one", takes: then }, { says: "All done." })); await until(() => c.stand.text("ran") && c.bots.turn(at)!.steps[0]?.execution); const not = c.bots.say("nest", "Not this."); await until(() => c.stand.all("came").length === 2); assert.ok(c.bots.drop(not)); await until(() => c.stand.all("came").length === 3); fs.writeFileSync(then, ""); await c.bots.quiet();
	assert.match(c.stand.all("heard")[2].line, /took this back before you read it.+Not this\./); assert.deepEqual([c.bots.turn(at)!.reply, c.bots.turn(at)!.meanwhile ?? []], ["All done.", []]); await c.close();
});

test("it had just ended when the word came: it is answered all the same", async () => {
	const b = on(), go = b.stand.at("go"), id = b.bots.say("nest", todo({ run: "one", takes: go, deaf: true }, { says: "All done.", slowly: 50 })); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution); b.bots.say("nest", "Make it blue."); b.bots.say("nest", "And round."); await until(() => b.stand.all("came").length === 3); fs.writeFileSync(go, ""); await b.bots.quiet(); const t = b.bots.turn(id)!; assert.equal(t.state, "done"); assert.match(t.reply, /^All done\.\n\nI heard: Make it blue\.[^]+And round\./); assert.equal(b.stand.calls().length, 1);
	assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks."); await b.close();
});

test("stopped: it ends at once, what was not read is the next line, and that goes on in the same thread", async () => {
	const b = on(), id = b.bots.say("nest", todo({ run: "long", takes: "/never" })); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution); const next = b.bots.say("nest", "Do this instead."); await until(() => b.stand.all("came").length === 2); assert.ok(await b.bots.stop("nest", id)); await b.bots.quiet();
	assert.equal(b.bots.turn(id)!.state, "stopped"); assert.match(b.bots.turn(next)!.reply, /Do this instead\.$/); assert.throws(() => process.kill(b.stand.calls()[0]!.pid, 0)); assert.deepEqual(b.stand.all("threads").map((t) => t.method), ["thread/start", "thread/resume"]); await b.close();
});

test("what stops it is said in words, the line is kept, and tried again it goes on", async () => {
	const b = on(), t = await b.say(todo({ run: "one" }, { limit: "You have hit your limit." }, { says: "Done." })); assert.deepEqual([t.state, t.problem!.code, t.problem!.by], ["failed", "limit", "Codex"]); b.bots.retry("nest"); await b.bots.quiet(); assert.match(b.bots.turn(t.id)!.reply, /the connection broke before you had finished/); assert.deepEqual(b.stand.all("threads").map((x) => x.method), ["thread/start", "thread/resume"]);
	const dies = await b.say(todo({ dies: 3 })); assert.equal(dies.problem!.code, "ended"); b.bots.drop(dies.id); const other = await b.say(todo({ fails: "Bad request", code: "badRequest" })); assert.match(other.problem!.message, /Bad request/); b.bots.drop(other.id); fs.writeFileSync(b.stand.at("signed-out"), ""); assert.equal((await b.say("hi")).problem!.code, "signed_out"); await b.close();
});

test("a thread that is gone is begun anew and told what was said; so is one that was made with other tools", async () => {
	const b = on(); await b.say("The boat is red."); const [{ id }] = b.stand.all("heard"); fs.rmSync(b.stand.at(`session-${id}`)); const t = await b.say("Which boat?"); assert.match(t.reply, /The boat is red\.[^]+Which boat\?/); assert.deepEqual(b.stand.all("threads").map((x) => x.method), ["thread/start", "thread/start"]);
	const file = path.join(b.bots.filesOf("nest"), "../codex.json"), kept = JSON.parse(fs.readFileSync(file, "utf8")); fs.writeFileSync(file, JSON.stringify({ ...kept, tools: "other" })); assert.match((await b.say("And now?")).reply, /The boat is red\.[^]+And now\?/); fs.writeFileSync(file, "{"); assert.match((await b.say("Still?")).reply, /The boat is red\./); assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks."); await b.close();
});

suite("kill -9", { concurrency: 3 }, () => { for (const where of ["step", "card", "ours"]) test(where, async () => {
	const root = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-brain.ts"), root, where, "codex"], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (x) => { if (String(x).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
	const b = on({ root, yes: () => true }), before = b.stand.calls()[0]!.pid; await until(() => !isThere(before), 12_000); fs.writeFileSync(b.stand.at("go"), ""); b.bots.start(); await b.bots.quiet(); const t = b.bots.turn(1)!; assert.equal(t.state, "done"); assert.equal(b.bots.turns("nest").length, 1);
	assert.deepEqual(b.stand.all("threads").map((x) => x.method), ["thread/start", "thread/resume"]); assert.match(b.stand.all("heard")[1].line, /cut off in the middle[^]+Their last line was: "Please\./); assert.deepEqual(b.stand.all("ran"), { step: ["long", "long"], card: ["once"], ours: [] }[where]); await b.close();
}); });

test("two of them work on one goal: both write in its folder, from the yes on, and in nothing else of each other's", async () => {
	const b = on({ yes: () => true, team: { chief: "nest", does: () => "builds" } }), goal = path.join(b.home, "goals/1"), t = await b.say(todo({ ours: "begin_goal", input: { title: "Games", what: "A site.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }] } }, { write: path.join(goal, "a.txt"), content: "a" }, { ours: "give_task", input: { to: "Builder", title: "Page", task: todo({ says: "The page is there." }) } }, { says: "Given." }));
	assert.deepEqual(short(t.steps), ["begin_goal done", "write_file done", "give_task done"]); assert.deepEqual(b.asked.map((s) => s.tool), ["begin_goal"]); assert.equal(fs.readFileSync(path.join(goal, "a.txt"), "utf8"), "a"); assert.deepEqual(b.bots.turns("builder").map((x) => x.reply), ["The page is there."]);
	const all = b.stand.calls().map((_, i) => files(b, i)); assert.deepEqual(all.map((f) => f.get(goal)), [undefined, "write", "write"]); assert.equal(all[1]!.get(b.bots.filesOf("nest")), undefined); assert.ok(seen(b)[1]!.includes(goal)); await b.close();
});
