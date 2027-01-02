// A goal that uses up its tasks, each of them really done. That takes longer than all the rest about goals, so it has a file of
// its own and runs beside them.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mostFor, mostOf } from "../../src/bot/index.ts";
import { HOUR } from "./scripted.ts";
import { begin, crew, give, plan, type Crew } from "./team.ts";

const last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!;

test("when its tasks are used up it waits for the person, and goes on when they let it", async () => {
	let asked = 0; const c = crew({ next: (_, step) => step ? "round" : give("Builder", `more ${++asked}`) }); c.bots.say("chief", plan([begin(), give("Builder", "first")])); await c.yes(); await c.bots.quiet();
	const team = c.bots.team!; assert.equal(team.tasksFor(1).length, 24); assert.match(last(c).steps[0]!.result!, /has used the 24 tasks that the person agreed to/); assert.equal(team.rests(c.goal()), true);
	assert.equal(team.further(1), true); assert.equal(team.further(1), false, "it goes on already"); await c.bots.quiet(); assert.equal(team.tasksFor(1).length, 48); assert.equal(c.goal().most, 48); await c.bots.close();
});

test("with a time it may take as many for each hour, also when it gets more of it", () => {
	const at = 1_000, most = 24, goal = (hours: number | null) => mostOf({ most, at, until: hours === null ? null : at + hours * HOUR });
	assert.deepEqual([null, 0.5, 1, 2, 72, 96].map(goal), [24, 24, 24, 48, 1728, 2304]); assert.deepEqual([null, 0.5, 72].map((hours) => mostFor({ hours })), [24, 24, 1728], "the card says the same");
});

test("a goal with hours left that has used them up waits too, and the chief is not woken again and again", async () => {
	const first = crew({ next: () => "ok" }); first.bots.say("chief", plan([begin({ hours: 1 })])); await first.yes(); await first.bots.quiet(); await first.bots.close();
	// So that only two are left, beside the three times it went on by itself: to do them all takes as long as the one above.
	const db = new DatabaseSync(path.join(first.home, "oohki.sqlite")); db.prepare("UPDATE goal SET most = 5").run(); db.close();
	let more = true; const c = crew({ home: first.home, clock: first.clock, next: (_, step) => more && !step ? give("Builder", "more") : "round" }), team = c.bots.team!; c.bots.say("chief", plan([give("Builder", "first", { goal: "g1" })])); await c.bots.quiet();
	assert.equal(team.tasksFor(1).length, 2); assert.match(last(c).steps[0]!.result!, /has used the 5 tasks that the person agreed to/); assert.equal(team.rests(c.goal()), true);
	const n = c.bots.turns("chief").length; for (let i = 0; i < 3; i++) { c.bots.look(); await c.bots.quiet(); } assert.equal(c.bots.turns("chief").length, n); assert.match(c.log.at(-1)!.line, /60 minutes left\. Tasks used: 5 of 5\./);
	more = false; assert.equal(team.further(1), true); assert.equal(mostOf(c.goal()), 29, "as many again as one with this time begins with"); await c.bots.quiet(); await c.bots.close();
});
