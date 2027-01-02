// A goal that the chief reaches by itself: nobody else is needed for it to go on until it is reached.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { HOUR, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const ALONE = begin({ team: undefined }), news = (c: Crew): (string | undefined)[] => c.bots.turns("chief").map((t) => t.news?.replace(/\d+$/, "n"));
const end = (...met: boolean[]): Call => ({ tool: "end_goal", input: { goal: "g1", checks: met.map((m) => ({ met: m, how: "Looked." })) } });
/** Something is done for it: in its folder. */
const piece = (c: Crew, n: number): Call => ({ tool: "write_file", input: { path: path.join(c.bots.team!.folder(1), `${n}.txt`), content: "x" } });
const starts = async (c: Crew, call = ALONE): Promise<void> => { c.bots.say("chief", plan([call])); await c.yes(); await c.bots.quiet(); };

test("it is begun with nobody named, goes on piece by piece, and ends when it is reached", async () => {
	const says: string[] = []; let n = 0; const c: Crew = crew({ next: (line, step) => { if (!step) { says.push(line); n++; } return step ? "One more is there." : n < 4 ? piece(c, n) : end(true, true); } }); await starts(c);
	assert.deepEqual(news(c), [undefined, "goal 1 alone n", "goal 1 alone n", "goal 1 alone n", "goal 1 alone n"]); assert.equal(c.goal().state, "done"); assert.deepEqual(c.goal().team, []);
	assert.match(c.bots.turns("chief")[0]!.steps[0]!.result!, /^They said yes\. Goal g1 is begun, and you work on it alone\. .*It may take 24 tasks\.\nGo on by yourself\. Do the next piece of it/s); assert.match(says[2]!, /Tasks used: 2 of 24\.\nGo on by yourself\. Do the next piece/); assert.doesNotMatch(says[2]!, /The person is away|there is time left/); await c.bots.close();
});

test("after an answer in which it did nothing it is the person's turn; what they say and it does for the goal has it go on, and nothing else does", async () => {
	let n = 0; const c: Crew = crew({ next: (_, step) => !step && n++ % 2 === 0 ? piece(c, n) : "Red or blue?" }); await starts(c); assert.deepEqual(news(c), [undefined, "goal 1 alone n", "goal 1 alone n"]); assert.equal(c.bots.team!.rests(c.goal()), true);
	c.bots.look(); await c.bots.quiet(); assert.equal(news(c).length, 3, "it is not woken again and again"); await c.say("chief", plan([{ tool: "write_file", input: { path: "shopping.txt", content: "Milk" } }], "Noted.")); assert.equal(news(c).length, 4, "that was for something else");
	await c.say("chief", plan([piece(c, 9)], "Red it is.")); await c.bots.quiet(); assert.deepEqual(news(c).slice(4), [undefined, "goal 1 alone n", "goal 1 alone n"]); assert.equal(c.bots.team!.further(1), true); await c.bots.quiet(); assert.deepEqual(news(c).slice(7), ["goal 1 on n", "goal 1 alone n"]); await c.bots.close();
});

test("its own pieces count, and when they are used up it waits until the person lets it go on", async () => {
	const first = crew({ next: () => "ok" }); await starts(first); await first.bots.close(); const db = new DatabaseSync(path.join(first.home, "oohki.sqlite")); db.prepare("UPDATE goal SET most = 3").run(); db.close();
	let more = true; const c: Crew = crew({ home: first.home, clock: first.clock, next: (_, step) => more && !step ? piece(c, 1) : "ok" }), team = c.bots.team!, used = team.used(c.goal()); assert.equal(used, 1);
	assert.equal(team.further(1), true); await c.bots.quiet(); assert.equal(team.used(c.goal()), 3); assert.equal(team.rests(c.goal()), true); assert.equal(team.isLast(c.goal(), c.bots.turns("chief").at(-1)!.id), true);
	more = false; assert.equal(team.further(1), true); assert.equal(c.goal().most, 27); await c.bots.quiet(); await c.bots.close();
});

test("stopped, by hand or by a word, it is not taken up again by itself", async () => {
	const c: Crew = crew({ next: () => WAIT }); c.bots.say("chief", plan([ALONE])); await c.yes(); const at = async (n: number): Promise<number> => (await until(() => c.bots.turns("chief")[n]?.steps[0]?.execution ? c.bots.turns("chief")[n] : undefined)).id;
	await c.bots.stop("chief", await at(1)); await c.bots.quiet(); c.bots.look(); await c.bots.quiet(); assert.equal(news(c).length, 2); assert.equal(c.bots.team!.rests(c.goal()), true);
	await c.say("chief", plan([piece(c, 1), { tool: "stop_task", input: { what: ["all"] } }], "All stopped.")); assert.equal(c.goal().paused !== null, true); assert.equal(news(c).length, 3);
	// They want it after all.
	c.clock.now += 1_000; c.bots.say("chief", plan([piece(c, 2)])); await at(4); assert.equal(c.goal().paused !== null, false); await c.bots.stop("chief", c.bots.turns("chief")[4]!.id); await c.bots.quiet(); await c.bots.close();
});

test("with a time it goes on as any other until that is over; and whoever it gives a part to is in on it", async () => {
	const c: Crew = crew({ next: (line, step) => /time is over/.test(line) && !step ? end(true, false) : "ok" }); await starts(c, begin({ team: [{ name: "Oohki" }], hours: 2 })); assert.deepEqual(c.goal().team, [], "naming itself is naming nobody else"); assert.equal(news(c).length, 4, "three answers in which it did nothing"); c.clock.now += 3 * HOUR; c.bots.look(); await c.bots.quiet(); assert.equal(c.goal().state, "missed"); await c.bots.close();
	const d = crew({ next: () => "ok" }); await d.bots.say("chief", plan([ALONE, give("Builder", "A part of it.")])); await d.yes(); await d.bots.quiet(); assert.deepEqual(d.goal().team, ["builder"]); assert.ok(d.bots.team!.shared("builder").some((s) => s.dir === d.bots.team!.folder(1))); assert.match(d.log.at(-1)!.line, /Give the next tasks with give_task/); await d.bots.close();
});
