import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { AlreadyRunningError, NoModelError } from "../../src/bot/index.ts";
import { cardOf, gate, say, scripted, set, until, type Asked } from "./scripted.ts";

const said = (b: ReturnType<typeof set>["bots"]) => b.turns("nest").map((t) => t.said);
/** Puts a note of the Bot's own to the person: a card. */
const note = (line: string) => ({ tool: "remember", input: { quote: line, note: "my own words" } });

test("lines said while it works wait, are seen, and are done once each, in order", async () => {
	const g = gate(), { bots, log } = set(async ({ line }) => { if (line === "one") await g.shut; return `did ${line}`; });
	for (const l of ["one", "two", "three"]) bots.say("nest", l);
	await until(() => log.length === 1);
	assert.deepEqual(bots.turns("nest").map((t) => t.state), ["working", "queued", "queued"]);
	g.open(); await bots.quiet();
	assert.deepEqual(bots.turns("nest").map((t) => [t.said, t.state, t.reply]), [["one", "done", "did one"], ["two", "done", "did two"], ["three", "done", "did three"]]);
	assert.equal(log.length, 3);
	await bots.close();
});

test("a line said while a card waits is kept, and the card stays; after a no nothing was done", async () => {
	const { bots } = set(({ line, step }) => line.startsWith("Keep") && !step ? note(line) : `about ${line}`);
	bots.say("nest", "Keep this."); const card = await cardOf(bots);
	bots.say("nest", "what time is it?");
	assert.deepEqual(bots.turns("nest").map((t) => t.state), ["waiting", "queued"]);
	assert.equal(await bots.answer("nest", card, false), true);
	await bots.quiet();
	assert.deepEqual(bots.facts("nest"), []);
	assert.equal(bots.turns("nest")[0]!.steps[0]!.state, "refused");
	assert.equal(bots.turns("nest").length, 1); assert.equal(bots.turns("nest")[0]!.reply, "about what time is it?", "read after the card, by the run that put it");
	assert.equal(await bots.answer("nest", card, true), false, "a card is answered once");
	await bots.close();
});

test("stop ends the line it is on and nothing else", async () => {
	const g = gate(), { bots, log } = set(async ({ line }) => { if (line === "long") await g.shut; return "ok"; });
	const long = bots.say("nest", "long"), next = bots.say("nest", "next");
	await until(() => log.length === 1);
	assert.equal(await bots.stop("nest", next), false, "a line that waits is taken back, not stopped");
	assert.equal(await bots.stop("nest", long), true);
	await bots.quiet(); g.open();
	assert.deepEqual(bots.turns("nest").map((t) => t.state), ["stopped", "done"]);
	await bots.close();
});

test("stop while a card waits: the card is gone and nothing was done", async () => {
	const { bots } = set(({ line, step }) => step ? "x" : note(line));
	const id = bots.say("nest", "Keep this."); const card = await cardOf(bots);
	await bots.stop("nest", id); await bots.quiet();
	const turn = bots.turn(id)!;
	assert.equal(turn.state, "stopped"); assert.equal(turn.steps[0]!.state, "stopped"); assert.equal(turn.steps[0]!.card, undefined);
	assert.equal(await bots.answer("nest", card, true), false); assert.deepEqual(bots.facts("nest"), []);
	await bots.close();
});

test("a stop that comes before the run has begun still stops it", async () => {
	const { bots, log } = set(async ({ request }) => { await new Promise((r) => setTimeout(r, 200)); return request.model; });
	const id = bots.say("nest", "long"); await bots.stop("nest", id); await bots.quiet();
	assert.equal(bots.turn(id)!.state, "stopped"); assert.ok(log.length <= 1);
	await bots.close();
});

test("a waiting line can be taken back; the one being done cannot", async () => {
	const g = gate(), { bots, log } = set(async () => { await g.shut; return "ok"; });
	const one = bots.say("nest", "one"), two = bots.say("nest", "two"); await until(() => log.length);
	assert.equal(bots.drop(one), false); assert.equal(bots.drop(two), true); g.open(); await bots.quiet();
	assert.deepEqual(said(bots), ["one"]); assert.equal(bots.turn(two), undefined); assert.equal(log.length, 1);
	await bots.close();
});

test("the key is refused: the line stays with the reason; with a good key it is answered, once, and the model is told to go on", async () => {
	let good = false;
	const { bots, log } = set(() => { if (!good) throw Object.assign(new Error("invalid key"), { code: "auth", status: 401, retryable: false }); return "sorted"; });
	const id = bots.say("nest", "sort my invoices"); await bots.quiet();
	assert.equal(bots.turn(id)!.state, "failed"); assert.match(bots.turn(id)!.problem!.message, /invalid key/);
	bots.say("nest", "are you there?"); await bots.quiet();
	assert.deepEqual(bots.turns("nest").map((t) => t.state), ["failed", "queued"], "the order is kept");
	good = true; bots.reconnected(); await bots.quiet();
	assert.deepEqual(bots.turns("nest").map((t) => [t.said, t.state, t.reply]), [["sort my invoices", "done", "sorted"], ["are you there?", "done", "sorted"]]);
	assert.equal(log.at(-1)!.request.messages.filter((m) => m.role === "user" && String((m as { content: unknown }).content).includes("sort my invoices")).length, 1);
	await bots.close();
});

test("a new connection reaches a stretch that is already open", async () => {
	const log: Asked[] = []; let model = "first";
	const { bots } = set(() => "", { connect: () => ({ model, adapter: scripted(() => "ok", log), windowTokens: 1_000_000 }) });
	await say(bots, "one"); model = "second"; bots.reconnected(); await say(bots, "two");
	assert.deepEqual(log.map((a) => a.request.model), ["first", "second"]); assert.equal(log[0]!.system, log[1]!.system, "same stretch");
	await bots.close();
});

test("no model yet: the line waits for one", async () => {
	let there = false;
	const { bots } = set(() => "", { connect: () => { if (!there) throw new NoModelError(); return { model: "m", adapter: scripted(() => "hello"), windowTokens: 1_000_000 }; } });
	const id = bots.say("nest", "hi"); await bots.quiet();
	assert.equal(bots.turn(id)!.problem!.code, "no_model");
	there = true; bots.reconnected(); await bots.quiet();
	assert.equal(bots.turn(id)!.reply, "hello");
	await bots.close();
});

test("a line that failed and is taken back is not in what the model sees next", async () => {
	let good = true;
	const { bots, log } = set(() => { if (!good) throw Object.assign(new Error("down"), { code: "auth", retryable: false }); return "ok"; });
	await say(bots, "hello"); good = false;
	const id = bots.say("nest", "the wrong question"); await bots.quiet(); good = true;
	assert.equal(bots.drop(id), true); await say(bots, "the right one");
	assert.ok(!JSON.stringify(log.at(-1)!.request).includes("wrong question"));
	await bots.close();
});

test("a normal quit with work under way and lines waiting: all is done after the next start, once, with nothing said to the model about it", async () => {
	const g = gate(), one = set(async () => { await g.shut; return "never"; });
	for (const l of ["one", "two"]) one.bots.say("nest", l);
	await until(() => one.log.length); await one.bots.close(50); g.open();
	const two = set(({ line }) => `did ${line}`, { home: one.home }); two.bots.start(); await two.bots.quiet();
	assert.deepEqual(two.bots.turns("nest").map((t) => [t.said, t.state, t.reply]), [["one", "done", "did one"], ["two", "done", "did two"]]);
	assert.equal(two.log[0]!.request.messages.length, 1);
	await two.bots.close();
});

test("a normal quit while a card waits: the card is there after the next start, and a yes does it once", async () => {
	const script = ({ line, step }: Asked) => step ? "kept" : note(line), one = set(script);
	one.bots.say("nest", "Keep this."); const card = await cardOf(one.bots); await one.bots.close(50);
	const two = set(script, { home: one.home }); two.bots.start();
	assert.equal(await cardOf(two.bots), card); assert.deepEqual(two.bots.facts("nest"), []);
	assert.equal(await two.bots.answer("nest", card, true), true); await two.bots.quiet();
	assert.equal(two.bots.facts("nest").length, 1); assert.equal(two.bots.turns("nest")[0]!.state, "done");
	await two.bots.close();
});

test("down after the run's end but before the line was crossed off: it is not done again", async () => {
	const one = set(({ line }) => `did ${line}`); await say(one.bots, "yes"); await say(one.bots, "yes"); await one.bots.close();
	const db = new DatabaseSync(path.join(one.home, "oohki.sqlite")); db.exec("UPDATE line SET state = 'working', upto = NULL, ended_at = NULL WHERE id = 2"); db.close();
	const two = set(() => "again?!", { home: one.home }); two.bots.start(); await two.bots.quiet();
	assert.equal(two.log.length, 0); assert.deepEqual(two.bots.turns("nest").map((t) => [t.state, t.reply]), [["done", "did yes"], ["done", "did yes"]]);
	await two.bots.close();
});

test("two Oohkis on one folder: the second says so and changes nothing", async () => {
	const one = set(() => "ok"); await say(one.bots, "hi");
	assert.throws(() => set(() => "ok", { home: one.home }), AlreadyRunningError);
	assert.equal((await say(one.bots, "still there?")).state, "done");
	await one.bots.close(); const two = set(() => "ok", { home: one.home }); assert.deepEqual(said(two.bots), ["hi", "still there?"]); await two.bots.close();
});

test("a run that uses up its requests ends as unfinished, not as done", async () => {
	const { bots, log } = set(({ step }) => ({ tool: "recall", input: { query: `try ${step}` } }));
	const turn = await say(bots, "find it");
	assert.equal(turn.state, "limit"); assert.ok(log.length <= 40, String(log.length));
	await bots.close();
});

test("while a model that does not answer is asked again, the line says so; then it is done once", async () => {
	let down = true; const { bots } = set(() => { if (down) throw Object.assign(new Error("no route"), { code: "network", retryable: true }); return "here"; });
	const id = bots.say("nest", "hello"); await until(() => bots.turn(id)!.trying === "network"); assert.equal(bots.turn(id)!.state, "working"); down = false;
	await bots.quiet(); assert.deepEqual([bots.turn(id)!.state, bots.turn(id)!.reply, bots.turn(id)!.trying], ["done", "here", undefined]); await bots.close();
});

/** Models by name; `does` says what each answers. */
const models = (does: (model: string) => string | Promise<string>) => { const log: Asked[] = [], now = { model: "old", wait: Promise.resolve() as Promise<void> }; return { ...set(() => "", { connect: async () => { const { model, wait } = now; await wait; return { model, adapter: scripted(() => does(model), log), windowTokens: 1_000_000 }; } }), log, now, asked: () => log.map((a) => a.request.model) }; };
const refused = (): never => { throw Object.assign(new Error("invalid key"), { code: "auth", status: 401, retryable: false }); };

test("another model chosen while the old one is failing: the line is not left lying", async () => {
	const g = gate(), m = models(async (x) => { if (x === "old") { await g.shut; refused(); } return "from new"; }), id = m.bots.say("nest", "hello"); await until(() => m.log.length); m.now.model = "new"; m.bots.reconnected(); g.open(); await m.bots.quiet();
	assert.deepEqual([m.bots.turn(id)!.state, m.bots.turn(id)!.reply], ["done", "from new"]); await m.bots.close();
});

test("another model chosen while the old one does not answer: nobody waits for it, and it is not shown as stopped", async () => {
	const m = models((x) => { if (x === "old") throw Object.assign(new Error("no route"), { code: "network", retryable: true }); return "from new"; }), id = m.bots.say("nest", "hello"); await until(() => m.bots.turn(id)!.trying); m.now.model = "new"; const at = Date.now(); m.bots.reconnected();
	await until(() => m.bots.turn(id)!.state === "done"); assert.equal(m.bots.turn(id)!.reply, "from new"); assert.ok(Date.now() - at < 1_000); await m.bots.close();
});

test("another model chosen while the connection is being made, and twice in a row: the newest is used from the next line on", async () => {
	const m = models(() => "ok"), a = gate(), b = gate(); m.now.wait = a.shut; m.bots.say("nest", "one"); await new Promise((r) => setTimeout(r, 20)); m.now.model = "two"; m.bots.reconnected(); m.now.wait = b.shut; a.open(); await m.bots.quiet();
	m.bots.say("nest", "two"); await new Promise((r) => setTimeout(r, 20)); m.now.model = "three"; m.now.wait = Promise.resolve(); m.bots.reconnected(); b.open(); await m.bots.quiet(); await say(m.bots, "three"); assert.deepEqual(m.asked(), ["old", "two", "three"]); await m.bots.close();
});

test("a connection that cannot be made leaves the line waiting, and is not tried in circles", async () => {
	let tries = 0; const m = models(() => "ok"); await say(m.bots, "one"); Object.defineProperty(m.now, "wait", { get: () => { tries++; return Promise.reject(new NoModelError()); } }); m.bots.reconnected(); const id = m.bots.say("nest", "two"); await m.bots.quiet(); assert.equal(m.bots.turn(id)!.problem!.code, "no_model"); assert.equal(tries, 1);
	Object.defineProperty(m.now, "wait", { value: undefined }); m.now.model = "new"; m.bots.retry("nest"); await m.bots.quiet(); assert.deepEqual([m.bots.turn(id)!.state, m.asked().at(-1)], ["done", "new"]); await m.bots.close();
});

test("a service that numbers its calls from the start in every answer: no step hides another", async () => {
	let n = 0; const adapter = { async *stream() { n++; if (n < 3) { yield { seq: 0, type: "tool_call_start", callId: "call_0", name: "recall" } as const; yield { seq: 0, type: "tool_call_end", callId: "call_0", name: "recall", input: { query: `q${n}` } } as const; yield { seq: 0, type: "stop", reason: "tool_use" } as const; } else { yield { seq: 0, type: "text_delta", text: "ok" } as const; yield { seq: 0, type: "stop", reason: "end_turn" } as const; } } };
	const { bots } = set(() => "", { connect: () => ({ model: "m", adapter, windowTokens: 1_000_000 }) }), t = await say(bots, "look"); assert.deepEqual(t.steps.map((s) => [s.input["query"], s.state]), [["q1", "done"], ["q2", "done"]]); await bots.close();
});

test("a character that would end the text in the database is left out, the rest is kept", async () => { const { bots } = set(() => "ok"); assert.equal((await say(bots, "before\0after")).said, "beforeafter"); assert.throws(() => bots.say("nest", "\0")); await bots.close(); });
