// A Bot that runs on Claude Code: what it asks for, what a yes and a no do, and how it is stopped.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isThere } from "../../src/harness/process.ts";
import { brain, line, short } from "./brain.ts";
import { until } from "../bot/scripted.ts";
import { talker } from "./stand.ts";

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
