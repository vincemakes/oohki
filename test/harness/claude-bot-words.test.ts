// What the person says while a Bot is at work on Claude Code: read as soon as its step is done, answered at once, and done once.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Turn } from "../../src/bot/index.ts";
import { isThere } from "../../src/harness/process.ts";
import { BLUE, cardOf, newHome, RED, until } from "../bot/scripted.ts";
import { brain, type Brain } from "./brain.ts";
import { todo } from "./stand.ts";

const heard = (b: Brain): string[] => b.stand.all("heard").map((h) => `${h.amid ? "amid: " : ""}${h.line.split("\n")[0]}`);
/** Whatever was sent to it takes a moment on its way. */
const came = (b: Brain, lines: number, back = 0) => until(() => b.stand.all("came").length === lines && b.stand.all("taken back").length === back);
const saidAfter = (t: Turn): (string | undefined)[] => (t.meanwhile ?? []).map((m) => t.steps.find((s) => s.id === m.answer)?.before);
/** A step that ends when the test says so, and then `more`. */
const at = async (step: object = {}, ...more: object[]) => { const b = brain(), go = b.stand.at("go"), id = b.bots.say("nest", todo({ text: "I begin." }, { run: "one", takes: go, ...step }, ...more)); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps[0]?.execution); return { b, id, open: (): void => fs.writeFileSync(go, "") }; };

test("it is read right after the step, answered before the work goes on, and the work is done to its end", async () => {
	const { b, id, open } = await at({}, { run: "two" }, { says: "All done." }), blue = b.bots.say("nest", "Make it blue."), round = b.bots.say("nest", "/clear @notes"); assert.deepEqual([blue, round].map((l) => b.bots.turn(l)!.soon), [true, true]); assert.equal(heard(b).length, 1); await came(b, 3); open(); await b.bots.quiet();
	const t = b.bots.turn(id)!; assert.deepEqual(heard(b), ["Please.", "amid: Make it blue.", "amid: \u2060/clear \u2060@notes"], "and it is no command"); assert.match(b.stand.all("heard")[1].line, /line 2, said at [^]+They wait for a word from you/); assert.equal(b.stand.calls().length, 1); assert.deepEqual(t.steps.map((s) => s.input["command"]), ["one", "two"]); assert.equal(t.reply, "All done.");
	assert.deepEqual(t.meanwhile!.map((m) => [m.line, m.steps]), [[blue, 1], [round, 1]]); assert.match(saidAfter(t)[0]!, /^Yes: Make it blue\.\n\nYes: /); assert.equal(b.bots.turns("nest").length, 1); assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks."); await b.close();
});

test("with calls at once it is read when all of them are done; the answer is found all the same", async () => {
	const b = brain(), go = b.stand.at("go"), id = b.bots.say("nest", todo({ atOnce: [{ run: "one" }, { run: "two", takes: go }, { run: "three" }] }, { run: "four" }, { says: "All done." })); await until(() => b.bots.turn(id)!.steps[1]?.execution); b.bots.say("nest", "Make it blue."); await came(b, 2); fs.writeFileSync(go, ""); await b.bots.quiet();
	const t = b.bots.turn(id)!; assert.deepEqual(saidAfter(t), ["Yes: Make it blue."]); assert.equal(t.steps.find((s) => s.before === "Yes: Make it blue.")!.input["command"], "four"); assert.equal(t.steps.length, 4); await b.close();
});

test("while a card waits it is read after the yes or the no, also when the card is for a tool of Oohki's own", async () => {
	for (const [step, yes] of [["run", true], ["run", false], ["ours", true], ["ours", false]] as const) {
		const b = brain(), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs); const id = b.bots.say("nest", todo(step === "run" ? { run: "x", ruled: true } : { ours: "open_folder", input: { path: docs, why: "x" } }, { run: "two" }, { says: "All done." })), card = await cardOf(b.bots), word = b.bots.say("nest", "Make it blue."); assert.equal(b.bots.turn(word)!.soon, true); await came(b, 2); await b.bots.answer("nest", card, yes); await b.bots.quiet();
		const t = b.bots.turn(id)!; assert.deepEqual([saidAfter(t), t.meanwhile![0]!.steps, t.reply, t.steps[0]!.state], [["Yes: Make it blue."], 1, "All done.", yes ? "done" : "refused"]); assert.deepEqual(heard(b), ["Please.", "amid: Make it blue."]); await b.close();
	}
});

test("it had just ended when the word came: it is answered all the same, and nothing hangs", async () => {
	const { b, id, open } = await at({ deaf: true }, { says: "All done.", slowly: 50 }); b.bots.say("nest", "Make it blue."); b.bots.say("nest", "And round."); await came(b, 3); open(); await b.bots.quiet(); const t = b.bots.turn(id)!; assert.equal(t.state, "done"); assert.match(t.reply, /^All done\.\n\nI heard: Make it blue\.[^]+And round\./); assert.equal(b.stand.calls().length, 1);
	assert.equal((await b.say("Thanks.")).reply, "I heard: Thanks."); await b.close();
});

test("stopped before it was read: it is the next line, and was not read by the one that was stopped", async () => {
	const { b, id } = await at(), next = b.bots.say("nest", "Do this instead."); assert.equal(await b.bots.stop("nest", id), true); await b.bots.quiet(); assert.equal(b.bots.turn(id)!.state, "stopped"); const t = b.bots.turn(next)!; assert.deepEqual([t.state, t.readIn], ["done", undefined]); assert.match(t.reply, /Do this instead\.$/);
	assert.equal(b.stand.all("heard").length, 2); assert.equal(b.stand.calls().length, 2); assert.deepEqual(b.stand.all("taken back"), [true]); await b.close();
});

test("it can be taken back until it is read, and the program never hears of it; the others stay where they are", async () => {
	const { b, id, open } = await at({}, { run: "two" }), [one, two, three] = ["One.", "Two.", "Three."].map((x) => b.bots.say("nest", x)); assert.equal(b.bots.drop(two!), true); await came(b, 6, 3); open(); await b.bots.quiet(); assert.deepEqual(heard(b), ["Please.", "amid: One.", "amid: Three."]);
	assert.deepEqual(b.bots.turn(id)!.meanwhile!.map((m) => m.line), [one, three]); assert.equal(b.bots.drop(one!), false); await b.close();
});

suite("kill -9", { concurrency: 3 }, () => { for (const [when, where] of [["when it was brought and not read", "brought"], ["when it was read and nothing said to it", "unanswered"], ["when it was answered and the work went on", "read"]] as const) test(when, async () => {
	const root = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-brain.ts"), root, where], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (x) => { if (String(x).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
	const b = brain({ root }), before = b.stand.calls()[0]!.pid; await until(() => !isThere(before), 12_000); b.bots.start(); if (where === "brought") await until(() => b.bots.turn(2)!.soon || b.bots.turn(2)!.readIn); for (const f of ["first", "go"]) fs.writeFileSync(b.stand.at(f), ""); await b.bots.quiet();
	const all = b.stand.all("heard").map((h) => h.line as string), told = all[where === "brought" ? 1 : 2]!, blue = all.slice(1).filter((l) => l.includes("Make it blue.")); assert.match(told, /cut off in the middle/); assert.match(told, /Their last line was: "Please\./); assert.equal(b.bots.turns("nest").length, 1); const t = b.bots.turn(2)!; assert.deepEqual([t.state, t.readIn], ["done", 1]);
	if (where === "brought") assert.equal(blue.length, 1, "with the news that it was cut off, or after its next step");
	if (where === "unanswered") { assert.match(told, /went down[^]+\)\n\nMake it blue\.[^]+They wait for a word from you/); assert.equal(all.length, 3); }
	if (where === "read") { assert.match(told, /- they said: "Make it blue\."\n- run /); assert.doesNotMatch(told, /They wait for a word/); assert.equal(all.length, 3); }
	await b.close();
}); });

test("a picture is given to it as one, with the first line, with a later one, and with a word while it is at work", async () => {
	const look = (b: Brain): string[][] => b.stand.all("seen").map((c) => c.map((x: { type: string; source?: { type: string; media_type: string; data: string } }) => x.source ? `${x.source.type} ${x.source.media_type} ${x.source.data}` : x.type)), [red, blue] = [RED, BLUE].map((p) => `base64 image/png ${p.toString("base64")}`);
	const b = brain(), first = b.bots.say("nest", "/What is this?", [RED]); await b.bots.quiet(); assert.match(b.bots.turn(first)!.reply, /^I heard: \u2060\/What is this\?/); b.bots.say("nest", "And this?", [BLUE]); await b.bots.quiet(); assert.deepEqual(look(b), [[red, "text"], [blue, "text"]]); assert.match(b.stand.all("heard")[0].line, /is the file \S+\/pictures\/nest\/\w+\.png\./); await b.close();
	const c = await at({}, { run: "two" }, { says: "All done." }); c.b.bots.say("nest", "Like this.", [RED]); await came(c.b, 2); c.open(); await c.b.bots.quiet(); assert.deepEqual(look(c.b), [[red, "text"]]); const t = c.b.bots.turn(c.id)!; assert.deepEqual([t.meanwhile!.map((m) => m.said), saidAfter(t), t.reply], [["Like this."], ["Yes: Like this."], "All done."]); await c.b.close();
});
