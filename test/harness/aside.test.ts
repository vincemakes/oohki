// Who writes to a Bot that runs on Claude Code or Codex waits for a word from it, and not for its command.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import type { Turn } from "../../src/bot/index.ts";
import { until } from "../bot/scripted.ts";
import { brain, type Brain } from "./brain.ts";
import { todo } from "./stand.ts";

const GOES_ON = /^It goes on\./, steps = (t: Turn): string[] => t.steps.map((s) => `${s.input["command"] ?? s.tool} ${s.state}${GOES_ON.test(s.result ?? "") ? ", goes on" : ""}`);
const orders = (b: Brain): string[] => b.stand.all("orders").map((o) => o.subtype), open = (b: Brain, name = "go"): void => fs.writeFileSync(b.stand.at(name), "");
/** At a command that is over when the test says so, and then at `more`. */
const at = async ({ heardMs = 50, by = "claude" as const, firstWait, step = {} }: { heardMs?: number; by?: "claude" | "codex"; firstWait?: number; step?: object } = {}, ...more: object[]) => {
	const b = brain({ by, heardMs, ...(firstWait === undefined ? {} : { firstWait }) }), id = b.bots.say("nest", todo({ text: "I begin." }, { run: "build", takes: b.stand.at("go"), ...step }, ...more)); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution); return { b, id };
};
const said = (b: Brain, id: number): (string | undefined)[] => { const t = b.bots.turn(id)!; return (t.meanwhile ?? []).map((m) => t.steps.find((s) => s.id === m.answer)?.before); };

test("Claude Code: a long command goes on, the word is answered at once, and the work ends when the command has", async () => {
	const { b, id } = await at({}, { run: "two" }, { says: "All done." }); b.bots.say("nest", "How is it?"); await until(() => said(b, id)[0]); assert.deepEqual(said(b, id), ["Yes: How is it?"]); assert.deepEqual(orders(b), ["background_tasks"]);
	// It has said all there is to say, and that it waits for the command is seen.
	await until(() => b.bots.turn(id)!.steps.length === 3); assert.deepEqual(steps(b.bots.turn(id)!), ["build done, goes on", "two done", "build running"]); assert.equal(b.bots.turn(id)!.state, "working");
	// Who writes again now is read at once too, without anything that has to be put aside.
	b.bots.say("nest", "And now?"); await until(() => said(b, id)[1]?.includes("And now?") || b.bots.turn(id)!.steps.length === 4); assert.deepEqual(orders(b), ["background_tasks"]); open(b); await b.bots.quiet();
	const t = b.bots.turn(id)!; assert.equal(t.state, "done"); assert.match(t.reply, /It is over: build completed\.$/); assert.equal(t.steps.at(-1)!.result, "ok"); assert.deepEqual(t.steps.map((s) => s.state), t.steps.map(() => "done")); assert.match(JSON.stringify([t.steps.map((s) => s.before), t.reply]), /I heard: And now\?/);
	assert.equal(b.stand.calls().length, 1); assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks."); await b.close();
});

test("Claude Code: what is over soon is waited for, and so is what it goes on with once it has said something", async () => {
	const c = brain({ heardMs: 1_500 }), go = (n: number): string => c.stand.at(`go${n}`), line = c.bots.say("nest", todo({ run: "one", takes: go(1) }, { run: "two", takes: go(2) })); await until(() => c.stand.text("ran")); c.bots.say("nest", "How is it?");
	// It has come to the program before the command is over.
	await new Promise((r) => setTimeout(r, 300)); fs.writeFileSync(go(1), "");
	await until(() => c.stand.all("ran").length === 2); await new Promise((r) => setTimeout(r, 2_000)); assert.deepEqual(orders(c), []); fs.writeFileSync(go(2), ""); await c.bots.quiet(); assert.deepEqual(said(c, line), ["Yes: How is it?"]); assert.deepEqual(steps(c.bots.turn(line)!), ["one done", "two done"]); await c.close();
});

test("Claude Code: a word that it has read and goes on without a word about it", async () => {
	const go = (b: Brain): string => b.stand.at("go2"), b = brain({ heardMs: 50 }), first = b.stand.at("go"), id = b.bots.say("nest", todo({ run: "one", takes: first }, { says: "All done." })); await until(() => b.stand.text("ran"));
	// What it does for the word is another long command, and nothing said.
	b.bots.say("nest", todo({ run: "two", takes: go(b) })); await until(() => b.stand.all("heard").length === 3); assert.deepEqual(orders(b), ["background_tasks", "background_tasks"]); assert.deepEqual(b.stand.all("heard").slice(2).map((h) => h.line), ["(From Oohki, not from the person.) They still wait for a word from you. Say it now, and go on with the work in that same message."]);
	for (const f of [first, go(b)]) fs.writeFileSync(f, ""); await b.bots.quiet(); assert.equal(b.bots.turn(id)!.state, "done"); await b.close();
});

test("Claude Code: a command that is put aside keeps the time it was given, and one that reaches it is ended as ever", async () => {
	const { b, id } = await at({ step: { most: 4_000 } }, { says: "All done." }); b.bots.say("nest", "How is it?"); await b.bots.quiet(); assert.deepEqual(orders(b), ["background_tasks", "stop_task"]); assert.match(b.bots.turn(id)!.reply, /It is over: build stopped\.$/); await b.close();
	const c = brain(), t = await c.say(todo({ run: "build", takes: c.stand.at("never"), most: 60 }, { says: "All done." })); assert.deepEqual(c.stand.all("orders").map((o) => o.subtype), ["stop_task"]); assert.deepEqual([t.state, t.steps[0]!.state, t.steps[0]!.result!.split("\n").slice(0, 2)], ["done", "failed", ["so far", "Stopped: it took longer than it may."]]); await c.close();
});

test("Claude Code: a helper goes on too; by itself it has neither a helper nor a command beside its work", async () => {
	const b = brain({ heardMs: 50 }), id = b.bots.say("nest", todo({ helper: [{ run: "inner", takes: b.stand.at("go") }] }, { says: "All done." })); await until(() => b.stand.text("ran")); b.bots.say("nest", "How is it?"); await until(() => said(b, id)[0]); open(b); await b.bots.quiet();
	const t = b.bots.turn(id)!; assert.deepEqual(t.steps.map((s) => [s.tool, s.state]), [["helper", "done"], ["helper", "done"]]); assert.deepEqual(b.stand.all("front"), [false]); await b.close();
	const c = brain(), u = await c.say(todo({ run: "serve", later: true }, { says: "All done." })); assert.equal(c.stand.text("ran"), ""); assert.match(u.steps[0]!.result!, /^Not done\. Leave run_in_background out/); assert.equal(u.state, "done"); await c.close();
});

test("Claude Code: stopped while it waits for what goes on, nothing of it is left", async () => {
	const { b, id } = await at({}, { says: "All done." }); b.bots.say("nest", "How is it?"); await until(() => b.bots.turn(id)!.steps.length === 2); const from = Date.now(); assert.equal(await b.bots.stop("nest", id), true); await b.bots.quiet(); assert.equal(b.bots.turn(id)!.state, "stopped");
	assert.ok(Date.now() - from < 2_500, "it does not wait for the program to think it over"); assert.match((await b.say("Thanks.")).reply, /Thanks\.$/); await b.close();
});

test("Codex: a long wait for a command is broken off, the command goes on, and the word is read in another turn", async () => {
	const { b, id } = await at({ by: "codex", firstWait: 0, step: { lives: true } }, { run: "never" }); b.bots.say("nest", "How is it?"); await b.bots.quiet(); const t = b.bots.turn(id)!; assert.deepEqual(steps(t), ["build done, goes on"]); assert.equal(t.state, "done"); assert.match(t.reply, /I heard: How is it\?/); assert.equal(b.stand.all("turns").filter((x) => x.model).length, 2); await b.close();
	// At first it reads by itself what there is, and only after that does it know how to ask for the command again.
	const c = await at({ by: "codex", step: { lives: true } }); c.b.bots.say("nest", "How is it?"); await new Promise((r) => setTimeout(r, 300)); assert.equal(c.b.stand.all("turns").filter((x) => x.model).length, 1); open(c.b); await c.b.bots.quiet(); assert.deepEqual(steps(c.b.bots.turn(c.id)!), ["build done"]); await c.b.close();
});
