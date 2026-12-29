// A Bot that runs on Codex: words that come while it is at work, stopping it, and what ends before it is done.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { newHome, RED, until } from "../bot/scripted.ts";
import { isThere } from "../../src/harness/process.ts";
import { brain, type Brain } from "./brain.ts";
import { todo } from "./stand.ts";

const on = (more: Parameters<typeof brain>[0] = {}): Brain => brain({ by: "codex", ...more });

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

test("stopped in the middle, it hears with the next line that its commands have ended too, and no more after that", async () => {
	const b = on(), ended = /All that you had started then has ended with it/, stop = async (id: number, when: () => unknown) => { await until(when); await b.bots.stop("nest", id); await b.bots.quiet(); };
	const id = b.bots.say("nest", todo({ run: "long", takes: "/never" })); await stop(id, () => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution); const next = await b.say("Go on."); assert.match(next.reply, /^I heard: \(From Oohki: what you did before this was broken off\. All that [^)]+\)\n\nGo on\.$/); assert.equal(next.said, "Go on."); assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks.");
	const says = b.bots.say("nest", todo({ says: "I speak and speak.", slowly: 400 })); await stop(says, () => b.bots.turn(says)!.reply); assert.match((await b.say("And now?")).reply, ended); await b.close();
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
