// A goal: the person agrees to it once, then the Bots go on by themselves, up to a bound, until it is reached or ended.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { NoModelError, type BotTool } from "../../src/bot/index.ts";
import { gate, HOUR, scripted, until, type Call } from "./scripted.ts";
import { begin, crew, give, GOAL, plan, WAIT, type Crew } from "./team.ts";

const end = (...checks: object[]): Call => ({ tool: "end_goal", input: { goal: 1, checks } }), MET = { met: true, how: "Looked at it." };
const last = (c: Crew, bot = "chief") => c.bots.turns(bot).at(-1)!;
const folder = (c: Crew): string => path.join(fs.realpathSync(c.home), "goals/1");

test("after one yes they go on by themselves, round after round, until every condition is met", async () => {
	const rounds = [[give("Builder", "Make the page.")], [give("Writer", "Play it."), give("Builder", "Tidy up.")], [end(MET, { ...MET, file: "page.html" })]]; let round = -1;
	const c = crew({ next: (_, step) => { if (!step) round++; return rounds[round]![step] ?? `after round ${round + 1}`; } }), id = c.bots.say("chief", plan([begin(), give("Builder", "Think it over.")], "We begin."));
	await until(() => c.bots.turn(id)!.state === "waiting"); assert.equal(c.bots.team!.goals().length, 0, "nothing is begun before the yes"); assert.equal(fs.existsSync(folder(c)), false);
	fs.mkdirSync(folder(c), { recursive: true }); fs.writeFileSync(path.join(folder(c), "page.html"), "x"); await c.yes(); await c.bots.quiet();
	assert.deepEqual(c.bots.turns("chief").map((t) => t.reply), ["We begin.", "after round 1", "after round 2", "after round 3"]); const g = c.goal(); assert.deepEqual([g.state, g.checks!.map((x) => x.met), g.team], ["done", [true, true], ["builder", "writer"]]);
	assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.bot, t.state]), [["builder", "done"], ["builder", "done"], ["writer", "done"], ["builder", "done"]], "what is given in the lines that follow is for the goal without saying so");
	assert.match(c.bots.turns("chief")[1]!.said, /Goal 1, "Games": A site with small games\.\nIt is reached when: 1\. There is a page 2\. Somebody played it\nIts folder: .*goals\/1\. Tasks used: 1 of 24\./); await c.bots.close();
});

test("a no begins nothing, and what could not be begun is refused without a card", async () => {
	const c = crew(), id = c.bots.say("chief", plan([begin()])); await c.yes("chief", false); await c.bots.quiet(); assert.equal(c.bots.turn(id)!.steps[0]!.state, "refused"); assert.equal(c.bots.team!.goals().length, 0);
	const t = await c.say("chief", plan([begin({ done_when: [] }), begin({ team: [] }), begin({ team: [{ name: "Tester" }] }), begin({ team: [{ name: "Oohki" }] }), begin({ team: [{ name: "Writer" }, { name: "writer" }] }), begin({ what: " " })]));
	assert.deepEqual(t.steps.map((s) => [s.state, s.result!.slice(0, 24)]), [["failed", "Say by what one can tell"], ["failed", "Say who works on it: one"], ["failed", 'There is no Bot "Tester"'], ["failed", "You lead it, so you are "], ["failed", "One of them is named twi"], ["failed", "A goal needs a title, an"]]); await c.bots.close();
});

test("the yes makes the Bots that are named and not there yet; another is made only after a yes of its own", async () => {
	const c = crew(), id = c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }, { name: "Tester", does: "tries things out" }] }), { tool: "hire_bot", input: { name: "Painter", does: "draws", why: "pictures" } }, { tool: "hire_bot", input: { name: "painter", does: "draws" } }, give("Tester", "Try it.")]));
	await until(() => c.bots.turn(id)!.state === "waiting"); assert.equal(c.bots.list().length, 3); await c.yes(); await until(() => c.bots.turn(id)!.steps[1]?.card); assert.deepEqual(c.bots.list().map((b) => b.id), ["chief", "builder", "writer", "tester"]); assert.deepEqual(c.goal().team, ["builder", "tester"]);
	await c.yes(); await c.bots.quiet(); assert.equal(c.bots.list().length, 5); assert.match(c.bots.turn(id)!.steps[2]!.result!, /Painter is there\./); assert.equal(c.bots.turns("tester").length, 1); await c.bots.close();
});

test("only the chief can begin and end goals and find Bots", async () => {
	const c = crew(); await c.say("builder", "hi"); assert.deepEqual(c.log[0]!.request.tools!.map((t) => t.name).filter((n) => /goal|hire|give/.test(n)), ["give_task"]); assert.doesNotMatch(JSON.stringify(c.log[0]!.request.tools), /Number of the goal/); await c.bots.close();
});

test("those who are in on it write in its folder without asking, the others do not see it", async () => {
	const c = crew(), at = folder(c), write = (name: string): Call => ({ tool: "write_file", input: { path: path.join(at, name), content: "x" } }); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] }), give("Builder", plan([write("a.txt"), { tool: "run", input: { command: `echo y > "${at}/b.txt" && cat "${at}/a.txt"` } }]))])); await c.yes(); await c.bots.quiet();
	const [a, b] = c.bots.turns("builder")[0]!.steps; assert.equal(a!.state, "done"); assert.equal(fs.readFileSync(path.join(at, "a.txt"), "utf8"), "x"); if (process.platform === "darwin") { assert.equal(b!.state, "done", b!.result); assert.equal(fs.readFileSync(path.join(at, "b.txt"), "utf8"), "y\n"); }
	assert.equal(c.bots.place("builder", path.join(at, "a.txt")).shown, "Games/a.txt"); const w = await c.say("writer", plan([write("c.txt")])); assert.equal(w.steps[0]!.state, "failed"); assert.match(w.steps[0]!.result!, /Oohki's own/);
	await c.say("chief", plan([give("Writer", plan([write("c.txt")]), { goal: 1 })])); assert.equal(fs.existsSync(path.join(at, "c.txt")), true, "who gets a task for it is in on it"); await c.bots.close();
});

test("it is not ended while somebody is at it, nor without a word on each condition, nor by a file that is not there", async () => {
	const c = crew({ next: (_, step) => [end(MET), end(MET, { met: true, how: " " }), end(MET, { ...MET, file: "nothing.html" }), end(MET, { met: false, how: "Nobody has played it." }), end(MET, MET)][step] ?? "ok" }), id = c.bots.say("chief", plan([begin(), give("Builder", "Make it."), end(MET, MET)])); await c.yes(); await c.bots.quiet();
	assert.match(c.bots.turn(id)!.steps[2]!.result!, /Not ended: you have not heard yet what came of "Make it\." \(Builder\)/); const s = last(c).steps; assert.match(s[0]!.result!, /each of its 2 conditions/); assert.match(s[1]!.result!, /each of its 2 conditions/); assert.match(s[2]!.result!, /no file nothing\.html/); assert.equal(s[3]!.state, "done"); assert.match(s[3]!.result!, /ended without being reached/);
	assert.equal(c.goal().state, "missed", "a condition that is not met is not talked away, nor made good afterwards"); await c.bots.close();
});

test("when its tasks are used up it waits for the person, and goes on when they let it", async () => {
	let asked = 0; const c = crew({ next: (_, step) => step ? "round" : give("Builder", `more ${++asked}`) }); c.bots.say("chief", plan([begin(), give("Builder", "first")])); await c.yes(); await c.bots.quiet();
	const team = c.bots.team!; assert.equal(team.tasksFor(1).length, 24); assert.match(last(c).steps[0]!.result!, /has used the 24 tasks that the person agreed to/); assert.equal(team.rests(c.goal()), true);
	assert.equal(team.further(1), true); assert.equal(team.further(1), false, "it goes on already"); await c.bots.quiet(); assert.equal(team.tasksFor(1).length, 48); assert.equal(c.goal().most, 48); await c.bots.close();
});

test("the chief asks and it rests; the person's answer is an ordinary line, and what it leads to is for the goal again", async () => {
	const c = crew({ next: () => "Red or blue?" }); c.bots.say("chief", plan([begin(), give("Builder", "Make it.")])); await c.yes(); await c.bots.quiet(); const team = c.bots.team!; assert.equal(team.rests(c.goal()), true);
	await c.say("chief", plan([give("Builder", "Blue.", { goal: 1 }), give("Builder", "Red.", { goal: 7 })])); assert.equal(c.bots.team!.tasksFor(1).length, 2); assert.match(last(c).said, /Tasks used: 2 of 24/); assert.match(c.bots.turns("chief").at(-2)!.steps[1]!.result!, /There is no goal 7/); await c.bots.close();
});

test("stopped, everything for it ends at once, nobody is told, and the chief knows when it is next spoken to", async () => {
	const halted: number[] = [], c = crew({ halt: (line) => { halted.push(line); } }), id = c.bots.say("chief", plan([begin(), give("Builder", plan([give("Writer", plan([WAIT])), WAIT])), give("Builder", "Later.")])); await c.yes(); await until(() => c.bots.turns("writer")[0]?.steps.length && c.bots.turns("builder")[0]?.steps.length === 2 && c.bots.turn(id)!.state === "done");
	const lines = [...c.bots.turns("builder"), ...c.bots.turns("writer")].map((t) => t.id), team = c.bots.team!; assert.equal(team.stop(1), true); assert.equal(team.stop(1), false); await c.bots.quiet();
	assert.deepEqual([c.goal().state, team.tasksFor(1).map((t) => t.state)], ["stopped", ["stopped", "stopped", "stopped"]]); assert.deepEqual(c.bots.turns("builder").map((t) => t.state), ["stopped"], "what had not begun is gone"); assert.equal(c.bots.turns("chief").length, 1); assert.deepEqual(new Set(halted), new Set([id, ...lines]));
	c.bots.tell("builder", "work 1", "Stopped too.", lines[0]); assert.equal(c.bots.turns("builder").length, 1, "nor is it told of what was handed over"); await c.say("chief", plan([give("Builder", "On.", { goal: 1 })])); assert.match(c.log.at(-1)!.system, /Goal 1, "Games", was stopped by the person\./); assert.match(last(c).steps[0]!.result!, /Goal 1 was stopped by the person\. Nothing more is done for it/); await c.bots.close();
});

test("Stop reaches the line in which the person has answered, and what was handed over in the line that began it", async () => {
	const halted: number[] = [], away = new Set<number>(), c = crew({ next: () => "Red or blue?", halt: (l) => { halted.push(l); }, awaits: (l) => away.has(l) }), first = c.bots.say("chief", plan([begin()])), team = c.bots.team!; away.add(first); await c.yes(); await c.bots.quiet(); assert.equal(team.rests(c.goal()), false, "a program is at it");
	away.clear(); c.bots.tell("chief", "work 1", plan([give("Builder", "Go on from there.")]), first); await c.bots.quiet(); assert.equal(team.task(1)!.goal, 1); assert.equal(team.rests(c.goal()), true);
	const answer = c.bots.say("chief", plan([give("Builder", "Blue.", { goal: 1 }), WAIT])); await until(() => c.bots.turn(answer)!.steps[1]?.execution); assert.equal(team.stop(1), true); await c.bots.quiet(); assert.equal(c.bots.turn(answer)!.state, "stopped"); assert.ok(halted.includes(first) && halted.includes(answer));
	const before = c.bots.turns("chief").length; c.bots.tell("chief", "work 2", "Stopped too.", answer); assert.equal(c.bots.turns("chief").length, before); await c.bots.close();
});

test("what is begun in the folder of a goal is done for it, also when the person was only answered; elsewhere it is not", async () => {
	const c = crew({ next: () => "Red or blue?" }), team = c.bots.team!; await c.say("chief", "hi"); c.bots.say("chief", plan([begin()])); await c.yes(); await c.bots.quiet(); const other = await c.say("chief", "x"), answer = await c.say("chief", "Blue.");
	assert.equal(team.wanted(other.id, c.home), true); assert.equal(team.wanted(answer.id, path.join(team.folder(1), "site")), true); assert.equal(team.stop(1), true); assert.deepEqual([other.id, answer.id].map((l) => team.wanted(l, c.home)), [true, false]); await c.bots.close();
});

test("a task that could not go on is not done after Stop either, nor is the one behind it", async () => {
	let off = true; const c = crew({ connect: (b) => { if (off && b.id === "builder") throw new NoModelError(); return { model: "scripted", adapter: scripted(({ line, step }) => line.startsWith("do:") ? (JSON.parse(/^do: (.*)$/m.exec(line)![1]!) as Call[])[step] ?? "ok" : "Made."), windowTokens: 1_000_000 }; } });
	c.bots.say("chief", plan([begin(), give("Builder", "One."), give("Builder", "Two.")])); await c.yes(); await c.bots.quiet(); assert.deepEqual(c.bots.turns("builder").map((t) => t.state), ["failed", "queued"]);
	c.bots.team!.stop(1); await c.bots.quiet(); off = false; c.bots.reconnected(); await c.bots.quiet(); assert.deepEqual(c.turns("builder"), ["task 1: stopped"]); await c.bots.close();
});

test("a goal is not ended while a report on it lies unread", async () => {
	const held = gate(), hold: BotTool = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await held.shut; return { content: "x", isError: false }; } }, asks: () => false }, end = { tool: "end_goal", input: { goal: 1, checks: [{ met: true, how: "Seen." }, { met: true, how: "Seen." }] } };
	const c = crew({ tools: () => [hold], next: (_, step) => step ? "Then not." : { ...end, input: { goal: 1, checks: [{ met: false, how: "Broken." }, { met: false, how: "Broken." }] } } }); c.bots.say("chief", plan([begin(), give("Builder", plan([], "It is broken."))])); const early = c.bots.post(`@Oohki \n${plan([{ tool: "hold", input: {} }, end])}`)[0]!; await c.yes(); await until(() => c.bots.turns("chief").length === 3); held.open(); await c.bots.quiet();
	assert.match(c.bots.turn(early)!.steps[1]!.result!, /a report on it that you have not read yet/); assert.equal(c.goal().state, "missed"); await c.bots.close();
});

test("a goal begun while another is worked for has its own tasks; one begun for a Bot's task ends that when it is stopped", async () => {
	let round = 0; const c = crew({ next: (_, step) => round++ ? step === 1 ? give("Writer", "for the second") : "ok" : begin({ title: "Second" }) }); c.bots.say("chief", plan([begin(), give("Builder", "for the first")])); await c.yes(); await until(() => c.bots.turns("chief")[1]?.state === "waiting"); await c.yes(); await c.bots.quiet();
	assert.deepEqual([1, 2].map((g) => c.bots.team!.tasksFor(g).map((t) => t.title)), [["for the first"], ["for the second"]]); await c.bots.close();
	const d = crew(); d.bots.say("builder", plan([give("Oohki", plan([begin({ team: [{ name: "Writer" }] }), give("Writer", plan([{ tool: "refuse", input: {} }]))]))])); await d.yes(); await d.bots.quiet(); d.bots.team!.stop(1); await d.bots.quiet(); assert.equal(d.bots.team!.task(1)!.state, "stopped"); assert.equal(d.bots.dismiss("builder"), true); await d.bots.close();
});

test("a chief that begins a new stretch is told what is open and what has ended", async () => {
	const c = crew({ next: () => "Red or blue?" }); c.bots.say("chief", plan([begin(), give("Builder", "Make it.")])); await c.yes(); await c.bots.quiet(); c.clock.now += 2 * HOUR; await c.say("chief", "Good morning."); assert.match(c.log.at(-1)!.system, new RegExp(`Goal 1, "${GOAL.title}": ${GOAL.what}[^]*Nothing goes on for it now: it waits for the person\\.`)); await c.bots.close();
});
