// A goal that waits for a day, or for a change: it goes on by itself then, and until then it is not the person's turn.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canBox } from "../../src/bot/index.ts";
import { DAY, HOUR, newHome, until, type Call } from "./scripted.ts";
import { begin, BUILDER, CHIEF, crew, give, plan, WRITER, type Crew } from "./team.ts";

/** The clock of the tests begins on Wednesday, 23 Dec, at nine. */
const MONDAY = "2026-12-28", set = (more: object = {}): Call => ({ tool: "schedule", input: { title: "The numbers", task: "Look at the numbers.", date: MONDAY, time: "09:00", ...more } });
const news = (c: Crew, bot = "chief"): string[] => c.bots.turns(bot).map((t) => (t.news ?? "person").replace(/^(time \d+|goal \d+ [a-z]+|tasks) .*/, "$1"));
const stands = (c: Crew, id = 1): unknown[] => { const team = c.bots.team!, g = c.goal(id); return [team.rests(g), team.isAside(g), team.comes(g)?.title]; };
const file = (c: Crew, name = "a.txt", goal = 1): Call => ({ tool: "write_file", input: { path: path.join(c.bots.team!.folder(goal), name), content: "x" } });
const later = async (c: Crew, ms: number): Promise<void> => { c.clock.now += ms; c.bots.look(); c.bots.times.look(); await c.bots.quiet(); };
/** Begun, and in the same answer something is set for it. */
const starts = async (c: Crew, call = begin({ team: undefined }), ...more: Call[]): Promise<void> => { c.bots.say("chief", plan([call, ...more])); await c.yes(); await c.bots.quiet(); };
const end = (goal = "g1"): Call => ({ tool: "end_goal", input: { goal, checks: [{ met: true, how: "Looked." }, { met: false, how: "Looked." }] } });
const card = (c: Crew) => c.bots.turns("chief").flatMap((t) => t.steps).find((s) => s.card);

test("with a day set for it a goal is not the person's turn; on that day it goes on, and after the last one it is", async () => {
	const c = crew({ next: () => "Nothing to do before Monday." }); await starts(c, begin({ team: undefined }), set({ task: `Look.\n${plan([])}` }));
	assert.equal(card(c), undefined, "it needs no yes"); assert.match(c.bots.turns("chief")[0]!.steps[1]!.result!, /^It is set\. .* Schedule 1, "The numbers": once, on 2026-12-28 at 09:00, for goal g1\./); assert.deepEqual(news(c), ["person", "goal 1 alone"]); assert.deepEqual(stands(c), [false, false, "The numbers"]); assert.equal(c.bots.team!.comes(c.goal())!.at, Date.parse(`${MONDAY}T09:00:00Z`));
	c.clock.now += 2 * HOUR; await c.say("chief", "hi"); const told = c.log.at(-1)!.system; assert.match(told, /\n1\. "The numbers", once, on 2026-12-28 at 09:00, for goal g1\. Next: Mon,? 28 Dec,? 09:00\./); assert.doesNotMatch(told, /Nothing goes on for it now/); assert.deepEqual(stands(c), [false, false, "The numbers"], "also when they have spoken of something else");
	await later(c, 5 * DAY - 3 * HOUR); assert.equal(news(c).length, 3); await later(c, HOUR); assert.deepEqual(news(c).slice(3), ["time 1"]); assert.match(c.log.at(-1)!.line, /It is time for "The numbers" \(schedule 1, .*\), as you set it yourself\. It is for goal g1, "Games"\./); assert.deepEqual(stands(c), [true, false, undefined], "it has only said something"); await c.bots.close();
});

test("what it does on that day is for the goal, and it goes on from there", async () => {
	let n = 0; const c: Crew = crew({ next: () => ++n < 2 ? "Until Monday." : "Red or blue?" }); await starts(c, begin({ team: undefined }), { ...set(), input: { ...set().input, task: plan([give("Builder", "Count them.")], "On it.") } }); await later(c, 5 * DAY);
	assert.deepEqual(news(c), ["person", "goal 1 alone", "time 1", "tasks"]); assert.equal(c.bots.team!.tasksFor(1).length, 1, "the task counts for it"); assert.deepEqual(c.goal().team, ["builder"]); assert.deepEqual(stands(c), [true, false, undefined]); await c.bots.close();
});

test("where it finds nothing new, all stays as it was, and a goal with hours left is asked once and not three times what there is to do", async () => {
	const c = crew({ next: () => "Nothing before that." }); c.bots.say("chief", plan([begin({ hours: 160 }), set({ days: ["mon", "tue", "wed", "thu", "fri", "sat", "sun"], date: undefined, task: "Look.\nsay: NOTHING_NEW" })])); await c.yes(); await c.yes(); await c.bots.quiet(); assert.deepEqual(news(c), ["person", "goal 1 alone"]);
	assert.deepEqual(stands(c), [false, false, "The numbers"]); await later(c, DAY); await later(c, DAY); assert.deepEqual(news(c), ["person", "goal 1 alone", "time 1", "time 1"]); assert.deepEqual(stands(c), [false, false, "The numbers"]); assert.match(c.log.at(-1)!.line, /refused after ten minutes when they do not answer/);
	await later(c, 5 * DAY); assert.ok(news(c).includes("goal 1 over")); assert.deepEqual(stands(c), [true, false, undefined], "its time is over"); await c.bots.close();
});

test("a day belongs to what the chief is at, or to the goal that it names; others have none to name", async () => {
	const c = crew({ next: () => "Red or blue?" }), step = async (call: Call, bot = "chief") => (await c.say(bot, plan([call]))).steps[0]!; await starts(c, begin()); assert.match((await step(set())).result!, /09:00\. Next/, "said beside it"); assert.deepEqual(stands(c), [true, false, undefined]);
	assert.match((await step(set({ number: 1, title: undefined, goal: "g1" }))).result!, /, for goal g1\. Next/); assert.deepEqual(stands(c), [false, false, "The numbers"]); assert.match((await step(set({ number: 1, title: undefined, time: "10:00" }))).result!, /at 10:00, for goal g1\./, "it stays with it"); assert.doesNotMatch((await step(set({ number: 1, title: undefined, goal: "none" }))).result!, /for goal/); assert.deepEqual(stands(c), [true, false, undefined]);
	assert.deepEqual([(await step(set({ goal: "g7" }))).state, (await step(set({ goal: "g7" }))).result], ["failed", "There is no open goal g7 of yours."]); assert.equal((await step(set({ goal: "g1" }), "builder")).state, "failed"); await c.bots.close();
});

test("at rest its days rest too, and what was missed is made up once when it goes on; ended by the person, they go with it", async () => {
	const c = crew({ next: () => "Red or blue?" }), team = c.bots.team!; await starts(c, begin(), set()); assert.equal(team.hold(1), true); assert.deepEqual(stands(c), [true, true, undefined]); await later(c, 6 * DAY); assert.deepEqual(news(c), ["person"], "it rests");
	assert.equal(team.further(1), true); await c.bots.quiet(); assert.deepEqual(news(c).slice(1).sort(), ["goal 1 on", "time 1"]); assert.match(c.log.find((a) => a.line.includes("(schedule 1"))!.line, /or its goal rested/); assert.deepEqual(stands(c), [true, false, undefined]);
	await c.say("chief", plan([set({ date: "2027-01-08", goal: "g1" }), set({ title: "Dentist", date: "2027-01-08" })])); assert.deepEqual(stands(c), [false, false, "The numbers"]); assert.equal(team.stop(1), true); assert.deepEqual(c.bots.times.of("chief").map((s) => s.title), ["Dentist"], "the other was for nothing"); assert.equal(c.bots.times.get(2)!.state, "removed"); await c.bots.close();
});

test("one that the chief ends leaves its days, and says which; then they are for nothing", async () => {
	const c = crew({ next: () => "seen" }); await starts(c, begin(), set()); const ended = await c.say("chief", plan([end()])); assert.match(ended.steps[0]!.result!, /What was set for it stays: Schedule 1, "The numbers": once, on 2026-12-28 at 09:00\. Next: .* Take off what is not wanted any more\./);
	await later(c, 5 * DAY); assert.equal(news(c).at(-1), "time 1"); assert.doesNotMatch(c.log.at(-1)!.line, /It is for goal/); assert.equal(c.goal().state, "missed"); await c.bots.close();
});

test("its days go along when it is handed to another team", async () => {
	const c = crew({ next: () => "seen", bots: [CHIEF, BUILDER, WRITER, { id: "juno", name: "Juno", role: "You help.", team: "juno" }] }); await starts(c, begin(), set()); const t = await c.say("chief", `Give it to Juno's team.\n${plan([give("Juno", "Go on with it.", { goal: "g1" })])}`); assert.equal(t.steps[0]!.state, "done", t.steps[0]!.result);
	assert.deepEqual([c.bots.times.of("chief").length, c.bots.times.of("juno").map((s) => s.title)], [0, ["The numbers"]]); assert.match(c.log.find((a) => a.line.includes("hands this over to you"))!.line, /Set for it: Schedule 1/); await later(c, 5 * DAY); assert.ok(news(c, "juno").includes("time 1")); assert.ok(!news(c).includes("time 1")); await c.bots.close();
});

test("looking out for a change it waits for that, and goes on when it comes; while the command does not work it is the person's turn", { skip: canBox ? false : "commands are held on macOS only" }, async () => {
	const c = crew({ next: () => "Nothing until it is there.", web: () => true }), open = fs.realpathSync(newHome()), look = async (): Promise<void> => { const now = c.clock.now += HOUR; c.bots.times.look(); await until(() => c.bots.times.get(1)!.upto === now); await c.bots.quiet(); };
	fs.writeFileSync(path.join(c.home, "bots/chief/opened.json"), JSON.stringify([open])); await starts(c, begin({ team: undefined })); fs.writeFileSync(path.join(open, "sales"), "3"); const id = c.bots.say("chief", plan([file(c), { tool: "schedule", input: { title: "Sales", task: "Say it.", watch: `cat "${path.join(open, "sales")}"`, goal: "g1" } }])); await c.yes(); await c.bots.quiet(); assert.match(c.bots.turn(id)!.steps[1]!.result!, /, for goal g1\./);
	assert.deepEqual(stands(c), [false, false, "Sales"]); assert.equal(c.bots.team!.comes(c.goal())!.at, undefined); const n = news(c).length; await look(); assert.equal(news(c).length, n); fs.writeFileSync(path.join(open, "sales"), "4"); await look(); assert.equal(news(c).at(-1), "time 1"); assert.match(c.log.at(-1)!.line, /Something has changed for "Sales" .* It is for goal g1, "Games"\./);
	assert.deepEqual(stands(c), [false, false, "Sales"], "it looks further"); await c.bots.close();
});

test("slept through while Oohki was closed, it is done once and for the goal", async () => {
	const first = crew({ next: () => "Until Monday." }); await starts(first, begin({ team: undefined }), set()); await first.bots.close(); const c = crew({ home: first.home, clock: first.clock, next: () => "seen" }); c.clock.now += 5 * DAY; c.bots.start(); await c.bots.quiet(); assert.equal(news(c).filter((x) => x === "time 1").length, 1); assert.match(c.log.find((a) => a.line.includes("(schedule 1"))!.line, /It is for goal g1/); await c.bots.close();
});
