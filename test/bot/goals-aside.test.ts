// Several goals stand side by side: one that the person has left for something else asks for nothing, and each can be held by itself.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const later = (c: Crew): void => { c.clock.now += 60_000; }, last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!;
const looks = (c: Crew): Call => ({ tool: "write_file", input: { path: path.join(c.bots.team!.folder(1), "a.txt"), content: "x" } });

test("a goal at rest is the person's turn until they turn to something else with who leads it; nothing else changes that", async () => {
	const c = crew({ next: () => "Red or blue?" }), team = c.bots.team!, stands = (id = 1): boolean[] => [team.rests(c.goal(id)), team.isAside(c.goal(id))]; c.bots.say("chief", plan([begin(), give("Builder", "Make it.")])); await c.yes(); await c.bots.quiet(); assert.deepEqual(stands(), [true, false]);
	later(c); await c.say("writer", "hi"); c.bots.look(); assert.deepEqual(stands(), [true, false], "that was said to another"); later(c); c.bots.say("chief", plan([begin({ title: "Letters" }), give("Builder", "Write.", { goal: "g2" })])); await c.yes(); await c.bots.quiet();
	assert.deepEqual(stands(), [true, true], "they have begun something else"); assert.deepEqual(stands(2), [true, false]); later(c); assert.equal(team.further(1), true); assert.deepEqual(stands(), [false, false]); await c.bots.quiet(); assert.deepEqual(stands(), [true, false], "it asks anew"); assert.deepEqual(stands(2), [true, false]); await c.bots.close();
});

test("what its chief is at besides changes nothing about a goal at rest: it goes on calling, or on asking for nothing, and can be let go on", async () => {
	const c = crew({ next: () => "Red or blue?" }), team = c.bots.team!, stands = (): boolean[] => [team.rests(c.goal()), team.isAside(c.goal())], at = async (): Promise<number> => (await until(() => { const t = last(c); return t.steps[0]?.execution ? t : undefined; })).id; c.bots.say("chief", plan([begin(), give("Builder", "Make it.")])); await c.yes(); await c.bots.quiet();
	c.bots.tell("chief", "work 1", plan([WAIT])); let id = await at(); assert.deepEqual(stands(), [true, false], "of its own accord it is at something else"); await c.bots.stop("chief", id); await c.bots.quiet(); assert.deepEqual(stands(), [true, false]);
	later(c); c.bots.say("chief", plan([WAIT])); id = await at(); assert.equal(stands()[1], true, "they have turned to something else"); assert.equal(team.further(1), true); assert.equal(stands()[1], false); assert.equal(team.further(1), false, "once is enough"); await c.bots.stop("chief", id); await c.bots.quiet(); assert.match(last(c).said, /The person lets it go on/); await c.bots.close();
});

test("held, everything for it ends at once and it stays open; nobody is told, the chief knows it, and a task or the person lets it go on", async () => {
	const halted: number[] = [], c = crew({ halt: (line) => { halted.push(line); } }), id = c.bots.say("chief", plan([begin(), give("Builder", plan([give("Writer", plan([WAIT])), WAIT])), give("Builder", "Later.")])); await c.yes(); await until(() => c.bots.turns("writer")[0]?.steps.length && c.bots.turns("builder")[0]?.steps.length === 2 && c.bots.turn(id)!.state === "done");
	const lines = [...c.bots.turns("builder"), ...c.bots.turns("writer")].map((t) => t.id), team = c.bots.team!; assert.equal(team.hold(1), true); assert.equal(team.hold(9), false); await c.bots.quiet(); c.bots.look(); await c.bots.quiet();
	assert.deepEqual([c.goal().state, team.rests(c.goal()), team.isAside(c.goal()), team.tasksFor(1).map((t) => t.state)], ["open", true, true, ["stopped", "stopped", "stopped"]]); assert.equal(c.bots.turns("chief").length, 1, "nobody is told"); assert.deepEqual(new Set(halted), new Set([id, ...lines]));
	later(c); await c.say("chief", "hi"); assert.match(c.log.at(-1)!.system, /It rests: the person had the work on it stopped\. Give nothing more for it until they want it to go on\./); assert.equal(team.isAside(c.goal()), true);
	later(c); await c.say("chief", plan([give("Builder", "On.", { goal: "g1" })])); await c.bots.quiet(); assert.deepEqual([c.goal().paused, team.isAside(c.goal())], [null, false]); assert.equal(team.hold(1), true); assert.equal(team.further(1), true); await c.bots.quiet(); assert.equal(c.goal().paused, null); assert.match(last(c).said, /The person lets it go on/); await c.bots.close();
});

test("one with hours left does not begin again by itself when it is held", async () => {
	const c = crew({ next: () => "seen" }); c.bots.say("chief", plan([begin({ hours: 5 }), give("Builder", plan([WAIT]))])); await c.yes(); await until(() => c.bots.turns("builder")[0]?.steps.length); await until(() => c.bots.turns("chief")[0]!.state === "done");
	assert.equal(c.bots.team!.hold(1), true); await c.bots.quiet(); later(c); c.bots.look(); await c.bots.quiet(); assert.equal(c.bots.turns("chief").length, 1); assert.equal(c.bots.team!.isAside(c.goal()), true); await c.bots.close();
});

test("held while the chief is at a word from before, that word does not have it go on; one said after it does", async () => {
	const c: Crew = crew({ next: () => "Red or blue?" }), team = c.bots.team!; c.bots.say("chief", plan([begin({ team: undefined })])); await c.yes(); await c.bots.quiet(); later(c);
	const id = c.bots.say("chief", plan([looks(c), WAIT])); await until(() => c.bots.turn(id)!.steps.length === 2); later(c); assert.equal(team.hold(1), true); assert.equal(c.bots.turn(id)!.state, "working", "that is not for the goal");
	await c.bots.stop("chief", id); await c.bots.quiet(); assert.notEqual(c.goal().paused, null); const n = c.bots.turns("chief").length; later(c); await c.say("chief", plan([looks(c)])); await c.bots.quiet(); assert.equal(c.goal().paused, null); assert.ok(c.bots.turns("chief").length > n + 1); await c.bots.close();
});
