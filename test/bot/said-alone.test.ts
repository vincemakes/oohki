// What the person says to a Bot alone reaches who directs it, word for word, and an old result does not pass for a new one.
import test from "node:test";
import assert from "node:assert/strict";
import type { Bot, BotTool } from "../../src/bot/index.ts";
import { gate, textOf, until, type Asked, type Call } from "./scripted.ts";
import { begin, BUILDER, CHIEF, crew, give, plan, WRITER, type Crew } from "./team.ts";

const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, COOK: Bot = { id: "cook", name: "Cook", role: "You cook.", team: "juno" };
/** All that one request says to the model, but for the prompt. */
const heard = (a: Asked): string => a.request.messages.map((m) => textOf((m as { content: unknown }).content)).join("\n");
const by = (c: Crew, name: string): Asked[] => c.log.filter((a) => a.system.startsWith(`You are ${name}.`));
/** A step that is done once the test says so. */
const step = (name: string) => { const { shut, open } = gate(); let at = 0; const tool: BotTool = { tool: { name, description: "", parameters: { type: "object", properties: {} }, execute: async (_, { signal }) => { at++; await Promise.race([shut, new Promise((r) => signal?.addEventListener("abort", r, { once: true }))]); return { content: "held", isError: false }; } }, asks: () => false }; return { tool, open, begun: () => until(() => at), call: { tool: name, input: {} } satisfies Call }; };

test("who gave the task is not called, and hears of it with the report: word for word, whose words they are, to whom and when, and once", async () => {
	const h = step("hold"), c = crew({ tools: () => [h.tool] }); await c.say("chief", "Hello."); const before = by(c, "Oohki").length; c.bots.say("chief", plan([give("Builder", plan([h.call], "The page is red."))])); await h.begun(); await until(() => c.bots.turns("chief")[1]!.state === "done"); const asked = by(c, "Oohki").length;
	c.bots.say("builder", "Make it blue, please."); assert.equal(by(c, "Oohki").length, asked); assert.ok(asked > before); h.open(); await c.bots.quiet(); const last = by(c, "Oohki").at(-1)!;
	assert.match(heard(last), /Make it blue, please\./); assert.match(heard(last), /\(From Oohki: what they have said to your Bots alone since you last heard of it, word for word:\n- Wed 23 Dec, 09:00, to Builder: Make it blue, please\.\nWhom they said it to has it and answers it\./); assert.equal(c.bots.turns("chief").length, 3, "no line of its own");
	await c.say("chief", "And now?"); assert.equal(heard(by(c, "Oohki").at(-1)!).split("to Builder: Make it blue, please.").length, 2, "told once"); await c.bots.close();
});

test("who is at work reads it after its present step, goes on, and answers nobody for it", async () => {
	const h = step("hold"), long = step("long"), c = crew({ tools: () => [h.tool, long.tool] }); const id = c.bots.say("chief", plan([give("Builder", plan([long.call], "Built.")), h.call], "Both are on their way.")); await h.begun(); await long.begun();
	const word = c.bots.say("builder", "Make it blue."); h.open(); await until(() => c.bots.turn(id)!.state === "done"); const next = by(c, "Oohki").at(-1)!; assert.match(heard(next), /\(From Oohki: they have said to one of your Bots alone, word for word:\n- Wed 23 Dec, 09:00, to Builder: Make it blue\.\n[^]*\(From Oohki: line 3, passed on to you\. Go on with your work, with this taken in\.\)/);
	assert.equal(c.bots.turn(id)!.meanwhile, undefined, "it was not said here"); assert.equal(c.bots.turn(word)!.state, "queued", "Builder still has it to read"); long.open(); await c.bots.quiet(); assert.equal(c.bots.turn(word)!.said, "Make it blue."); assert.equal(heard(by(c, "Oohki").at(-1)!).split("word for word:").length, 2); await c.bots.close();
});

test("small talk is nobody else's: only what is said to a Bot with a task or in an open goal is passed on", async () => {
	const c = crew(); await c.say("builder", "How are you?"); await c.say("chief", "Hello."); assert.doesNotMatch(heard(by(c, "Oohki").at(-1)!), /How are you/); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await c.yes(); await c.bots.quiet();
	await c.say("builder", "Only small games."); await c.say("writer", "Nice weather."); await c.say("chief", "Go on."); const all = heard(by(c, "Oohki").at(-1)!); assert.match(all, /to Builder: Only small games\./); assert.doesNotMatch(all, /Nice weather|How are you/); await c.bots.close();
});

/** The Builder is about to answer, with nothing more to do, when the person says something. */
const late = async (goal: boolean): Promise<Crew & { readonly open: () => void }> => {
	const { shut, open } = gate(); let there = false; const c = crew({ slow: ({ line, step }) => { if (line.includes("The page is red.") && line.startsWith("(From Oohki") && step === 1) { there = true; return shut; } return undefined; } });
	c.bots.say("chief", plan([...(goal ? [begin({ team: [{ name: "Builder" }] })] : []), give("Builder", plan([{ tool: "recall", input: { query: "x" } }], "The page is red."), goal ? { goal: "g1" } : {})])); if (goal) await c.yes(); await until(() => there); return { ...c, open };
};

test("a task is not done while its Bot has not dealt with what the person said since: then both are told in one report, the newer first", async () => {
	for (const goal of [false, true]) {
		const c = await late(goal), word = c.bots.say("builder", "Blue is better.\nsay: It is blue now."); assert.equal(c.bots.turn(word)!.state, "queued"); c.open(); await c.bots.quiet(); const { state, says } = c.bots.team!.task(1)!;
		assert.equal(state, "done"); assert.match(says!, /^After it had answered, the person said to it alone: "Blue is better\.\nsay: It is blue now\." It says to that:\nIt is blue now\.\n\nBefore that it had said:\nThe page is red\.$/); const reports = c.bots.turns("chief").filter((t) => t.news?.startsWith("tasks ")); assert.equal(reports.length, 1); assert.match(reports[0]!.said, /It is blue now\./); await c.bots.close();
	}
});

test("a word that is taken back holds nothing up and is passed on to nobody", async () => {
	const c = await late(false), word = c.bots.say("builder", "Blue is better."); assert.equal(c.bots.drop(word), true); c.open(); await c.bots.quiet(); assert.equal(c.bots.team!.task(1)!.says, "The page is red."); await c.say("chief", "Hello."); assert.ok(by(c, "Oohki").every((a) => !heard(a).includes("Blue is better"))); await c.bots.close();
});

test("a word is passed on again when the line that brought it was taken back", async () => {
	let down = true; const c = crew({ slow: ({ system, line }) => { if (down && system.startsWith("You are Oohki.") && line.includes("Never mind")) throw Object.assign(new Error("gone"), { code: "network", retryable: false }); return undefined; } }); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await c.yes(); await c.bots.quiet();
	await c.say("builder", "Only small games."); const id = c.bots.say("chief", "Never mind."); await until(() => c.bots.turn(id)!.state === "failed"); down = false; assert.equal(c.bots.drop(id), true); await c.say("chief", "Hello."); assert.match(heard(by(c, "Oohki").at(-1)!), /to Builder: Only small games\./); await c.bots.close();
});

test("what is done at a set time is not about it: the next line of the person's has it", async () => {
	const c = crew(); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] }), { tool: "schedule", input: { title: "News", task: "Look for news.", time: "09:30" } }])); await c.yes(); await c.yes(); await c.bots.quiet(); await c.say("builder", "Only small games.");
	c.clock.now += 1_800_000; c.bots.times.look(); await c.bots.quiet(); const run = by(c, "Oohki").findLast((a) => a.line.includes("(schedule 1"))!; assert.doesNotMatch(heard(run), /Only small games/); await c.say("chief", "Hello."); assert.match(heard(by(c, "Oohki").at(-1)!), /Only small games/); await c.bots.close();
});

test("a chief hears of its own Bots only, and the main chat of nobody in a team", async () => {
	const h = step("hold"), c = crew({ bots: [CHIEF, BUILDER, WRITER, JUNO, COOK], tools: () => [h.tool] }); c.bots.say("juno", plan([give("Cook", plan([h.call]))])); await h.begun(); c.bots.say("cook", "No onions."); h.open(); await c.bots.quiet(); await c.say("chief", "Hello again.");
	assert.ok(by(c, "Oohki").every((a) => !heard(a).includes("No onions"))); assert.match(heard(by(c, "Juno").at(-1)!), /to Cook: No onions\./); await c.bots.close();
});
