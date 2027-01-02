// A goal with a time: until then they go on by themselves, whatever stands in the way, and nobody has to be there.
import test from "node:test";
import assert from "node:assert/strict";
import { HOUR, newHome, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, type Crew } from "./team.ts";

/** The site is made up, and no test asks the network for it. */
const NOWHERE = { "games.example": "127.0.0.1:1" };
const MINUTE = 60_000, last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!, news = (c: Crew): (string | undefined)[] => c.bots.turns("chief").map((t) => t.news);
const end = (...met: boolean[]): Call => ({ tool: "end_goal", input: { goal: "g1", checks: met.map((m) => ({ met: m, how: "Looked." })) } });
/** Its reports and what Oohki says to it are answered by `next`. */
const days = (next: (line: string, step: number) => string | Call | Promise<string | Call>, more: object = {}): Crew => crew({ next, ...more });
const starts = async (c: Crew, more: object = {}, calls: readonly Call[] = [give("Builder", "Make it.")]): Promise<void> => { c.bots.say("chief", plan([begin({ hours: 72, ...more }), ...calls])); await c.yes(); await c.bots.quiet(); };

test("it may take more tasks for each hour that it has, and when its time is over nothing more is given", async () => {
	const c = days((line, step) => !/time is over/i.test(line) ? "round" : [give("Builder", "One more"), end(true, false)][step] ?? "over"), { now } = c.clock, stop = c.bots.watch(() => { if (c.bots.turns("chief")[0]!.state === "done") c.clock.now = now + 73 * HOUR; });
	await starts(c, {}, Array.from({ length: 30 }, (_, n) => give("Builder", `Part ${n}`))); stop(); const g = c.goal(); assert.equal(g.until, now + 72 * HOUR); assert.equal(g.state, "missed"); assert.equal(c.bots.team!.tasksFor(1).length, 30, "more than the 24 that a goal without a time may take, and none after its time");
	assert.ok(c.bots.turns("chief").flatMap((t) => t.steps).some((s) => s.tool === "give_task" && s.state === "failed" && /time for goal g1 is over/.test(s.result!))); await c.bots.close();
});

test("the time must be one, and so must the sites", async () => {
	const c = crew(), t = await c.say("chief", plan([begin({ hours: 0 }), begin({ hours: 1000 }), begin({ hours: 0.001 }), begin({ sites: ["localhost"] }), begin({ sites: ["not a site"] })]));
	assert.deepEqual(t.steps.map((s) => s.state), ["failed", "failed", "failed", "failed", "failed"]); assert.match(t.steps[0]!.result!, /more than 0, and 168 at most/); assert.match(t.steps[3]!.result!, /localhost/); await c.bots.close();
});

test("half an hour is a time too, and ends as any other", async () => {
	const c = days(() => "ok"); await starts(c, { hours: 0.5 }, []); assert.equal(c.goal().until! - c.clock.now, HOUR / 2); assert.equal(c.bots.team!.rests(c.goal()), true); assert.ok(c.log.some((a) => /: 30 minutes left\./.test(a.line)));
	c.clock.now += HOUR / 2; c.bots.look(); await c.bots.quiet(); assert.ok(c.log.some((a) => /Its time is over/.test(a.line))); await c.bots.close();
});

test("when nothing goes on for it, the chief is told so and goes on; after three answers in which it did nothing the person is asked", async () => {
	const says: string[] = []; const c = days((line, step) => { if (!step) says.push(line); return says.length === 2 && !step ? give("Writer", "Look at it.") : "Red or blue?"; }); await starts(c);
	assert.deepEqual(news(c).map((x) => x?.replace(/\d+/g, "n")), [undefined, "tasks n n", "goal n alone n", "tasks n n", "goal n alone n", "goal n alone n", "goal n alone n"]);
	assert.match(says[1]!, /Nothing goes on for it.*do not wait for an answer/s); assert.match(says[1]!, /You all have until Sat 26 Dec, 09:00: 72 hours left\./); assert.equal(c.bots.team!.rests(c.goal()), true); c.bots.look(); await c.bots.quiet(); assert.equal(news(c).length, 7, "it is not woken again and again");
	assert.equal(c.bots.team!.further(1), true); await c.bots.quiet(); assert.equal(news(c).length, 11, "their word begins the count anew"); await c.bots.close();
});

test("stopped by the person, the chief is not told to go on", async () => {
	const c = days(() => ({ tool: "wait", input: {} })); c.bots.say("chief", plan([begin({ hours: 5 }), give("Builder", "Make it.")])); await c.yes(); await until(() => last(c).steps.length && last(c).news); await c.bots.stop("chief", last(c).id); await c.bots.quiet();
	const n = news(c).length; c.bots.look(); await c.bots.quiet(); assert.equal(news(c).length, n); assert.equal(c.bots.team!.rests(c.goal()), true); await c.bots.close();
});

test("when its time is over, what had not begun is not begun, and the chief is told once to end it", async () => {
	const c = days((_, step) => step ? "ok" : "It stands like this."), wait: Call = { tool: "wait", input: {} }; c.bots.say("chief", plan([begin({ hours: 2 }), give("Builder", plan([wait])), give("Builder", "Later."), give("Builder", "Much later.")])); await c.yes();
	await until(() => c.bots.team!.tasksFor(1).length === 3 && c.bots.turns("chief")[0]!.state === "done"); const at = await until(() => c.bots.turns("builder").find((t) => t.steps.length)); c.clock.now += 2 * HOUR; c.bots.look(); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.state, t.says]), [["open", null], ["limit", "Its time was over before it had begun."], ["limit", "Its time was over before it had begun."]]);
	await c.bots.stop("builder", at.id); await c.bots.quiet(); assert.match(last(c).said, /Its time is over/); const n = news(c).length; assert.equal(news(c).filter((x) => /over/.test(x ?? "")).length, 1); c.bots.look(); await c.bots.quiet(); assert.equal(news(c).length, n); assert.equal(c.bots.team!.rests(c.goal()), true);
	assert.equal(c.bots.team!.further(1), true, "one day more"); assert.equal(c.goal().until, c.clock.now + 24 * HOUR); await c.bots.close();
});

test("what could not go on is tried again by itself, at the time that is said or later each time; without a time it waits for the person", async () => {
	let fails = 3, again: number | undefined; const c = days((_, step) => step ? "I wait." : end(true, fails < 0), { trouble: (bot: string) => bot === "builder" && fails-- > 0 ? { code: "limit", message: "Used up.", ...(again === undefined ? {} : { again }) } : undefined });
	const problem = () => c.bots.turns("builder")[0]!.problem; c.bots.say("chief", plan([begin({ hours: 72 }), give("Builder", "Make it.")])); await c.yes(); await c.bots.quiet();
	assert.deepEqual([problem()!.code, problem()!.again! - c.clock.now], ["limit", 15 * MINUTE]); c.clock.now += 14 * MINUTE; c.bots.look(); await c.bots.quiet(); assert.equal(fails, 2, "not before its time");
	again = c.clock.now + 5 * HOUR; c.clock.now += MINUTE; c.bots.look(); await c.bots.quiet(); assert.equal(problem()!.again, again + MINUTE, "the time that was said, and a minute"); assert.equal(problem()!.tries, 2);
	const told = c.bots.turns("chief").find((t) => /stands still/.test(t.said) || t.steps.some((s) => /can still come/.test(s.result ?? ""))); assert.match(told!.steps[0]!.result!, /Not ended, [^:]+: Builder is tried again by itself, \w+ \d+ Dec, \d\d:\d\d\./); assert.equal(c.goal().state, "open", "what is not met may still come of it"); assert.ok(c.log.some((x) => /limit\. It is tried again by itself: /.test(x.line)));
	again = undefined; c.clock.now += 6 * HOUR; c.bots.look(); await c.bots.quiet(); assert.equal(problem()!.again! - c.clock.now, HOUR); c.clock.now += HOUR; c.bots.look(); await c.bots.quiet(); assert.equal(c.goal().state, "done"); await c.bots.close();
});

test("a card that nobody answers for ten minutes is answered with that, and the Bot goes on; without a time it stays", async () => {
	for (const hours of [undefined, 9]) {
		const c = days((_, step) => step ? "There it is." : end(true, true)); c.bots.say("chief", plan([begin(hours ? { hours } : {}), give("Builder", plan([{ tool: "read_page", input: { url: "https://made-up.example/x" } }], "Without it."))])); await c.yes(); const card = () => c.bots.turns("builder")[0]?.steps[0]; await until(() => card()?.card);
		c.bots.look(); await new Promise((r) => setTimeout(r, 20)); c.clock.now += 9 * MINUTE; c.bots.look(); await new Promise((r) => setTimeout(r, 20)); assert.equal(card()!.state, "waiting"); c.clock.now += 2 * MINUTE; c.bots.look();
		if (!hours) { await new Promise((r) => setTimeout(r, 50)); assert.equal(card()!.state, "waiting"); await c.bots.close(); continue; }
		await c.bots.quiet(); assert.deepEqual([card()!.state, card()!.unanswered], ["refused", true]); assert.match(card()!.result!, /did not answer/); assert.equal(c.bots.turns("builder")[0]!.reply, "Without it."); assert.equal(c.goal().state, "done"); await c.bots.close();
	}
});

test("the sites that were agreed to are open to its Bots, also for what the person asks them by themselves, and to no other", async () => {
	const c = days(() => "ok", { hosts: NOWHERE }), read: Call = { tool: "read_page", input: { url: "https://games.example/top" } }; c.bots.say("chief", plan([begin({ hours: 1, sites: ["https://games.example/", "registry.npmjs.org"] }), give("Builder", plan([read]))])); await c.yes(); await c.bots.quiet();
	assert.deepEqual(c.goal().sites, ["games.example", "registry.npmjs.org"]); assert.notEqual(c.bots.turns("builder")[0]!.steps[0]!.state, "waiting"); assert.equal(c.bots.turns("builder")[0]!.steps[0]!.agreed, undefined);
	// The person speaks to one of them, and that one gives something on: neither says that it is for the goal.
	await c.say("builder", plan([read, give("Writer", plan([read]))])); assert.deepEqual([c.bots.team!.tasksFor(1).length, last(c, "writer").steps[0]!.state, last(c, "writer").steps[0]!.agreed], [1, "failed", undefined], "and they need not");
	c.bots.create({ id: "nobody", name: "Nobody", role: "You wait." }); c.bots.say("chief", plan([give("Nobody", plan([read]))])); await until(() => c.bots.turns("nobody").at(-1)?.state === "waiting"); await c.bots.close();
	// They are shut with the goal, also for the line that ended it.
	const d = days((_, step) => [read, end(true, true), read][step] ?? "ok", { hosts: NOWHERE }); d.bots.say("chief", plan([begin({ hours: 1, sites: ["games.example"] }), give("Builder", "Make it.")])); await d.yes(); await until(() => last(d).state === "waiting");
	assert.deepEqual([d.goal().state, last(d).steps.map((x) => x.state)], ["done", ["failed", "done", "waiting"]]); await d.bots.close();
});

test("all of it is still there after a restart", async () => {
	const home = newHome(), a = days(() => "ok", { home }); a.bots.say("chief", plan([begin({ hours: 3, sites: ["games.example"] }), give("Builder", plan([{ tool: "wait", input: {} }]))])); await a.yes(); await until(() => a.bots.turns("builder")[0]?.steps.length); const { until: to } = a.goal(); await a.bots.close();
	const b = days(() => "ok", { home, clock: a.clock }); assert.deepEqual([b.goal().until, b.goal().sites], [to, ["games.example"]]); await b.bots.close();
});
