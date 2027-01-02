// One of several Bots stands still: its task is given to another, it goes on after all, or the time runs out.
import test from "node:test";
import assert from "node:assert/strict";
import { gate, until, type Call } from "./scripted.ts";
import { AWAY, REFUSE, CARD, READY, TWO, MINUTE, set, start, stands, ended, later, told } from "./still.ts";
import { begin, give, plan } from "./team.ts";

test("the chief gives it to another: the first stops, its card is gone, and nobody hears that the person stopped it", async () => {
	for (const why of [REFUSE, CARD]) {
		let round = 0; const c = set({ next: (_, step) => step || round++ ? "seen" : give("Writer", plan([], "The page is there too."), { instead_of: 1 }) }); await start(c, give("Builder", plan([why])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2); await later(c, 6); await ended(c, 3); await c.bots.quiet();
		assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.bot, t.state, t.told]), [["builder", "stopped", true], ["writer", "done", true], ["writer", "done", true]]); assert.match(c.bots.turns("chief")[1]!.steps[0]!.result!, /^Task 1 is taken back from Builder\. Given to Writer as task 3\./); assert.equal(c.bots.turns("builder")[0]!.state, "stopped"); assert.ok(c.bots.turns("builder")[0]!.steps.every((s) => !s.card));
		assert.equal(told(c).length, 2); assert.match(told(c)[1]!, /The page is there too/); assert.doesNotMatch(told(c)[1]!, /stopped by the person/); await c.bots.close();
	}
});

test("what goes on again is not taken back, nor what is somebody else's or has ended", async () => {
	const tries: Call[] = [1, 2, 9].map((n) => give("Writer", "x", { instead_of: n })), { shut, open } = gate(), hold = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "x", isError: false as const }; } }, asks: () => false };
	const c = set({ tools: () => [hold] }); await start(c, give("Builder", plan([{ tool: "hold", input: {} }])), give("Writer", plan([], READY))); await until(() => c.bots.turns("builder")[0]?.steps.length); await ended(c, 2); const id = c.bots.say("chief", plan(tries)); await until(() => c.bots.turn(id)!.state === "done");
	const said = c.bots.turn(id)!.steps.map((s) => [s.state, s.result!]); assert.ok(said.every(([state]) => state === "failed")); assert.match(said[0]![1]!, /Task 1 goes on/); assert.match(said[1]![1]!, /Task 2 has ended/); assert.match(said[2]![1]!, /There is no task 9 that you gave/);
	const other = c.bots.say("writer", plan([give("Builder", "x", { instead_of: 1 })])); await until(() => c.bots.turn(other)!.state === "done"); assert.match(c.bots.turn(other)!.steps[0]!.result!, /There is no task 1 that you gave/); assert.equal(c.bots.team!.task(1)!.state, "open"); open(); await c.bots.quiet(); await c.bots.close();
});

test("a task stands still also when something else keeps its Bot, when what it gave on does, and when work it handed over asks", async () => {
	const c = set(); await start(c); c.bots.say("builder", plan([CARD])); await stands(c); c.bots.say("chief", plan([give("Builder", plan([], "x"), { goal: "g1" }), give("Writer", plan([], READY), { goal: "g1" })])); await ended(c, 2); await later(c, 6); assert.match(told(c)[0]!, /Builder, stands still since [^:]+, 09:00: it waits for the person's yes/); await c.bots.close(10);
	const d = set(); await start(d, give("Writer", plan([], READY)), give("Builder", plan([give("Writer", plan([REFUSE]))]))); await until(() => d.bots.turns("writer").some((t) => t.state === "failed")); await later(d, 6); await until(() => told(d).some((l) => l.includes("Go on with your own task 2")));
	assert.match(told(d).find((l) => l.includes("Go on with your own task 2"))!, /Writer, stands still/, "who gave it is told, and that is Builder"); assert.equal(told(d).length, 1);
	await until(() => d.bots.turns("builder").at(-1)!.state === "done"); await later(d, 6); assert.equal(told(d).length, 2, "it has answered, and nothing goes on: then the chief"); assert.match(told(d)[1]!, /Builder, stands still since [^:]+, \d\d:\d\d: it waits for Writer: it could not go on: [^.]+ cannot be reached\. It says so far:\nseen/); await later(d, 30); assert.equal(told(d).length, 2); await d.bots.close();
	let asks = false; const e = set({ awaits: (line) => e.bots.turns("builder").some((t) => t.id === line), asks: () => asks }); await start(e, give("Builder", plan([], "Handed over.")), give("Writer", plan([], READY))); await ended(e, 2); await later(e, 6); assert.equal(told(e).length, 0, "it is at work"); asks = true; await later(e, 6); assert.match(told(e)[0]!, /Builder, stands still since [^:]+, \d\d:\d\d: it waits for the person's yes\. It says so far:\nHanded over\./); await e.bots.close();
});

test("after a restart it counts anew, and what the chief was told it is not told again", async () => {
	const c = set({ down: AWAY }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2); await later(c, 4); assert.equal(told(c).length, 0); await c.bots.close();
	const d = set({ down: AWAY, home: c.home, clock: { now: c.clock.now + 60 * MINUTE } }); d.bots.start(); await until(() => d.log.length); await stands(d); await later(d, 4); assert.equal(told(d).length, 0, "it was tried again just now"); await later(d, 2); assert.equal(told(d).length, 1); assert.match(told(d)[0]!, /Builder, stands still/); await d.bots.close();
	const e = set({ down: AWAY, home: c.home, clock: { now: d.clock.now } }); e.bots.start(); await until(() => e.log.length); await stands(e); await later(e, 30); assert.equal(told(e).length, 0); await e.bots.close();
});

test("with a time it is the same: the chief hears of it before the card is answered for the person, and of what comes of that after", async () => {
	const c = set(); c.bots.say("chief", plan([begin({ ...TWO, hours: 48 }), give("Builder", plan([CARD], "Without it.")), give("Writer", plan([], READY))])); await c.yes(); await until(() => c.bots.turns("chief")[0]!.state === "done"); await stands(c); await ended(c, 2); await later(c, 6); assert.equal(told(c).length, 1); assert.match(told(c)[0]!, /The text is ready\.[^]*Builder, stands still[^]*You all have until/);
	await later(c, 6); await ended(c, 1); await until(() => told(c).length === 2); assert.match(told(c)[1]!, /Without it\./); assert.equal(c.bots.turns("builder")[0]!.steps[0]!.unanswered, true); await c.bots.close();
});

test("the time of a goal is over while one stands still: that is not waited for either, and the chief ends the goal", async () => {
	for (const [why, minutes] of [[REFUSE, 6], [CARD, 11]] as const) {
		const c = set({ down: AWAY, next: (line, step) => !step && /time is over/i.test(line) ? { tool: "end_goal", input: { goal: "g1", checks: [{ met: false, how: "There is none." }, { met: false, how: "Nobody could." }] } } : "seen" });
		c.bots.say("chief", plan([begin({ ...TWO, hours: 1 })])); await c.yes(); await c.bots.quiet(); c.clock.now += 58 * MINUTE; c.bots.say("chief", plan([give("Builder", plan([why]), { goal: "g1" })])); await stands(c); await until(() => c.bots.turns("chief").at(-1)!.state === "done"); await later(c, minutes - 2); assert.deepEqual([c.goal().state, c.bots.team!.task(1)!.state], ["open", "open"], "it may still be about to go on");
		await until(async () => { await later(c, 3); return c.goal().state === "missed"; }); await c.bots.quiet(); const task = c.bots.team!.task(1)!; assert.equal(task.state, "limit"); assert.match(task.says!, why === CARD ? /time was over.*waits for the person's yes/ : /time was over.*could not go on: .*cannot be reached/); assert.ok(c.bots.turns("builder")[0]!.steps.every((x) => !x.card)); await c.bots.close();
	}
});
