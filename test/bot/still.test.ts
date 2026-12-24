// One of several Bots stands still: what the others have done is not held back, and who gave the work can go on without it.
import test from "node:test";
import assert from "node:assert/strict";
import { gate, newHome, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, type Crew } from "./team.ts";

const REFUSE: Call = { tool: "refuse", input: {} }, CARD: Call = { tool: "read_file", input: { path: newHome() } }, READY = "The text is ready.", TWO = { team: [{ name: "Builder" }, { name: "Writer" }] }, MINUTE = 60_000;
const set = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ clock: { now: Date.UTC(2026, 11, 24, 9) }, next: () => "seen", ...options });
const start = async (c: Crew, ...calls: Call[]): Promise<void> => { c.bots.say("chief", plan([begin(TWO), ...calls])); await c.yes(); await until(() => c.bots.turns("chief")[0]!.state === "done"); };
const stands = (c: Crew, bot = "builder") => until(() => ["failed", "waiting"].includes(c.bots.turns(bot).at(-1)?.state ?? ""));
const ended = (c: Crew, n: number) => until(() => c.bots.team!.task(n)?.state === "done");
/** So many minutes go by, and what follows from that has been done. */
const later = async (c: Crew, minutes: number): Promise<void> => { c.bots.look(); c.clock.now += minutes * MINUTE; c.bots.look(); await new Promise((r) => setTimeout(r, 60)); await until(() => !["queued", "working"].includes(c.bots.turns("chief").at(-1)!.state)); };
const told = (c: Crew): string[] => c.log.filter((a) => !a.step).map((a) => a.line).filter((l) => l.includes("What the others say below"));

test("what one has done reaches the chief when the other cannot go on, with who that is and why; once", async () => {
	const c = set({ down: true }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2);
	await later(c, 4); assert.equal(told(c).length, 0, "it may be over in a moment"); await later(c, 2); assert.equal(told(c).length, 1);
	assert.match(told(c)[0]!, /Task 2, [^]+ you gave to Writer, is done\. It says:\nThe text is ready\./); assert.match(told(c)[0]!, /Task 1, [^]+ you gave to Builder, stands still since [^:]+, 09:00: it could not go on \(quota\)\./); assert.doesNotMatch(told(c)[0]!, /no credit/, "what a service says may hold a key");
	await later(c, 60); c.bots.retry("builder"); await until(() => c.bots.turns("builder")[0]!.state === "failed"); await later(c, 60); assert.equal(told(c).length, 1); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.state, t.told]), [["open", false], ["done", true]]); await c.bots.close();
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

test("a task stands still also when something else keeps its Bot, when what it gave on does, and when work it handed over asks", async () => {
	const c = set(); await start(c); c.bots.say("builder", plan([CARD])); await stands(c); c.bots.say("chief", plan([give("Builder", plan([], "x"), { goal: 1 }), give("Writer", plan([], READY), { goal: 1 })])); await ended(c, 2); await later(c, 6); assert.match(told(c)[0]!, /Builder, stands still since [^:]+, 09:00: it waits for the person's yes/); await c.bots.close(10);
	const d = set(); await start(d, give("Writer", plan([], READY)), give("Builder", plan([give("Writer", plan([REFUSE]))]))); await until(() => d.bots.turns("writer").some((t) => t.state === "failed")); await later(d, 6); await until(() => told(d).some((l) => l.includes("Go on with your own task 2")));
	assert.match(told(d).find((l) => l.includes("Go on with your own task 2"))!, /Writer, stands still/, "who gave it is told, and that is Builder"); assert.equal(told(d).length, 1);
	await until(() => d.bots.turns("builder").at(-1)!.state === "done"); await later(d, 6); assert.equal(told(d).length, 2, "it has answered, and nothing goes on: then the chief"); assert.match(told(d)[1]!, /Builder, stands still since [^:]+, \d\d:\d\d: it waits for Writer: it could not go on \(quota\)\. It says so far:\nseen/); await later(d, 30); assert.equal(told(d).length, 2); await d.bots.close();
	let asks = false; const e = set({ awaits: (line) => e.bots.turns("builder").some((t) => t.id === line), asks: () => asks }); await start(e, give("Builder", plan([], "Handed over.")), give("Writer", plan([], READY))); await ended(e, 2); await later(e, 6); assert.equal(told(e).length, 0, "it is at work"); asks = true; await later(e, 6); assert.match(told(e)[0]!, /Builder, stands still since [^:]+, \d\d:\d\d: it waits for the person's yes\. It says so far:\nHanded over\./); await e.bots.close();
});

test("after a restart it counts anew, and what the chief was told it is not told again", async () => {
	const c = set({ down: true }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2); await later(c, 4); assert.equal(told(c).length, 0); await c.bots.close();
	const d = set({ down: true, home: c.home, clock: { now: c.clock.now + 60 * MINUTE } }); d.bots.start(); await until(() => d.log.length); await stands(d); await later(d, 4); assert.equal(told(d).length, 0, "it was tried again just now"); await later(d, 2); assert.equal(told(d).length, 1); assert.match(told(d)[0]!, /Builder, stands still/); await d.bots.close();
	const e = set({ down: true, home: c.home, clock: { now: d.clock.now } }); e.bots.start(); await until(() => e.log.length); await stands(e); await later(e, 30); assert.equal(told(e).length, 0); await e.bots.close();
});

test("with a time it is the same: the chief hears of it before the card is answered for the person, and of what comes of that after", async () => {
	const c = set(); c.bots.say("chief", plan([begin({ ...TWO, hours: 48 }), give("Builder", plan([CARD], "Without it.")), give("Writer", plan([], READY))])); await c.yes(); await until(() => c.bots.turns("chief")[0]!.state === "done"); await stands(c); await ended(c, 2); await later(c, 6); assert.equal(told(c).length, 1); assert.match(told(c)[0]!, /The text is ready\.[^]*Builder, stands still[^]*You all have until/);
	await later(c, 6); await ended(c, 1); await until(() => told(c).length === 2); assert.match(told(c)[1]!, /Without it\./); assert.equal(c.bots.turns("builder")[0]!.steps[0]!.unanswered, true); await c.bots.close();
});
