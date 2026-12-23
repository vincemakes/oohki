import test from "node:test";
import assert from "node:assert/strict";
import { cardOf, DAY, HOUR, say, set, textOf, type Asked } from "./scripted.ts";

const systems = (log: readonly Asked[]) => [...new Set(log.map((a) => a.system))];
const sent = (a: Asked) => a.system + JSON.stringify(a.request.messages);

test("lines close together share a stretch; after more than an hour a new one begins, told the last three turns word for word", async () => {
	const { bots, log, clock } = set(({ line }) => `answer to ${line}`);
	for (const l of ["Hotel Nakanoshima, three nights.", "And a train to Kobe.", "Window seat.", "Not before ten."]) { await say(bots, l); clock.now += 50 * 60_000; }
	assert.equal(systems(log).length, 1);
	clock.now += HOUR; await say(bots, "is it booked?");
	const { system, request } = log.at(-1)!;
	assert.equal(request.messages.length, 1, "the new stretch starts empty");
	assert.match(system, /Just before this:\nThey: And a train to Kobe\.\nYou: answer to And a train to Kobe\.\nThey: Window seat\./);
	assert.match(system, /What they said earlier, word for word:\n2026-12-23: Hotel Nakanoshima, three nights\./);
	await bots.close();
});

test("inside a stretch every request starts with the whole of the one before, so the provider's cache holds", async () => {
	const { bots, log } = set(({ step }) => step < 3 ? { tool: "recall", input: { query: "train" } } : "done");
	for (const l of ["one", "two", "three"]) await say(bots, l);
	const wires = log.map((a) => sent(a).slice(0, -1));
	assert.equal(wires.length, 12); assert.equal(systems(log).length, 1);
	for (let i = 1; i < wires.length; i++) assert.ok(wires[i]!.startsWith(wires[i - 1]!), `request ${i}`);
	await bots.close();
});

test("without any pause a stretch still ends when it is full: no request grows with the length of the conversation", async () => {
	const { bots, log, clock } = set(({ line }) => `${line.slice(0, 20)} ${"and so on ".repeat(800)}`, { roomTokens: 10_000 });
	for (let i = 0; i < 30; i++) { await say(bots, `line ${i}: ${"some detail ".repeat(60)}`); clock.now += 60_000; }
	assert.ok(systems(log).length > 3, `${systems(log).length} stretches`);
	const most = Math.max(...log.map((a) => sent(a).length)) / 4;
	assert.ok(most < 10_000 + 2_200 + 3_500, `the biggest request is about ${most} tokens`);
	await bots.close();
});

test("a condition from the first day is still there, word for word, on the twentieth, and what is told stays bounded", async () => {
	const { bots, log, clock } = set(() => "ok"), said = "The budget is 8000 at most, and no overnight flights.";
	await say(bots, said);
	for (let i = 1; i <= 20; i++) { clock.now += DAY; await say(bots, `day ${i}, look at trains`); assert.ok(log.at(-1)!.system.includes(said), `day ${i}`); }
	for (let i = 0; i < 30; i++) { clock.now += 2 * HOUR; await say(bots, `${i} ${"long talk ".repeat(100)}`); }
	assert.ok(log.at(-1)!.system.length < 4_000 + 3 * 2_200 + 1_500);
	assert.ok(!log.at(-1)!.system.includes("overnight"), "with this much talk the oldest falls out; what must last is kept with remember");
	await bots.close();
});

test("a long line is cut where it is retold, and says so", async () => {
	const { bots, log, clock } = set(() => "ok");
	await say(bots, `start ${"x".repeat(5_000)} end`); clock.now += 2 * HOUR; await say(bots, "next");
	assert.match(log.at(-1)!.system, /start x+ \[cut here, recall line 1 has the rest\]/); assert.ok(log.at(-1)!.system.length < 3_500);
	await bots.close();
});

test("the switch happens only between lines: a line that waits over the pause goes on where it was", async () => {
	const { bots, log, clock } = set(({ line, step }) => line.startsWith("Keep") && !step ? { tool: "remember", input: { quote: line, note: "n" } } : "ok");
	const id = bots.say("nest", "Keep this."); const card = await cardOf(bots);
	clock.now += 5 * HOUR; await bots.answer("nest", card, true); await bots.quiet();
	assert.equal(bots.turn(id)!.state, "done"); assert.equal(systems(log).length, 1);
	await bots.close();
});

test("the chat reads as one conversation over all stretches, and in pages", async () => {
	const { bots, clock } = set(({ line }) => `re ${line}`);
	for (let i = 1; i <= 7; i++) { await say(bots, `line ${i}`); clock.now += 2 * HOUR; }
	assert.deepEqual(bots.turns("nest").map((t) => t.reply), [1, 2, 3, 4, 5, 6, 7].map((i) => `re line ${i}`));
	assert.deepEqual(bots.turns("nest", { before: 6, limit: 2 }).map((t) => t.said), ["line 4", "line 5"]);
	await bots.close();
});

test("the turn shows the steps, what was said on the way, and only the last words as the reply", async () => {
	const { bots } = set(({ step }) => step === 0 ? { tool: "recall", input: { query: "hotel" } } : step === 1 ? { tool: "remember", input: { quote: "nobody said this." } } : "All done.");
	const turn = await say(bots, "find the hotel");
	assert.deepEqual(turn.steps.map((s) => [s.tool, s.state]), [["recall", "done"], ["remember", "failed"]]);
	assert.equal(turn.reply, "All done."); assert.match(turn.steps[1]!.result!, /^Not kept/);
	await bots.close();
});

test("recall reaches older stretches, and does not find the question itself", async () => {
	const { bots, log, clock } = set(({ line, step }) => line.startsWith("which") && !step ? { tool: "recall", input: { query: "hotel booking code" } } : "noted");
	await say(bots, "The hotel is Nakanoshima, booking code QX7.");
	for (let i = 0; i < 12; i++) { clock.now += 2 * HOUR; await say(bots, `another hotel question ${i}`); }
	await say(bots, "which hotel booking code was it?");
	const found = log.at(-1)!.results[0]!;
	assert.match(found.split("\n")[1]!, /they, 2026-12-23: The hotel is Nakanoshima, booking code QX7\./); assert.ok(!found.includes("which hotel"));
	await bots.close();
});

test("a new day begins a new stretch, however closely the lines follow: what it is told begins with the date", async () => {
	const s = set(() => "ok", { clock: { now: Date.UTC(2026, 11, 23, 22) } }); for (let i = 0; i < 5; i++) { await say(s.bots, `line ${i}`); s.clock.now += 50 * 60_000; }
	assert.match(s.log[2]!.system, /23 December/); assert.equal(s.log[2]!.system, s.log[0]!.system); assert.match(s.log[3]!.system, /24 December/); assert.equal(s.log[4]!.system, s.log[3]!.system); await s.bots.close();
});

test("recall shows the part of a long line that was asked for, and what was said on the way to a step", async () => {
	const s = set(({ line, step }) => /^(door|bakery)/.test(line) && !step ? { tool: "recall", input: { query: line } } : line === "Get bread." && !step ? { tool: "recall", input: { query: "bread" }, says: "The bakery Komugi is open till six." } : "noted", { roomTokens: 1 });
	await say(s.bots, `${"We walked and talked about nothing much. ".repeat(60)}The door code is 4711.`); await say(s.bots, "door code"); assert.match(s.log.at(-1)!.results[0]!, /door code is 4711/); assert.ok(s.log.at(-1)!.results[0]!.length < 1_500);
	await say(s.bots, "Get bread."); await say(s.bots, "bakery hours"); assert.match(s.log.at(-1)!.results[0]!, /you, .*Komugi is open till six/); await s.bots.close();
});

test("a Bot that is given another name and role answers the next line as who it is then, and is still that one after a restart", async () => {
	const { bots, log, home } = set(() => "ok"); await say(bots, "one"); bots.change("nest", { name: "Scout", role: "You find things." }); await say(bots, "two");
	assert.equal(systems(log).length, 2); assert.match(log.at(-1)!.system, /^You are Scout\. You find things\./); assert.match(log.at(-1)!.system, /They: one/); await bots.close();
	const again = set(() => "ok", { home }); assert.deepEqual(again.bots.list().map((b) => b.name), ["Scout"]); await again.bots.close();
});

test("it knows the time also when the talk goes on for hours, and what was sent before stays as it was", async () => {
	const { bots, log, clock } = set(() => "ok"), last = () => textOf((log.at(-1)!.request.messages.at(-1) as { content: unknown }).content);
	await say(bots, "one"); assert.match(log[0]!.system, /23 December 2026 at 09:00/); assert.equal(last(), "one", "it has just been told");
	clock.now += 50 * 60_000; await say(bots, "two"); assert.match(last(), /^two\n\n\(From Oohki: it is .*23 Dec.* 09:50\.\)$/);
	clock.now += 20_000; await say(bots, "three"); assert.equal(last(), "three");
	clock.now += 50 * 60_000; const id = bots.say("nest", "four"); await bots.quiet(); assert.match(last(), /10:40/); assert.equal(bots.turn(id)!.said, "four", "the person's line is theirs alone");
	assert.equal(systems(log).length, 1); for (let i = 1; i < log.length; i++) assert.ok(sent(log[i]!).startsWith(sent(log[i - 1]!).slice(0, -1)), `request ${i}`);
	await bots.close();
});
