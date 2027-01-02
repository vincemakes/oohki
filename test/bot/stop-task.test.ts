// "Stop" is said to the chief, once: it ends what the others are at, and nobody goes on until the person wants it.
import test from "node:test";
import assert from "node:assert/strict";
import { HOUR, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const stop = (...what: string[]): Call => ({ tool: "stop_task", input: { what: what.length ? what : ["all"] } }), waits = (name: string): Call => give(name, plan([WAIT]));
const states = (c: Crew): string[] => [1, 2, 3].flatMap((n) => c.bots.team!.task(n)?.state ?? []);
/** Builder and Writer are both at work for a goal. */
async function busy(options: Parameters<typeof crew>[0] = {}, more: object = {}): Promise<Crew> {
	const c = crew(options); c.bots.say("chief", plan([begin(more), waits("Builder"), waits("Writer")])); await c.yes();
	await until(() => ["builder", "writer"].every((b) => c.bots.turns(b)[0]?.steps[0]?.execution)); await until(() => c.bots.turns("chief")[0]!.state === "done"); return c;
}
const steps = (c: Crew, n = 1): string[] => c.bots.turns("chief")[n]!.steps.map((s) => s.result!);

test("said once, everything ends at once in the middle of a step; the goal stays, and the chief is not told to go on", async () => {
	const c = await busy(), n = c.log.length; await c.say("chief", plan([stop()], "All stopped."));
	assert.deepEqual(states(c), ["stopped", "stopped"]); assert.deepEqual(["builder", "writer"].map((b) => c.bots.turns(b).map((t) => t.state)), [["stopped"], ["stopped"]]);
	assert.match(steps(c)[0]!, /^Stopped: task 1 \(Builder, "[^)]+\), task 2 \(Writer, "[^)]+\)\. What has been made is in the folders\. Goal g1 stays open and rests until the person wants it to go on\.$/);
	assert.deepEqual([c.goal().state, c.goal().paused !== null, c.bots.turns("chief").length], ["open", true, 2]); assert.equal(c.log.length, n + 2, "nobody was asked anything more"); await c.bots.close();
});

test("one that is named ends, the rest goes on, and its goal with it", async () => {
	const c = await busy(); await c.bots.say("chief", plan([stop("1", "task 9"), stop("Task 9")])); await until(() => c.bots.turns("chief")[1]?.state === "done"); assert.deepEqual(states(c), ["stopped", "open"]); assert.equal(c.goal().paused !== null, false);
	assert.match(steps(c)[0]!, /^Stopped: task 1 \(Builder, .*Not under way any more: task 9\.$/); assert.match(steps(c)[1]!, /^Nothing is stopped: task 9 is not under way\. Under way: task 2 \(Writer, /); await c.bots.stop("writer", c.bots.turns("writer")[0]!.id); await c.bots.quiet();
	assert.equal(c.goal().paused !== null, true, "stopped by hand, and nothing is left"); assert.match(c.bots.turns("chief").at(-1)!.said, /stopped by the person\.[^]*It rests: the person had the work on it stopped\./); assert.doesNotMatch(c.bots.turns("chief").at(-1)!.said, /Go on by yourself/); await c.bots.close();
});

test("a goal with hours left is not taken up again by itself; what the person then wants done is, and so is one day more", async () => {
	const c = await busy({ next: () => "Seen." }, { hours: 5 }); await c.say("chief", plan([stop()])); const n = c.bots.turns("chief").length;
	for (let i = 0; i < 2; i++) { c.clock.now += HOUR; c.bots.look(); await c.bots.quiet(); } assert.equal(c.bots.turns("chief").length, n);
	const line = c.bots.say("chief", plan([give("Builder", "Go on.", { goal: "g1" })])); await until(() => c.bots.turn(line)!.state === "done"); assert.equal(c.goal().paused !== null, false); await c.bots.quiet(); assert.ok(c.bots.turns("chief").length > n + 1, "it is told how that went");
	await c.bots.close();
});

test("after the time is over it is told once to end the goal, also when all was stopped", async () => {
	const c = await busy({ next: () => "It stands like this." }, { hours: 2 }); await c.say("chief", plan([stop()])); assert.equal(c.goal().paused !== null, true); c.clock.now += 3 * HOUR; c.bots.look(); await c.bots.quiet();
	assert.equal(c.bots.turns("chief").filter((t) => /Its time is over/.test(t.said)).length, 1); await c.bots.close();
});

test("a report that had come in and was not read yet does not set the work going again: it is read in the answer", async () => {
	const c = crew(); c.bots.say("chief", plan([begin(), give("Builder", plan([], "The page is there.")), waits("Writer")])); await c.yes(); await until(() => c.bots.turns("writer")[0]?.steps[0]?.execution);
	// The chief is asked something, and Builder is done meanwhile.
	c.bots.say("chief", plan([WAIT])); await until(() => c.bots.turns("chief").at(-1)!.steps.length); const word = c.bots.say("chief", plan([stop()])); await c.bots.stop("chief", c.bots.turns("chief").at(-2)!.id); await c.bots.quiet();
	assert.equal(c.bots.turn(word)!.state, "done"); assert.equal(c.goal().paused !== null, true); assert.equal(states(c).includes("open"), false); await c.bots.close();
});

test("what the person asked another Bot directly is theirs to stop, and is named; what was handed over ends too", async () => {
	const ended: number[] = [], c = crew({ works: (bot) => bot === "chief" && !ended.length ? [{ id: 4, title: "Tidy up", line: undefined, stop: () => ended.push(4) }] : [] }); c.bots.say("writer", plan([WAIT])); await until(() => c.bots.turns("writer")[0]!.steps[0]?.execution);
	await c.bots.say("chief", plan([stop(), stop()])); await until(() => c.bots.turns("chief")[0]!.state === "done"); assert.deepEqual(ended, [4]); assert.equal(c.bots.turns("writer")[0]!.state, "working");
	assert.match(steps(c, 0)[0]!, /^Stopped: work 4 \("Tidy up"\)\..* Still at work on what the person asked of them directly: Writer\. They stop that themselves\.$/); assert.match(steps(c, 0)[1]!, /^Nothing was under way\./); await c.bots.stop("writer", c.bots.turns("writer")[0]!.id); await c.bots.quiet(); await c.bots.close();
});

test("what is to be stopped is said: nothing named stops nothing, and what is under way is told", async () => {
	const c = await busy(); await c.bots.say("chief", plan([{ tool: "stop_task", input: { what: [] } }, stop("all")])); await until(() => c.bots.turns("chief")[1]?.state === "done"); assert.match(steps(c)[0]!, /^Nothing is stopped: say what, or all\. Under way: task 1 \(Builder, [^)]+\), task 2 \(Writer, [^)]+\)\.$/);
	assert.match(steps(c)[1]!, /^Stopped: task 1 .*, task 2 /); await c.bots.close();
});

test("only a chief has it, and it asks nobody", async () => {
	const c = await busy(); await c.say("chief", plan([stop()])); await c.say("builder", "hi"); assert.equal(c.log.at(-1)!.request.tools!.some((t) => t.name === "stop_task"), false); assert.equal(c.bots.turns("chief")[1]!.steps.some((s) => s.card), false); await c.bots.close();
});
