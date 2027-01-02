// A goal that takes the place of another: the person wants something else now. Any other goal goes on beside it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!;
const states = (c: Crew): string[] => c.bots.team!.goals().map((g) => g.state);
/** One goal is under way, with the Builder at work for it. */
const under = async (options: Parameters<typeof crew>[0] = {}): Promise<Crew> => { const c = crew(options); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] }), give("Builder", plan([WAIT]))])); await c.yes(); await until(() => c.bots.turns("builder")[0]?.steps.length && last(c).state === "done"); return c; };

test("a goal that is begun leaves the others open; only the one whose place it takes ends, and not before the yes", async () => {
	const halted: number[] = [], c = await under({ halt: (l) => { halted.push(l); } }), team = c.bots.team!, at = c.bots.turns("builder")[0]!.id;
	c.bots.say("chief", plan([begin({ title: "Beside" })])); await c.yes(); await until(() => last(c).state === "done"); assert.deepEqual(states(c), ["open", "open"]);
	c.bots.say("chief", plan([begin({ title: "Apps", instead_of: "g1" })])); await until(() => last(c).state === "waiting"); assert.deepEqual(states(c), ["open", "open"]); await c.yes("chief", false); await until(() => last(c).state === "done"); assert.deepEqual(states(c), ["open", "open"], "a no changes nothing"); assert.equal(team.task(1)!.state, "open"); assert.equal(halted.length, 0);
	const id = c.bots.say("chief", plan([begin({ title: "Apps", instead_of: "g1" }), give("Writer", "On.")])), before = c.bots.turns("chief").length; await c.yes(); await c.bots.quiet();
	assert.deepEqual(states(c), ["replaced", "open", "open"]); assert.equal(team.task(1)!.state, "stopped"); assert.equal(c.bots.turn(at)!.state, "stopped"); assert.ok(halted.includes(at)); assert.equal(team.task(2)!.goal, 3);
	assert.match(c.bots.turn(id)!.steps[0]!.result!, /Goal g3 is begun[^]*Goal g1 has ended for it, and with it task 1 \(Builder, "[^)]*"\)\. What was made for goal g1 stays in .*goals\/g1, where all who are in on goal g3 can go on with it\./);
	assert.equal(c.bots.turns("chief").slice(before).some((t) => /task 1\b/.test(t.news ?? "")), false, "nobody is told of what was stopped"); await c.bots.close();
});

test("whoever is in on the new one goes on from what was made for the old one, also over two of them", async () => {
	const c = crew(); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await c.yes(); await c.bots.quiet();
	const at = path.join(fs.realpathSync(c.home), "goals/g1/failures.md"), read = { tool: "read_file", input: { path: at } }; fs.writeFileSync(at, "Nobody paid.");
	const shut = await c.say("writer", plan([read])); assert.equal(shut.steps[0]!.state, "failed"); assert.match(shut.steps[0]!.result!, /Oohki's own/);
	c.bots.say("chief", plan([begin({ title: "Second", team: [{ name: "Builder" }], instead_of: "g1" })])); await c.yes(); await c.bots.quiet(); assert.equal((await c.say("writer", plan([read]))).steps[0]!.state, "failed", "not in on it");
	c.bots.say("chief", plan([begin({ title: "Third", team: [{ name: "Writer" }], instead_of: "g2" })])); await c.yes(); await c.bots.quiet(); assert.deepEqual(states(c), ["replaced", "replaced", "open"]); assert.match((await c.say("writer", plan([read]))).steps[0]!.result!, /Nobody paid\./); await c.bots.close();
});

test("a number that is no goal gets no card; one that ended while the card was there is no reason to ask again", async () => {
	const c = await under(), t = c.bots.say("chief", plan([begin({ instead_of: "g7" })])); await until(() => c.bots.turn(t)!.state === "done"); assert.deepEqual([c.bots.turn(t)!.steps[0]!.state, c.bots.turn(t)!.steps[0]!.result], ["failed", "There is no goal g7."]);
	const id = c.bots.say("chief", plan([begin({ title: "Apps", instead_of: "g1" })])); await until(() => last(c).state === "waiting"); c.bots.team!.stop(1); await c.yes(); await c.bots.quiet(); assert.deepEqual(states(c), ["stopped", "open"], "it was the person who stopped it"); assert.match(c.bots.turn(id)!.steps[0]!.result!, /What was made for goal g1 stays in /); assert.doesNotMatch(c.bots.turn(id)!.steps[0]!.result!, /has ended for it/); await c.bots.close();
});

test("a chief that does it in the middle of the old one goes on for the new one, and what the person has just answered is read for that", async () => {
	const halted: number[] = []; let begun = false;
	const c = crew({ halt: (l) => { halted.push(l); }, next: () => begun ? "ok" : (begun = true, begin({ title: "Apps", instead_of: "g1" })) }); c.bots.say("chief", plan([begin(), { tool: "ask_person", input: { question: "Which colour?", meanwhile: "Blue until then." } }, give("Builder", "Make it.")])); await c.yes(); await until(() => last(c).state === "waiting" && last(c).news);
	const report = last(c).id, { card } = last(c).steps[0]!, answer = c.bots.reply(1, plan([give("Writer", "In red.")]))!, yes = c.bots.answer("chief", card!, true); assert.equal(await yes, true); await c.bots.quiet();
	assert.deepEqual(states(c), ["replaced", "open"]); assert.equal(c.bots.turn(report)!.state, "done"); assert.deepEqual(c.bots.team!.tasksFor(2).map((t) => t.title), ["In red."]); assert.ok(halted.includes(report), "what it had handed over for the old one ends"); assert.equal(c.bots.turn(answer)!.id, answer, "the answer is not lost"); await c.bots.close();
});
