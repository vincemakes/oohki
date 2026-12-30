// Bots that give each other tasks: what comes back, to whom, how often, and what is refused.
import test from "node:test";
import assert from "node:assert/strict";
import type { BotTool } from "../../src/bot/index.ts";
import { gate, newHome, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT } from "./team.ts";

const result = (t: { readonly steps: readonly { readonly result?: string }[] }, n = 0): string => t.steps[n]!.result!;

test("what is given in one answer is done side by side and told of together, once", async () => {
	const both = gate(); let there = 0, heard = "";
	const c = crew({ next: (line) => { heard = line; return "All done."; }, tools: () => [{ tool: { name: "meet", description: "", parameters: { type: "object", properties: {} }, execute: async () => { if (++there === 2) both.open(); await both.shut; return { content: "met", isError: false }; } }, asks: () => false }] });
	const first = await c.say("chief", plan([give("Builder", plan([{ tool: "meet", input: {} }], "The page is there.")), give("writer", plan([{ tool: "meet", input: {} }], "The text is there."))], "Given."));
	assert.equal(first.reply, "Given."); assert.match(result(first), /^Given to Builder as task 1\./);
	assert.deepEqual(c.turns("chief"), ["person: Given.", `tasks ${first.id} 0: All done.`]); assert.deepEqual(c.turns("builder"), ["task 1: The page is there."]); assert.deepEqual(c.turns("writer"), ["task 2: The text is there."]);
	assert.match(heard, /Task 1, .* which you gave to Builder, is done\. It says:\nThe page is there\./); assert.match(heard, /Task 2, .* to Writer, is done\. It says:\nThe text is there\./); assert.match(heard, /not something the person wants/); await c.bots.close();
});

test("who gets a task sees the task and who gave it, and nothing of the conversation it came from", async () => {
	const c = crew(); await c.say("chief", "My secret is 4711."); await c.say("chief", plan([give("Builder", "Make a page.")]));
	const asked = c.log.find((a) => a.line.includes("Make a page.") && a.line.startsWith("(From Oohki, not from the person.)"))!; assert.match(asked.line, /Oohki, the chief, gives you task 1/); assert.doesNotMatch(asked.system + asked.line, /4711/); assert.match(asked.system, /You work beside the person's other Bots\.[^]*There are: Oohki, the chief; Writer \(writes\)/);
	assert.match(c.log[0]!.system, /You are the chief of the person's Bots\. What is small [^]*\n\nThere are: Builder \(builds\); Writer \(writes\)\./); await c.bots.close();
});

test("a part of a task is given on: the first giver hears only when that has come back and been answered", async () => {
	const c = crew({ next: (line) => line.includes("Go on with your own task") ? "With his text it is done." : "Thanks." }); await c.say("chief", plan([give("Builder", plan([give("Writer", plan([], "Four words."))], "I asked Writer."))]));
	assert.deepEqual(c.turns("builder").map((x) => x.replace(/ \d+ 0/, "")), ["task 1: I asked Writer.", "tasks: With his text it is done."]); assert.equal(c.bots.turns("chief").length, 2); assert.match(c.bots.turns("chief")[1]!.said, /is done\. It says:\nWith his text it is done\./); await c.bots.close();
});

test("not back to who waits for it, not to itself, not to a stranger, not a third time on, and at most six for one line", async () => {
	const c = crew(), up = plan([give("Oohki", "x"), give("Builder", "y"), give("Nobody", "z"), { tool: "give_task", input: { to: "Writer", title: " ", task: "x" } }]);
	await c.say("chief", plan([give("Builder", up)])); const b = c.bots.turns("builder")[0]!;
	assert.match(result(b), /Oohki waits for what you are doing/); assert.match(result(b, 1), /That is you/); assert.match(result(b, 2), /There is no Bot "Nobody"\. There are: Oohki, the chief; Writer \(writes\)\./); assert.match(result(b, 3), /needs a title and a task/); assert.equal(b.steps.every((s) => s.state === "failed"), true);
	const d = crew({ bots: [...["chief", "builder", "writer", "third"].map((id) => ({ id, name: id, role: "r" }))] }); await d.say("chief", plan([give("builder", plan([give("writer", plan([give("third", "x")]))]))])); assert.match(result(d.bots.turns("writer")[0]!), /given on twice already/); assert.equal(d.bots.turns("third").length, 0);
	const many = crew({ next: (_, step) => step ? "enough" : give("Builder", "again") }), t = await many.say("chief", plan(Array.from({ length: 5 }, (_, i) => give("Writer", `part ${i}`)))); assert.equal(t.steps.every((s) => s.state === "done"), true);
	const after = many.bots.turns("chief").slice(1); assert.deepEqual(after.map((x) => x.steps[0]!.state), ["done", "failed"], "the reports count as the same line of the person's"); assert.match(result(after[1]!), /6 tasks have come of this one line/); for (const x of [c, d, many]) await x.bots.close();
});

test("a task lasts as long as something it began goes on elsewhere, and what comes of that belongs to it", async () => {
	const away = new Set<number>(), c = crew({ awaits: (line) => away.has(line) }), hold = c.bots.watch((id) => { const t = c.bots.turn(id); if (t?.news === "task 1") away.add(id); });
	await c.say("chief", plan([give("Builder", plan([], "Handed over."))])); assert.equal(c.bots.turns("chief").length, 1, "nothing is told yet"); const line = c.bots.turns("builder")[0]!.id;
	hold(); c.bots.tell("builder", "work 1", plan([], "The program is done."), line); away.clear(); await c.bots.quiet(); assert.match(c.bots.turns("chief")[1]!.said, /is done\. It says:\nThe program is done\./); await c.bots.close();
});

test("stopped or taken back by the person, or cut short: who gave it is told so", async () => {
	const c = crew(), id = c.bots.say("chief", plan([give("Builder", plan([WAIT])), give("Builder", "Second.")]));
	const [one, two] = await until(() => { const t = c.bots.turns("builder"); return t[1] && t[0]!.steps.length ? t : undefined; }); assert.equal(c.bots.drop(two!.id), true); assert.equal(await c.bots.stop("builder", one!.id), true); await c.bots.quiet();
	const told = c.bots.turns("chief")[1]!; assert.equal(told.news, `tasks ${id} 0`); assert.match(told.said, /Task 1, .* was stopped by the person\./); assert.match(told.said, /Task 2, .* was stopped by the person\./); assert.equal(c.bots.drop(told.id), false, "a report did happen"); await c.bots.close();
});

test("a line that is taken back takes what was given in it along, and whatever that led to", async () => {
	const c = crew(), id = c.bots.say("chief", plan([give("Builder", plan([give("Writer", plan([WAIT]))])), { tool: "refuse", input: {} }]));
	await until(() => c.bots.turn(id)!.state === "failed" && c.bots.turns("writer")[0]?.steps.length); assert.equal(c.bots.drop(id), true); await c.bots.quiet(); assert.deepEqual(c.bots.turns("chief"), []); assert.deepEqual(c.bots.turns("writer").map((t) => t.state), ["stopped"]); assert.equal(c.bots.turns("builder").length, 1, "Builder is not told of it either"); await c.bots.close();
});

test("stopped by the person, a Bot does not go on with its task when what it gave on has ended", async () => {
	const c = crew(); c.bots.say("chief", plan([give("Builder", plan([give("Writer", plan([WAIT])), WAIT]))])); const line = await until(() => c.bots.turns("writer")[0]?.steps[0]?.execution && c.bots.turns("builder")[0]!.steps[1]?.execution ? c.bots.turns("builder")[0] : undefined);
	await c.bots.stop("builder", line.id); await c.bots.quiet(); assert.deepEqual([1, 2].map((n) => c.bots.team!.task(n)!.state), ["stopped", "stopped"]); assert.deepEqual([c.bots.turns("builder").length, c.bots.turns("writer")[0]!.state], [1, "stopped"]); assert.match(c.bots.turns("chief")[1]!.said, /was stopped by the person\./); await c.bots.close();
});

test("a Bot is found by the name it has, and only then by the one it had", async () => {
	const c = crew(); c.bots.change("builder", { name: "Mason", role: "You lay bricks." }); assert.match((await c.say("chief", plan([give("Builder", "x")]))).steps[0]!.result!, /Given to Mason/);
	c.bots.create({ id: "builder-2", name: "Builder", role: "You build." }); assert.match((await c.say("chief", plan([give("builder", "x")]))).steps[0]!.result!, /Given to Builder/); assert.deepEqual(["builder", "builder-2"].map((b) => c.bots.turns(b).length), [1, 1]); await c.bots.close();
});

test("nobody is let go while others wait for them, or they for others", async () => {
	const c = crew(); c.bots.say("writer", plan([give("Builder", plan([WAIT]))]));
	const line = await until(() => c.bots.turns("builder")[0]?.steps.length && c.bots.turns("writer")[0]!.state === "done" ? c.bots.turns("builder")[0] : undefined); assert.equal(c.bots.dismiss("writer").length, 0); assert.equal(c.bots.dismiss("builder").length, 0);
	await c.bots.stop("builder", line.id); await c.bots.quiet(); assert.equal(c.bots.dismiss("builder").length, 1); await c.bots.close();
});

test("a Bot is told that what the person says to another one it does not see; before that all of them are told the same", async () => {
	const c = crew(); await c.say("chief", "hi"); await c.say("builder", "hi"); const [chief, builder] = c.log.map((a) => a.system) as [string, string], cut = (s: string): string => s.slice(s.indexOf("Answer in the language"), s.search(/You are the chief of|You work beside/));
	assert.match(builder, /You work beside the person's other Bots\. What the person says to one of them alone you do not see, and recall does not find it\./); assert.doesNotMatch(chief, /to one of them alone/); assert.ok(cut(chief).length > 500); assert.equal(cut(builder), cut(chief)); await c.bots.close();
});

test("without a team no Bot is offered any of it", async () => {
	const c = crew({ alone: true }); await c.say("chief", "hi"); assert.doesNotMatch(JSON.stringify(c.log[0]!.request.tools), /give_task|begin_goal/); await c.bots.close();
});

test("with little memory left no further Bot begins while another is at work; what else there is they are told, and the chief when it gets tight", async () => {
	let full = true; const c = crew({ full: () => full, there: (bot) => [`${bot} may use Mail.`], next: () => "seen" }); c.bots.say("builder", plan([WAIT])); await until(() => c.bots.turns("builder")[0]?.steps.length); c.bots.say("writer", "hi"); await new Promise((r) => setTimeout(r, 100)); assert.equal(c.bots.turns("writer")[0]!.state, "queued");
	c.bots.goOn(); assert.equal(c.bots.turns("writer")[0]!.state, "queued"); full = false; c.bots.goOn(); await until(() => c.bots.turns("writer")[0]!.state === "done"); full = true; c.bots.say("writer", "again"); await c.bots.stop("builder", c.bots.turns("builder")[0]!.id); await until(() => c.bots.turns("writer")[1]!.state === "done"); assert.ok(c.log.every((x) => /\n\n(builder|writer) may use Mail\.(\n\n|$)/.test(x.system))); await c.bots.close();
	const d = crew({ note: () => "The disk gets full." }); d.bots.say("chief", plan([begin(), give("Builder", "Make it.")])); await d.yes(); await d.bots.quiet(); assert.match(d.bots.turns("chief")[1]!.said, /Tasks used: 1 of 24\.\nThe disk gets full\.\n/); await d.bots.close();
});

test("when room is short: who waits for a card is not at work, so the others go on, one at a time", async () => {
	const ASK: Call = { tool: "read_file", input: { path: newHome() } }, state = (bot: string) => c.bots.turns(bot)[0]?.state, c = crew({ full: () => true }), some = () => new Promise((r) => setTimeout(r, 100));
	c.bots.say("chief", plan([begin()])); await until(() => state("chief") === "waiting"); c.bots.say("builder", plan([WAIT])); await until(() => c.bots.turns("builder")[0]?.steps.length, 2_000); c.bots.say("writer", "hi"); await some(); assert.equal(state("writer"), "queued", "somebody is at work");
	await c.bots.stop("builder", c.bots.lineOf("builder")!); await until(() => state("writer") === "done"); assert.equal(state("chief"), "waiting"); await c.yes("chief", false); await c.bots.quiet(); await c.bots.close();

	// It was at work when they came, and only then asks.
	const { shut, open } = gate(), hold: BotTool = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "x", isError: false }; } }, asks: () => false };
	const d = crew({ full: () => true, tools: () => [hold] }), at = (bot: string) => d.bots.turns(bot)[0]?.state; d.bots.say("builder", plan([{ tool: "hold", input: {} }, ASK])); await until(() => d.bots.turns("builder")[0]?.steps.length); d.bots.say("writer", "hi"); d.bots.say("chief", "hi"); await some(); assert.deepEqual([at("writer"), at("chief")], ["queued", "queued"]);
	open(); await until(() => at("writer") === "done" && at("chief") === "done"); assert.equal(at("builder"), "waiting"); await d.yes("builder", false); await d.bots.quiet(); assert.equal(at("builder"), "done"); await d.bots.close();
});
