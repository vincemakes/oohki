// One of several Bots stands still: how a goal ends all the same, and what is said of why.
import test from "node:test";
import assert from "node:assert/strict";
import { until, type Call } from "./scripted.ts";
import { AWAY, REFUSE, CARD, READY, set, start, stands, ended, later, told } from "./still.ts";
import { crew, give, plan, type Crew } from "./team.ts";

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

const END = (...met: boolean[]): Call => ({ tool: "end_goal", input: { goal: "g1", checks: met.map((m) => ({ met: m, how: "Looked at it." })) } });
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
