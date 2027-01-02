// Who leads others can look into what was said there: the main chat at its Bots and at the teams, a chief at its own Bots only.
import test from "node:test";
import assert from "node:assert/strict";
import type { Bot } from "../../src/bot/index.ts";
import { until } from "./scripted.ts";
import { begin, BUILDER, CHIEF, crew, give, plan, WAIT, WRITER, type Crew } from "./team.ts";

const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, COOK: Bot = { id: "cook", name: "Cook", role: "You cook.", team: "juno" }, MAX: Bot = { id: "max", name: "Max", role: "You help.", team: "max" };
/** Another Builder, in another team. */
const OTHER: Bot = { id: "builder-2", name: "Builder", role: "You build shelves.", team: "juno" };
const house = (): Crew => crew({ bots: [CHIEF, BUILDER, WRITER, JUNO, COOK, OTHER, MAX], named: (id) => id === "juno" ? "Kitchen" : "" });
const recall = async (c: Crew, bot: string, input: Record<string, unknown>): Promise<string> => (await c.say(bot, plan([{ tool: "recall", input }]))).steps[0]!.result!;
const params = (c: Crew, name: string): Record<string, unknown> => { const { tools } = c.log.findLast((a) => a.system.includes(`You are ${name}`))!.request as unknown as { tools: { name: string; inputSchema: { properties: Record<string, unknown> } }[] }; return tools.find((t) => t.name === "recall")!.inputSchema.properties; };

test("the main chat finds what was said to a team's chief, in its chat and alone to its Bots, with who said it, to whom and when", async () => {
	const c = house(); await c.say("juno", "The oven is broken.\nsay: I call somebody."); c.bots.post("@Cook Soup on Friday.\nsay: With leeks.", undefined, "juno"); await c.bots.quiet(); await c.say("cook", "No onions, please.\nsay: None at all.");
	const oven = await recall(c, "chief", { query: "oven", in: "Juno" }); assert.match(oven, /the person to Juno, 2026-12-23: The oven is broken\./); assert.match(await recall(c, "chief", { query: "somebody", in: "juno" }), /Juno, 2026-12-23: I call somebody\./);
	assert.match(await recall(c, "chief", { query: "soup", in: "Kitchen" }), /team chat, the person to Cook, 2026-12-23: @Cook Soup on Friday\./); assert.match(await recall(c, "chief", { query: "leeks", in: "@Juno" }), /team chat, Cook, 2026-12-23: With leeks\./);
	assert.match(await recall(c, "chief", { query: "onions", in: "Juno\u2019s team" }), /the person to Cook alone, 2026-12-23: No onions, please\./); assert.match(oven, /a yes in it does not count here/i);
	const [, line] = /line (\d+), the person to Juno/.exec(oven)!; assert.match(await recall(c, "chief", { query: "oven", in: "Juno", line: Number(line) }), /The oven is broken\.[^]*I call somebody\./); assert.match(await recall(c, "chief", { query: "oven", line: Number(line) }), /There is no line \d+/); await c.bots.close();
});

test("without a name it stays at home, and when nothing is there it says where else to look", async () => {
	const c = house(); await c.say("juno", "The oven is broken."); assert.equal(await recall(c, "chief", { query: "oven" }), "Nothing found. Try other words, or look elsewhere with in: Builder, Writer, Juno (Kitchen), Max.");
	assert.equal(await recall(c, "juno", { query: "roof" }), "Nothing found. Try other words, or look elsewhere with in: Cook, Builder."); assert.equal(await recall(c, "cook", { query: "roof" }), "Nothing found. Try other words."); assert.equal(await recall(c, "max", { query: "roof" }), "Nothing found. Try other words."); await c.bots.close();
});

test("a chief sees what the person said alone to its own Bots, and nothing of the main chat or of another team; a Bot sees nobody", async () => {
	const c = house(); await c.say("cook", "No onions, please."); await c.say("builder", "The door is green."); await c.say("max", "The car is red."); await c.say("chief", "The code is 4711.");
	assert.match(await recall(c, "juno", { query: "onions", in: "Cook" }), /the person to Cook, 2026-12-23: No onions/);
	for (const [who, query] of [["Oohki", "4711"], ["chief", "4711"], ["Max", "car"], ["Writer", "door"], ["max", "car"]] as const) { const said = await recall(c, "juno", { query, in: who }); assert.match(said, /^There is no .* that you can look into\. There are: Cook, Builder\.$/, who); }
	assert.doesNotMatch(await recall(c, "juno", { query: "door", in: "Builder" }), /green/, "the Builder it has is its own"); assert.match(await recall(c, "chief", { query: "door", in: "Builder" }), /green/);
	assert.deepEqual([Object.keys(params(c, "Oohki")), Object.keys(params(c, "Juno")).includes("in")], [["query", "line", "in"], true]); await recall(c, "cook", { query: "code", in: "Oohki" }); assert.deepEqual([Object.keys(params(c, "Cook")), Object.keys(params(c, "Max"))], [["query", "line"], ["query", "line"]]);
	assert.doesNotMatch(await recall(c, "cook", { query: "4711", in: "Oohki" }), /4711/); assert.doesNotMatch(await recall(c, "max", { query: "4711", in: "Oohki" }), /4711/); await c.bots.close();
});

test("a Bot of a team is found by its name when no two are called so", async () => {
	const c = house(); await c.say("cook", "No onions, please."); assert.match(await recall(c, "chief", { query: "onions", in: "Cook" }), /the person to Cook, /); await c.say("chief", "Hello."); c.bots.create({ id: "cook-2", name: "Cook", role: "You cook.", team: "max" });
	assert.equal(await recall(c, "chief", { query: "onions", in: "Cook" }), "There are several called Cook. Name the team: Juno (Kitchen), Max."); await c.bots.close();
});

test("of a team it says first how it is now, from what is written down: what was said once may be over", async () => {
	const c = house(), now = async (): Promise<string> => (await recall(c, "chief", { query: "games", in: "Juno" })).split("\n")[0]!; assert.equal(await now(), "Juno now: nobody is at work, and no goal is open.");
	c.bots.say("juno", plan([begin({ team: [{ name: "Cook" }] }), give("Cook", plan([WAIT]), { goal: "g1" })], "All games are ready.")); await c.yes("juno"); await until(() => c.bots.turns("cook")[0]?.steps.length && c.bots.turns("juno")[0]!.state === "done");
	const at = c.bots.say("chief", plan([{ tool: "recall", input: { query: "games ready", in: "Juno" } }])); await until(() => c.bots.turn(at)!.state === "done"); const said = c.bots.turn(at)!.steps[0]!.result!; assert.match(said, /^Juno now: goal "Games" is worked on\. At work: Cook\.\n/); assert.match(said, /Juno, 2026-12-23: All games are ready\./);
	c.bots.teamOf("juno")!.hold(1); await c.bots.quiet(); assert.equal(await now(), "Juno now: goal \"Games\" rests, for the person had it stopped. Nobody is at work."); c.bots.teamOf("juno")!.stop(1); await c.bots.quiet(); assert.equal(await now(), "Juno now: nobody is at work, and no goal is open. The last one, \"Games\", was stopped by the person.");
	const card = c.bots.say("juno", plan([begin({ title: "More", team: [{ name: "Cook" }] })])); await until(() => c.bots.turn(card)!.state === "waiting"); const asks = c.bots.say("chief", plan([{ tool: "recall", input: { query: "more", in: "Juno" } }])); await until(() => c.bots.turn(asks)!.state === "done"); assert.match(c.bots.turn(asks)!.steps[0]!.result!, /^Juno now: no goal is open\. .* Waiting for the person's yes: Juno\./); await c.yes("juno", false); await c.bots.quiet(); await c.bots.close();
});

test("what is looked up are words: nothing of what was done, nothing kept, and no sentence of theirs to keep here", async () => {
	const c = house(); await c.say("juno", plan([{ tool: "write_file", input: { path: "a.md", content: "the secret plan" } }], "Written down.")); await c.say("juno", plan([{ tool: "remember", input: { quote: "I like leeks." } }]) + "\nI like leeks.");
	const [, line] = /line (\d+), Juno/.exec(await recall(c, "chief", { query: "written down", in: "Juno" }))!, whole = await recall(c, "chief", { query: "plan", in: "Juno", line: Number(line) }); assert.doesNotMatch(whole, /What you did for it/); const kept = await c.say("chief", plan([{ tool: "remember", input: { quote: "I like leeks." } }]).replace("I like", "\\u0049 like")); assert.match(kept.steps[0]!.result!, /Not kept/); await c.bots.close();
});
