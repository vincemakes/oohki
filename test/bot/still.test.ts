// One of several Bots stands still: what the others have done is not held back, and who gave the work can go on without it.
import test from "node:test";
import assert from "node:assert/strict";
import { gate, newHome, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, type Crew } from "./team.ts";

/** Its service cannot be reached, which may be over in a moment; or there is no money left for it, which is not. */
const AWAY = { code: "network" }, REFUSE: Call = { tool: "refuse", input: AWAY }, BROKE: Call = { tool: "refuse", input: {} }, CARD: Call = { tool: "read_file", input: { path: newHome() } }, READY = "The text is ready.", TWO = { team: [{ name: "Builder" }, { name: "Writer" }] }, MINUTE = 60_000;
const set = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ clock: { now: Date.UTC(2026, 11, 24, 9) }, next: () => "seen", ...options });
const start = async (c: Crew, ...calls: Call[]): Promise<void> => { c.bots.say("chief", plan([begin(TWO), ...calls])); await c.yes(); await until(() => c.bots.turns("chief")[0]!.state === "done"); };
const stands = (c: Crew, bot = "builder") => until(() => ["failed", "waiting"].includes(c.bots.turns(bot).at(-1)?.state ?? ""));
const ended = (c: Crew, n: number) => until(() => c.bots.team!.task(n)?.state === "done");
/** So many minutes go by, and what follows from that has been done. */
const later = async (c: Crew, minutes: number): Promise<void> => { c.bots.look(); c.clock.now += minutes * MINUTE; c.bots.look(); await new Promise((r) => setTimeout(r, 60)); await until(() => !["queued", "working"].includes(c.bots.turns("chief").at(-1)!.state)); };
const told = (c: Crew): string[] => c.log.filter((a) => !a.step).map((a) => a.line).filter((l) => l.includes("What the others say below"));

test("what one has done reaches the chief when the other cannot go on, with who that is and why; once", async () => {
	const c = set({ down: AWAY }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2);
	await later(c, 4); assert.equal(told(c).length, 0, "it may be over in a moment"); await later(c, 2); assert.equal(told(c).length, 1);
	assert.match(told(c)[0]!, /Task 2, [^]+ you gave to Writer, is done\. It says:\nThe text is ready\./); assert.match(told(c)[0]!, /Task 1, [^]+ you gave to Builder, stands still since [^:]+, 09:00: it could not go on: its model service cannot be reached\./); assert.match(told(c)[0]!, /instead_of/); assert.doesNotMatch(told(c)[0]!, /which way to take/); assert.doesNotMatch(told(c)[0]!, /sk-secret/, "what a service says may hold a key");
	await later(c, 60); c.bots.retry("builder"); await until(() => c.bots.turns("builder")[0]!.state === "failed"); await later(c, 60); assert.equal(told(c).length, 1); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.state, t.told]), [["open", false], ["done", true]]); await c.bots.close();
});

/** A step that lasts until the gate is open. */
const held = () => { const { shut, open } = gate(); return { open, HOLD: { tool: "hold", input: {} } as Call, tools: () => [{ tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "x", isError: false as const }; } }, asks: () => false }] }; };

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
	const c = set(); await start(c); c.bots.say("builder", plan([CARD])); await stands(c); c.bots.say("chief", plan([give("Builder", plan([], "x"), { goal: 1 }), give("Writer", plan([], READY), { goal: 1 })])); await ended(c, 2); await later(c, 6); assert.match(told(c)[0]!, /Builder, stands still since [^:]+, 09:00: it waits for the person's yes/); await c.bots.close(10);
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
		const c = set({ down: AWAY, next: (line, step) => !step && /time is over/i.test(line) ? { tool: "end_goal", input: { goal: 1, checks: [{ met: false, how: "There is none." }, { met: false, how: "Nobody could." }] } } : "seen" });
		c.bots.say("chief", plan([begin({ ...TWO, hours: 1 })])); await c.yes(); await c.bots.quiet(); c.clock.now += 58 * MINUTE; c.bots.say("chief", plan([give("Builder", plan([why]), { goal: 1 })])); await stands(c); await until(() => c.bots.turns("chief").at(-1)!.state === "done"); await later(c, minutes - 2); assert.deepEqual([c.goal().state, c.bots.team!.task(1)!.state], ["open", "open"], "it may still be about to go on");
		await until(async () => { await later(c, 3); return c.goal().state === "missed"; }); await c.bots.quiet(); const task = c.bots.team!.task(1)!; assert.equal(task.state, "limit"); assert.match(task.says!, why === CARD ? /time was over.*waits for the person's yes/ : /time was over.*could not go on: .*cannot be reached/); assert.ok(c.bots.turns("builder")[0]!.steps.every((x) => !x.card)); await c.bots.close();
	}
});

test("why one stands still is said in words, whatever number its service has for it, and not in the words of the service", async () => {
	const why = async (how: Record<string, unknown>, options: Parameters<typeof crew>[0] = {}): Promise<string> => { const c = set({ down: AWAY, ...options }); await start(c, give("Builder", plan([{ tool: "refuse", input: how }])), give("Writer", plan([], READY))); await until(() => c.bots.turns("builder")[0]?.state === "failed"); await ended(c, 2); await later(c, 6); const text = told(c)[0]!; await c.bots.close(); assert.doesNotMatch(text, /sk-secret|Insufficient/); assert.match(text, /Standing still: task 1, Builder on /); assert.doesNotMatch(text, /Under way:(?:(?!Standing still:).)*Builder on /, "the other may still be at work, but not this one"); return /it could not go on: ([^.]+)\./.exec(text)![1]!; };
	const PAID = "its model service has no credit left, and only the person can change that", said = (message: string) => Object.assign({ retryable: false }, { message });
	// One after another: eight teams at once are too many for a busy computer.
	for (const [how, words, trouble] of [
		[{ code: "unknown", status: 402, ...said("402 Insufficient Balance") }, PAID], [{ code: "rate_limit", status: 429, ...said("You exceeded your current quota") }, PAID], [{ code: "invalid_request", status: 400, ...said("Your credit balance is too low") }, PAID],
		[{ code: "invalid_request", status: 401 }, "its model service refused the key, and only the person can change that"], [{ code: "network" }, "its model service cannot be reached"], [{ code: "unknown" }, "an error (unknown)"],
		[{}, "the program it runs on is not signed in, and only the person can change that", "signed_out"], [{}, "the plan it runs on has reached its limit", "limit"],
	] as [Record<string, unknown>, string, string?][]) assert.equal(await why(how, trouble ? { trouble: (bot) => bot === "builder" ? { code: trouble, message: "sk-secret" } : undefined } : {}), words);
});

const END = (...met: boolean[]): Call => ({ tool: "end_goal", input: { goal: 1, checks: met.map((m) => ({ met: m, how: "Looked at it." })) } });
const last = (c: Crew): string => c.bots.turns("chief").at(-1)!.steps.at(-1)!.result!;

test("all is there but what one could not do: the chief ends the goal, and that task ends with it as not finished", async () => {
	for (const met of [true, false]) {
		const c = set({ down: AWAY, next: (_, step) => step ? "It is there." : END(true, met) }); await start(c, give("Builder", plan([REFUSE])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2);
		c.bots.say("chief", plan([END(true, true)])); await until(() => c.bots.turns("chief").at(-1)!.steps[0]?.result); assert.match(last(c), /not heard yet what came of .+ \(Builder\)/, "it may still go on"); await c.bots.quiet(); assert.equal(c.goal().state, "open");
		await later(c, 6); assert.equal(c.goal().state, met ? "done" : "missed"); assert.match(last(c), /Not finished: .+ \(Builder\), for it could not go on: its model service cannot be reached/); const [mine] = c.bots.team!.tasksFor(1); assert.deepEqual([mine!.state, mine!.told], ["limit", true]); assert.match(mine!.says!, /goal was ended.*cannot be reached/);
		const lines = c.log.length; assert.equal(c.bots.turns("builder")[0]!.state, "stopped"); c.bots.retry("builder"); await later(c, 60); assert.equal(c.log.length, lines, "nobody goes on with it, and nobody is told of it again"); assert.deepEqual(c.bots.team!.goals().map((g) => c.bots.team!.rests(g)), [false]); await c.bots.close();
	}
});

test("when only a card is not answered, the goal does not end unreached: the yes can still come. Reached, it ends, and the card goes", async () => {
	for (const met of [false, true]) {
		const c = set({ next: (_, step) => step ? "ok" : END(true, met) }); await start(c, give("Builder", plan([CARD])), give("Writer", plan([], READY))); await stands(c); await ended(c, 2); await later(c, 6);
		if (met) { assert.equal(c.goal().state, "done"); await until(() => c.bots.turns("builder")[0]!.state === "stopped"); assert.ok(c.bots.turns("builder")[0]!.steps.every((s) => !s.card)); }
		else { assert.equal(c.goal().state, "open"); assert.match(last(c), /Not ended, [^:]+: Builder waits for the person's yes/); assert.equal(c.bots.turns("builder")[0]!.state, "waiting"); }
		await c.bots.close();
	}
});

test("what the one that stands still gave on ends with it", async () => {
	const c = set({ next: (_, step) => step ? "ok" : END(true, true) }); await start(c, give("Writer", plan([], READY)), give("Builder", plan([give("Writer", plan([CARD]))]))); await until(() => c.bots.turns("writer").at(-1)?.state === "waiting" && c.bots.turns("builder")[0]!.state === "done"); await ended(c, 1); await later(c, 6);
	assert.equal(c.goal().state, "done", last(c)); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.state, t.told]), [["done", true], ["limit", true], ["limit", true]]); await until(() => c.bots.turns("writer").at(-1)!.state === "stopped"); await c.bots.quiet(); await c.bots.close();
});
