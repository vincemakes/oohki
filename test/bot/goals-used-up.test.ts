// A goal that uses up its tasks, each of them really done. That takes longer than all the rest about goals, so it has a file of
// its own and runs beside them.
import test from "node:test";
import assert from "node:assert/strict";
import { begin, crew, give, plan, type Crew } from "./team.ts";

const last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!;

test("when its tasks are used up it waits for the person, and goes on when they let it", async () => {
	let asked = 0; const c = crew({ next: (_, step) => step ? "round" : give("Builder", `more ${++asked}`) }); c.bots.say("chief", plan([begin(), give("Builder", "first")])); await c.yes(); await c.bots.quiet();
	const team = c.bots.team!; assert.equal(team.tasksFor(1).length, 24); assert.match(last(c).steps[0]!.result!, /has used the 24 tasks that the person agreed to/); assert.equal(team.rests(c.goal()), true);
	assert.equal(team.further(1), true); assert.equal(team.further(1), false, "it goes on already"); await c.bots.quiet(); assert.equal(team.tasksFor(1).length, 48); assert.equal(c.goal().most, 48); await c.bots.close();
});
