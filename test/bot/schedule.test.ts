// What a Bot does at a set time: nothing without a yes, once for each time, once for all that were missed.
import test from "node:test";
import assert from "node:assert/strict";
import { at, dayOf, timesOf, type When } from "../../src/bot/schedule.ts";
import { DAY, HOUR, scripted, until, type Call, type Script } from "./scripted.ts";
import { BUILDER, crew, give, plan, WAIT, type Crew } from "./team.ts";

/** Wednesday, nine in the evening. */
const EVE = Date.UTC(2026, 11, 23, 21), MINUTE = 60_000;
const set = (more: object = {}): Call => ({ tool: "schedule", input: { title: "News", task: "Look for news.", time: "09:00", ...more } });
const one = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ alone: true, bots: [BUILDER], clock: { now: EVE }, ...options });
/** Asked for in a line, and agreed to. */
async function agreed(c: Crew, ...calls: Call[]): Promise<string[]> {
	const id = c.bots.say("builder", plan(calls)); await c.yes("builder"); await c.bots.quiet();
	return c.bots.turn(id)!.steps.map((s) => s.result!);
}
/** Without a card. */
async function free(c: Crew, ...calls: Call[]): Promise<string[]> { const t = await c.say("builder", plan(calls)); assert.deepEqual(t.steps.map((s) => s.agreed), calls.map(() => undefined)); return t.steps.map((s) => s.result!); }
/** With one, which is answered with no. */
async function asked(c: Crew, line: string, bot = "builder"): Promise<void> { const id = c.bots.say(bot, line); await c.yes(bot, false); await c.bots.quiet(); assert.equal(c.bots.turn(id)!.steps.at(-1)!.state, "refused"); }
async function later(c: Crew, ms: number): Promise<void> { c.clock.now += ms; c.bots.times.look(); await c.bots.quiet(); }
const runs = (c: Crew): string[] => c.bots.turns("builder").filter((t) => t.news?.startsWith("time ")).map((t) => `${new Date(t.at).toISOString().slice(5, 16)} ${t.reply || t.state}`);
const heard = (c: Crew): string[] => c.log.filter((a) => a.step === 0 && a.line.includes("(schedule 1, ")).map((a) => a.line);

test("nothing is on a schedule before the yes, nor after a no", async () => {
	const c = one(), id = c.bots.say("builder", plan([set()])), card = await until(() => c.bots.turn(id)!.steps[0]?.card);
	assert.deepEqual(c.bots.times.of("builder"), []); await c.bots.answer("builder", card, false); await c.bots.quiet(); assert.equal(c.bots.turn(id)!.steps[0]!.state, "refused");
	await later(c, DAY); assert.deepEqual(c.bots.times.of("builder"), []); assert.deepEqual(runs(c), []); await c.bots.close();
});

test("after the yes it is done every day at its time, and is told what came of it the last time", async () => {
	const c = one({ alone: true }), [said] = await agreed(c, set({ task: "Look for news.\nsay: Two new things." }));
	assert.match(said!, /^They said yes\. Schedule 1, "News": every day at 09:00\. Next: Thu,? 24 Dec,? 09:00\./);
	await later(c, 12 * HOUR - MINUTE); assert.deepEqual(runs(c), [], "not before its time"); await later(c, MINUTE); assert.deepEqual(runs(c), ["12-24T09:00 Two new things."]); await later(c, MINUTE); assert.equal(runs(c).length, 1, "and once");
	await later(c, DAY); assert.equal(runs(c).length, 2); const [first, second] = heard(c);
	assert.match(first!, /^\(From Oohki, not from the person\.\) It is time for "News" \(schedule 1, every day at 09:00\)/); assert.match(first!, /\n\nLook for news\./); assert.doesNotMatch(first!, /last time/); assert.match(second!, /last time, on 2026-12-24:\nTwo new things\./); await c.bots.close();
});

test("the clock itself brings it, with nobody there", async () => {
	let ahead = EVE - Date.now(); const c = crew({ alone: true, bots: [BUILDER], now: () => Date.now() + ahead });
	await agreed(c, set({ task: "say: By itself." })); ahead = EVE + 12 * HOUR - 300 - Date.now(); c.bots.times.look(); assert.deepEqual(runs(c), []); await until(() => runs(c).some((r) => r.endsWith("By itself."))); await c.bots.close();
});

test("what was slept through is made up for once, and says how many there were", async () => {
	const c = one(); await agreed(c, set()); await later(c, 3 * DAY - 4 * HOUR); assert.equal(runs(c).length, 1); assert.match(heard(c)[0]!, /was due Sat,? 26 Dec,? 09:00.*2 before it were missed/s); assert.equal(c.bots.times.runs(1)[0]!.missed, 2);
	await later(c, MINUTE); assert.equal(runs(c).length, 1); await c.bots.close();
});

test("a missed one is left out when the next is nearer, and that one says so", async () => {
	const c = one(); await agreed(c, set()); await later(c, DAY + 11 * HOUR); assert.deepEqual(runs(c), [], "eight in the morning: yesterday's is not done an hour before today's"); await later(c, HOUR); assert.deepEqual(runs(c), ["12-25T09:00 did: Look for news."]); assert.match(heard(c)[0]!, /1 before it was missed/); await c.bots.close();
});

test("while the last one still goes on there is no second", async () => {
	const c = one(); await agreed(c, set({ task: plan([WAIT], "Waited.") })); c.clock.now += 12 * HOUR; c.bots.times.look(); const line = await until(() => c.bots.turns("builder").find((t) => t.steps[0]?.execution && t.news));
	c.clock.now += DAY; c.bots.times.look(); assert.equal(runs(c).length, 1); await c.bots.stop("builder", line.id); await c.bots.quiet(); c.bots.times.look(); const again = await until(() => c.bots.turns("builder").find((t) => t.id > line.id && t.steps[0]?.execution)); assert.equal(c.bots.times.runs(1).length, 2, "and then it is made up for"); await c.bots.stop("builder", again.id); await c.bots.close();
});

test("one that could not go on does not pile up: at the next time it is that one that is tried, and it can be taken back", async () => {
	const c = one(); await agreed(c, set({ task: plan([{ tool: "refuse", input: {} }]) })); await later(c, 12 * HOUR); assert.deepEqual(runs(c), ["12-24T09:00 failed"]); await later(c, DAY); assert.equal(runs(c).length, 1); assert.equal(c.bots.times.runs(1)[0]!.state, "done", "it was tried again, and went on");
	await later(c, DAY); assert.deepEqual(c.bots.times.runs(1).map((r) => r.state), ["failed", "done"]); assert.equal(c.bots.drop(c.bots.turns("builder").at(-1)!.id), true); assert.equal(runs(c).length, 1); await later(c, DAY); assert.equal(runs(c).length, 2); await c.bots.close();
});

test("once is once, also when it is late; and what has passed is not put to the person", async () => {
	const c = one(); await free(c, set({ date: "2026-12-24", time: "9:00" })); await later(c, 5 * DAY); assert.equal(runs(c).length, 1); assert.match(heard(c)[0]!, /once, on 2026-12-24 at 09:00/); await later(c, DAY); assert.equal(runs(c).length, 1); assert.deepEqual(c.bots.times.of("builder"), []);
	for (const [wrong, why] of [[{ date: "2026-12-24" }, /has passed/], [{ date: "2027-02-30" }, /no such day/], [{ time: "25:00" }, /HH:MM/], [{ time: undefined }, /HH:MM/], [{ date: "2027-01-02", days: ["mon"] }, /not both/], [{ task: " " }, /needs a title and a task/], [{ number: 7 }, /There is no schedule 7/]] as const) {
		const t = await c.say("builder", plan([set(wrong)])); assert.equal(t.steps[0]!.state, "failed"); assert.match(t.steps[0]!.result!, why);
	}
	await c.bots.close();
});

test("with a last day it is one schedule and one yes: it ends by itself, and can be given more days", async () => {
	const c = one(), [said] = await agreed(c, set({ until: "2026-12-26" })); assert.match(said!, /every day at 09:00 until 2026-12-26\. Next: Thu,? 24 Dec/); await later(c, 12 * HOUR); for (let n = 0; n < 5; n++) await later(c, DAY);
	assert.deepEqual(runs(c).map((r) => r.slice(0, 5)), ["12-24", "12-25", "12-26"]); assert.deepEqual(c.bots.times.of("builder"), []);
	const change = (more: object): Call => ({ tool: "schedule", input: { number: 1, ...more } }), [on] = await agreed(c, change({ until: "2027-01-01" })); assert.match(on!, /until 2027-01-01/); await later(c, DAY); assert.equal(runs(c).length, 4);
	await agreed(c, change({ until: "" })); assert.equal(c.bots.times.get(1)!.until, null); await later(c, 9 * DAY); assert.equal(runs(c).length, 5); await agreed(c, change({ until: "2027-02-01" })); await agreed(c, change({ time: "10:00" })); assert.equal(c.bots.times.get(1)!.until, "2027-02-01", "it stays with another time");
	await agreed(c, change({ date: "2027-01-20" })); assert.deepEqual([c.bots.times.get(1)!.date, c.bots.times.get(1)!.until], ["2027-01-20", null]); await agreed(c, change({ until: "2027-01-22" })); assert.deepEqual([c.bots.times.get(1)!.date, c.bots.times.get(1)!.until], [null, "2027-01-22"]); await c.bots.close();
});

test("slept through beyond its last day, it is made up for once; a last day before which nothing comes is not put to the person", async () => {
	const c = one(); await agreed(c, set({ until: "2026-12-26" })); await later(c, 10 * DAY); assert.equal(runs(c).length, 1); assert.match(heard(c)[0]!, /2 before it were missed/); await later(c, DAY); assert.equal(runs(c).length, 1); assert.deepEqual(c.bots.times.of("builder"), []);
	for (const [wrong, why] of [[{ until: "2026-12-26" }, /no such time any more until 2026-12-26: it is/], [{ until: "2027-01-04", days: ["fri"] }, /no such time/], [{ until: "2027-02-30" }, /no such day: 2027-02-30/], [{ date: "2027-01-20", until: "2027-01-22" }, /not both/]] as const) {
		const t = await c.say("builder", plan([set(wrong)])); assert.equal(t.steps[0]!.state, "failed"); assert.match(t.steps[0]!.result!, why);
	}
	await c.bots.close();
});

test("what has passed while it was paused does not go on: it would never come", async () => {
	const c = one(); await free(c, set({ date: "2026-12-24" })); c.bots.times.do("builder", 1, "pause"); assert.equal(c.bots.times.do("builder", 1, "on"), true); c.bots.times.do("builder", 1, "pause"); await later(c, 2 * DAY);
	assert.equal(c.bots.times.do("builder", 1, "on"), false); assert.equal(c.bots.times.get(1)!.state, "paused"); assert.equal(c.bots.times.do("builder", 1, "run"), true, "it can still be done now"); await c.bots.quiet(); assert.equal(runs(c).length, 1); await c.bots.close();
});

test("by words: another time wants a yes and keeps the rest, a pause does not, and to go on does again", async () => {
	const c = one(); await agreed(c, set({ days: ["mon", "tue", "wed", "thu", "fri"] })); const [moved] = await agreed(c, { tool: "schedule", input: { number: 1, time: "10:30" } }); assert.match(moved!, /"News": every weekday at 10:30\. Next: Thu,? 24 Dec,? 10:30/); assert.equal(c.bots.times.of("builder")[0]!.task, "Look for news.");
	const t = await c.say("builder", plan([{ tool: "schedule", input: { number: 1, state: "paused" } }])); assert.equal(t.steps[0]!.agreed, undefined); assert.match(t.steps[0]!.result!, /paused/); await later(c, 2 * DAY); assert.deepEqual(runs(c), []);
	await agreed(c, { tool: "schedule", input: { number: 1, state: "on" } }); await later(c, MINUTE); assert.deepEqual(runs(c), [], "what it missed in the pause is not made up for"); await later(c, 3 * DAY); assert.equal(runs(c).length, 1);
	const shown = await c.say("builder", plan([{ tool: "schedule", input: { number: 1 } }])); assert.equal(shown.steps[0]!.agreed, undefined); assert.match(shown.steps[0]!.result!, /Look for news\.[^]*Its last runs:\n.*28 Dec.*done/);
	await c.say("builder", plan([{ tool: "schedule", input: { number: 1, state: "removed" } }])); assert.deepEqual(c.bots.times.of("builder"), []); await later(c, 3 * DAY); assert.equal(runs(c).length, 1); await c.bots.close();
});

test("a Bot is told of its own schedules, and of none when it has none; one that is let go takes them along", async () => {
	const c = one(); await agreed(c, set()); assert.doesNotMatch(c.log[0]!.system, /[Ss]chedule/); await later(c, DAY); assert.match(c.log.at(-1)!.system, /on a schedule[^\n]*\n1\. "News", every day at 09:00/); assert.equal(c.bots.dismiss("builder").length, 1); await later(c, 3 * DAY); assert.equal(c.bots.times.of("builder").length, 0); await c.bots.close();
});

test("the person can have it done now, pause it and take it off, and the Bot is told right in its next line", async () => {
	const c = one(); await agreed(c, set()); assert.equal(c.bots.times.do("builder", 1, "run"), true); await c.bots.quiet(); assert.equal(runs(c).length, 1); assert.match(heard(c)[0]!, /The person wants it done now/); assert.equal(c.bots.times.do("builder", 1, "pause"), true); await later(c, 2 * DAY); assert.equal(runs(c).length, 1);
	await c.say("builder", "hello"); assert.match(c.log.at(-1)!.system, /1\. "News", every day at 09:00, paused/); assert.equal(c.bots.times.do("builder", 1, "on"), true); await later(c, DAY); assert.equal(runs(c).length, 2); assert.equal(c.bots.times.do("builder", 1, "remove"), true); assert.equal(c.bots.times.do("builder", 1, "run"), false); assert.equal(c.bots.times.do("nobody", 1, "on"), false); await c.bots.close();
});

test("once needs no yes: it says when it comes back, is told that it had set it itself, and the person can take it off", async () => {
	const c = one(), [said] = await free(c, set({ date: "2026-12-26", title: "The post", task: "say: 40 people saw it." })); assert.match(said!, /^It is set\. They were not asked: say in your answer when you come back to it\. Schedule 1, "The post": once, on 2026-12-26 at 09:00/);
	await later(c, 3 * DAY); assert.deepEqual(runs(c).map((r) => r.slice(12)), ["40 people saw it."]); assert.match(heard(c)[0]!, /as you set it yourself\./); assert.equal(c.bots.times.get(1)!.state, "over");
	await free(c, set({ date: "2026-12-30" })); assert.equal(c.bots.times.do("builder", 2, "remove"), true); await later(c, 9 * DAY); assert.equal(runs(c).length, 1); await c.bots.close();
});

test("by itself it sets a few at a time, may move its own, and asks for what comes again", async () => {
	const c = one(); for (const day of [24, 25, 26]) await free(c, set({ date: `2026-12-${day}` })); await asked(c, plan([set({ date: "2026-12-27" })])); await free(c, { tool: "schedule", input: { number: 3, date: "2026-12-28" } }); assert.equal(c.bots.times.get(3)!.date, "2026-12-28");
	await later(c, 12 * HOUR); await free(c, set({ date: "2026-12-29" })); await asked(c, plan([{ tool: "schedule", input: { number: 3, days: ["mon"] } }])); assert.equal(c.bots.times.get(3)!.date, "2026-12-28");
	await agreed(c, { tool: "schedule", input: { number: 3, days: ["mon"] } }); assert.equal(c.bots.times.get(3)!.own, false); await asked(c, plan([{ tool: "schedule", input: { number: 3, date: "2027-01-05" } }])); await c.bots.close();
});

test("what comes of one that it has set itself does not set the next, not by another's hands either", async () => {
	const next = set({ date: "2027-01-20" }), c = crew({ clock: { now: EVE }, next: (line, step) => step || !line.includes("Look at it") ? "ok" : next });
	await c.say("chief", plan([set({ date: "2026-12-24", task: plan([next]) })])); c.clock.now += 12 * HOUR; c.bots.times.look(); await c.yes("chief", false); await c.bots.quiet(); assert.equal(c.bots.times.of("chief").length, 0);
	await c.say("chief", plan([set({ date: "2026-12-25", task: plan([give("builder", "Look at it")]) })])); c.clock.now += DAY; c.bots.times.look(); await c.yes("chief", false); await c.bots.quiet(); assert.deepEqual(c.bots.times.of("chief"), []);
	await c.say("chief", plan([set({ date: "2026-12-26", task: plan([{ tool: "schedule", input: { number: 3, date: "2027-01-20" } }]) })])); c.clock.now += DAY; c.bots.times.look(); await c.yes("chief", false); await c.bots.quiet(); assert.equal(c.bots.times.get(3)!.state, "over", "nor does it move itself on");
	const t = await c.say("chief", plan([give("builder", "Look at it")])); assert.equal(t.state, "done"); assert.equal(c.bots.times.of("chief").length, 1, "in work of the person's it may"); await c.bots.close();
});

test("in work for another Bot it asks also for once: its answer is not for the person", async () => {
	const c = crew({ clock: { now: EVE } }); c.bots.say("chief", plan([give("builder", plan([set({ date: "2027-01-20" })]))])); await c.yes("builder", false); await c.bots.quiet(); assert.deepEqual(c.bots.times.of("builder"), []); await c.bots.close();
});

test("an address in what it has set itself is not one that the person gave; in what they agreed to it is, on its last day too", async () => {
	const read = { tool: "read_page", input: { url: "https://news.example/today?of=9" } }, script: Script = ({ line, step }) => step ? "ok" : line === "Once." ? set({ task: `Read ${read.input.url}`, date: "2026-12-24" }) : line === "Twice." ? set({ task: `Read ${read.input.url}`, until: "2026-12-25" }) : line.includes("It is time for") ? read : "ok";
	const c = one({ hosts: { "news.example": "127.0.0.1:1" }, connect: () => ({ model: "scripted", adapter: scripted(script), windowTokens: 1_000_000 }) });
	await c.say("builder", "Once."); c.clock.now += 12 * HOUR; c.bots.times.look(); await c.yes("builder", false); await c.bots.quiet(); assert.equal(c.bots.turns("builder").at(-1)!.steps[0]!.state, "refused");
	c.bots.say("builder", "Twice."); await c.yes("builder"); await c.bots.quiet(); await later(c, DAY); assert.equal(c.bots.times.get(2)!.state, "over"); assert.equal(c.bots.turns("builder").at(-1)!.steps[0]!.agreed, undefined); await c.bots.close();
});

test("a run that has nothing to tell says so in one word", async () => {
	const c = one(); await agreed(c, set({ task: "say: NOTHING_NEW" })); await later(c, 12 * HOUR); assert.deepEqual(c.bots.times.runs(1).map((r) => r.quiet), [true]); await later(c, DAY); assert.doesNotMatch(heard(c)[1]!, /last time/, "nothing is not a result"); await c.bots.close();
});

test("an address that the Bot found for a task, and the person agreed to with it, is read without asking again", async () => {
	const read = { tool: "read_page", input: { url: "https://news.example/today?of=9" } }, script: Script = ({ line, step }) => step ? "ok" : line === "Every morning, please." ? set({ task: `Read ${read.input.url}` }) : line === "Read it." || line.includes("It is time for") ? read : "ok";
	const c = one({ hosts: { "news.example": "127.0.0.1:1" }, connect: () => ({ model: "scripted", adapter: scripted(script), windowTokens: 1_000_000 }) });
	c.bots.say("builder", "Read it."); await c.yes("builder", false); await c.bots.quiet(); c.bots.say("builder", "Every morning, please."); await c.yes("builder"); await c.bots.quiet();
	c.clock.now += 12 * HOUR; c.bots.times.look(); const step = await until(() => runs(c).length === 1 ? c.bots.turns("builder").at(-1)!.steps.find((s) => s.state !== "running") : undefined);
	assert.equal(step.tool, "read_page"); assert.notEqual(step.state, "waiting", "nobody is there to say yes"); await c.bots.quiet(); assert.equal(c.bots.turns("builder").at(-1)!.steps[0]!.agreed, undefined); await c.bots.close();
});

test("its words are not in the way of what is looked for", async () => {
	const c = one(); await agreed(c, set({ task: "Look for zebras.\nsay: None today." })); await later(c, 12 * HOUR); await later(c, DAY); const t = await c.say("builder", plan([{ tool: "recall", input: { query: "zebras" } }])); assert.doesNotMatch(t.steps[0]!.result!, /Oohki, 2026-12-2[45]: .*zebras/); await c.bots.close();
});

test("the days of the week, and the days on which the clock is moved", () => {
	const some = (w: Partial<When>, from: number, zone: string, n: number): string[] => { const out: string[] = []; for (const x of timesOf({ time: "02:30", days: [], date: null, until: null, every: null, ...w }, from, zone)) { out.push(new Date(x).toISOString().slice(0, 16)); if (out.length === n) break; } return out; };
	assert.deepEqual(some({ time: "09:00", days: ["mon", "fri"] }, EVE, "UTC", 3), ["2026-12-25T09:00", "2026-12-28T09:00", "2027-01-01T09:00"]); assert.deepEqual(some({ time: "09:00" }, EVE, "Asia/Shanghai", 2), ["2026-12-24T01:00", "2026-12-25T01:00"]);
	assert.deepEqual(some({}, Date.UTC(2026, 2, 28, 0), "Europe/Berlin", 3), ["2026-03-28T01:30", "2026-03-29T01:30", "2026-03-30T00:30"], "02:30 is not there on the 29th: 03:30"); assert.deepEqual(some({}, Date.UTC(2026, 9, 24, 12), "Europe/Berlin", 2), ["2026-10-25T00:30", "2026-10-26T01:30"], "it is there twice: the first");
	assert.deepEqual(some({}, Date.UTC(2026, 2, 7, 12), "America/New_York", 2), ["2026-03-08T07:30", "2026-03-09T06:30"]); assert.deepEqual(some({ time: "23:59" }, Date.UTC(2026, 11, 31, 12), "Pacific/Kiritimati", 1), ["2027-01-01T09:59"]); assert.equal(at("2026-12-24", "09:00", "Asia/Kolkata"), Date.UTC(2026, 11, 24, 3, 30)); assert.equal(dayOf("2026-12-24"), "thu");
});
