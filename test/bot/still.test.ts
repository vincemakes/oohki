// One of several Bots stands still: what the others have done is not held back, and who gave the work can go on without it.
import test from "node:test";
import assert from "node:assert/strict";
import { gate, until } from "./scripted.ts";
import { AWAY, REFUSE, BROKE, CARD, READY, set, start, stands, ended, later, told, held } from "./still.ts";
import { give, plan } from "./team.ts";

test("what one has done reaches the chief when the other cannot go on, with who that is and why; once", async () => {
	const c = set({ down: AWAY }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2);
	await later(c, 4); assert.equal(told(c).length, 0, "it may be over in a moment"); await later(c, 2); assert.equal(told(c).length, 1);
	assert.match(told(c)[0]!, /Task 2, [^]+ you gave to Writer, is done\. It says:\nThe text is ready\./); assert.match(told(c)[0]!, /Task 1, [^]+ you gave to Builder, stands still since [^:]+, 09:00: it could not go on: its model service cannot be reached\./); assert.match(told(c)[0]!, /instead_of/); assert.doesNotMatch(told(c)[0]!, /which way to take/); assert.doesNotMatch(told(c)[0]!, /sk-secret/, "what a service says may hold a key");
	await later(c, 60); c.bots.retry("builder"); await until(() => c.bots.turns("builder")[0]!.state === "failed"); await later(c, 60); assert.equal(told(c).length, 1); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.state, t.told]), [["open", false], ["done", true]]); await c.bots.close();
});

test("what only the person can change is told at once, also while others are at work, and the chief finds another way without asking which", async () => {
	const { open, HOLD, tools } = held(), c = set({ tools, next: (line, step) => /which way to take/.test(line) && !step ? give("Writer", plan([], "The page is there."), { instead_of: 1 }) : "seen" }); await start(c, give("Builder", plan([BROKE])), give("Writer", plan([HOLD], READY)));
	await until(() => told(c).length === 1); assert.match(told(c)[0]!, /Task 1, [^]+ you gave to Builder, stands still since [^:]+, 09:00: it could not go on: its model service has no credit left, and only the person can change that\./); assert.doesNotMatch(told(c)[0]!, /Task 2/, "the other is at work, and is told of when it has ended"); assert.match(told(c)[0]!, /do not ask the person which way to take: give the task to another now with instead_of, or do it yourself/);
	await until(() => c.bots.team!.task(3)); assert.equal(c.bots.team!.task(1)!.state, "stopped"); open(); await ended(c, 3); await c.bots.quiet(); assert.equal(told(c).filter((l) => l.includes(READY)).length, 1); assert.ok(told(c).slice(1).every((l) => !/Builder, stands still/.test(l))); assert.ok(c.bots.team!.tasksFor(1).every((t) => t.told)); await c.bots.close();
});

test("the chief that left it as it is hears of it once more with the rest, and never again", async () => {
	const { open, HOLD, tools } = held(), c = set({ tools, down: true }); await start(c, give("Builder", plan([BROKE])), give("Writer", plan([HOLD], READY))); await until(() => told(c).length === 1); await later(c, 60); c.bots.retry("builder"); await until(() => c.bots.turns("builder")[0]!.state === "failed"); await later(c, 60); assert.equal(told(c).length, 1);
	open(); await ended(c, 2); await until(() => told(c).length === 2); assert.match(told(c)[1]!, /The text is ready\.[^]*Builder, stands still/); await later(c, 60); assert.equal(told(c).length, 2); await c.bots.close();
});

test("who gave it on is told first, and the chief when that one found no way", async () => {
	const c = set(); await start(c, give("Builder", plan([give("Writer", plan([BROKE]))]))); await until(() => told(c).length === 2); assert.match(told(c)[0]!, /Writer, stands still[^]*Go on with your own task 1/); assert.match(told(c)[1]!, /Builder, stands still since [^:]+, 09:00: it waits for Writer: it could not go on: [^.]+ no credit left/); await later(c, 60); assert.equal(told(c).length, 2); await c.bots.close();
});

test("a card that is not answered is the same; when it is, the chief is told what came of that and of nothing twice", async () => {
	const c = set(); await start(c, give("Builder", plan([CARD], "The page is there.")), give("Writer", plan([], READY))); await stands(c); await ended(c, 2); await later(c, 6); assert.equal(told(c).length, 1); assert.match(told(c)[0]!, /Builder, stands still since [^:]+, 09:00: it waits for the person's yes\./);
	await c.yes("builder"); await c.bots.quiet(); assert.equal(told(c).length, 2); assert.match(told(c)[1]!, /The page is there\./); assert.doesNotMatch(told(c)[1]!, /The text is ready|stands still/); assert.ok(c.bots.team!.tasksFor(1).every((t) => t.told)); await c.bots.close();
});

test("one that only waits for a card has nothing to tell: the person was called already; one that could not go on has", async () => {
	const card = set(); await start(card, give("Builder", plan([CARD]))); await stands(card); await later(card, 30); assert.equal(told(card).length, 0); await card.bots.close(10);
	const c = set(); await start(c, give("Builder", plan([REFUSE]))); await stands(c); await later(c, 6); await later(c, 6); assert.equal(told(c).length, 1); assert.match(told(c)[0]!, /Builder, stands still/); await c.bots.close();
});

test("as long as one of them is at work the chief is not told, and not asked for nothing", async () => {
	const { shut, open } = gate(), hold = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "x", isError: false as const }; } }, asks: () => false };
	const c = set({ tools: () => [hold] }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([{ tool: "hold", input: {} }], READY))); await stands(c); await until(() => c.bots.turns("writer")[0]?.steps.length); await later(c, 60); assert.equal(told(c).length, 0);
	open(); await ended(c, 2); await later(c, 6); assert.equal(told(c).length, 1); await c.bots.close();
});
