// What only the person can decide is asked without stopping the work: they answer when they like, there or in passing.
import test from "node:test";
import assert from "node:assert/strict";
import type { BotTool } from "../../src/bot/index.ts";
import { gate, HOUR, textOf, until, type Call } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const ask = (input: Record<string, unknown>): Call => ({ tool: "ask_person", input }), close = (input: Record<string, unknown>): Call => ({ tool: "close_question", input }), WHERE = { question: "Where shall the site be?", meanwhile: "Germany, near the players. Until then it stays here.", choices: ["Germany", "America"] };
const open = (c: Crew, goal = 1): string[] => c.bots.team!.questions(goal).map((q) => q.ask);
/** A goal with one question, and nothing more to do for it. */
async function asked(options: Parameters<typeof crew>[0] = {}, ...more: Call[]): Promise<Crew> { const c = crew(options); c.bots.say("chief", plan([begin(), ask(WHERE), ...more])); await c.yes(); await c.bots.quiet(); return c; }

test("a question stops nothing: what is given beside it is done, and the chief is told what is still open", async () => {
	const c = await asked({ next: () => "Red it is." }, give("Builder", "Make it.")), t = c.bots.turns("chief"); assert.deepEqual(t[0]!.steps.map((s) => s.state), ["done", "done", "done"]); assert.match(t[0]!.steps[1]!.result!, /^Question 1 is put to them\. Go on with all that does not depend on it/);
	assert.deepEqual(c.turns("builder"), ["task 1: did: Make it."]); assert.match(t[1]!.said, /Put to the person and not answered yet: question 1, "Where shall the site be\?" \(Germany \/ America\)\./); assert.equal(c.bots.team!.rests(c.goal()), true, "only the question is left: it is their turn"); await c.bots.close();
});

test("answered there, it is closed at once, and the chief hears it as a line of theirs that is for the goal", async () => {
	const c = await asked(), id = c.bots.reply(1, "Germany")!; assert.deepEqual(open(c), []); await c.bots.quiet(); const t = c.bots.turn(id)!; assert.deepEqual([t.said, t.question, t.news], ["Germany", WHERE.question, undefined]);
	const heard = JSON.stringify(c.log.at(-1)!.request.messages.at(-1)); assert.match(heard, /Germany/); assert.match(heard, /This is their answer to your question \\"Where shall the site be\?\\"\. It is closed\./);
	const then = c.bots.team!; await c.say("chief", "hi"); c.bots.reply(1, plan([give("Builder", "Move it.")])); await c.bots.quiet(); assert.deepEqual(then.tasksFor(1).map((x) => x.title), ["Move it."], "what it leads to is for the goal, and a second answer is not lost"); assert.equal(c.bots.reply(9, "x"), undefined);
	c.clock.now += 2 * HOUR; await c.say("chief", "And?"); assert.match(c.log.at(-1)!.system, /\[to the question "Where shall the site be\?"\] Germany/); await c.bots.close();
});

test("said in passing, the chief sees what is open beside their words and closes it; they can take that back", async () => {
	const c = await asked(), t = await c.say("chief", plan([close({ question: 1, answer: "Germany" }), close({ question: 1, answer: "Germany" })])), beside = JSON.stringify(c.log.at(-1)!.request.messages); assert.match(beside, /Open to them: question 1, \\"Where shall the site be\?\\" \(Germany \/ America\)\. If they answer one here/);
	assert.deepEqual(t.steps.map((s) => s.state), ["done", "done"]); assert.deepEqual(open(c), []); assert.deepEqual(c.bots.answers(t.id).settled, [{ id: 1, ask: WHERE.question, answer: "Germany", open: true }]);
	const n = c.log.length; await c.say("chief", "Good."); assert.doesNotMatch(JSON.stringify(c.log.slice(n)[0]!.request.messages.at(-1)), /Open to them/, "nothing is said when nothing is open");
	assert.equal(c.bots.reopen(1), true); assert.deepEqual([open(c), c.bots.answers(t.id), c.bots.reopen(1)], [[WHERE.question], {}, false]); await c.bots.close();
});

test("only what the person has said closes it as answered; what nobody needs any more is withdrawn", async () => {
	const c = crew({ next: (_, step) => [close({ question: 1, answer: "Germany" }), close({ question: 1 }), ask({ ...WHERE, instead_of: 1 }), close({ question: 7 })][step] ?? "ok" }); c.bots.say("chief", plan([begin(), ask(WHERE), give("Builder", "Look for a place.")])); await c.yes(); await c.bots.quiet();
	assert.deepEqual(c.bots.turns("chief")[1]!.steps.map((s) => s.result!.slice(0, 31)), ["They have said nothing here that", "Question 1 is closed.", "Question 1 is closed. If there i", "There is no question 7."].map((x) => x.slice(0, 31))); assert.deepEqual(open(c), []); await c.bots.close();
});

test("one that has changed takes the place of the other, for the same goal, also when a dozen are open", async () => {
	const c = await asked({}, ...Array.from({ length: 11 }, (_, i) => ask({ question: `Which ${i}?`, meanwhile: "None." })), ask({ question: "Shall the site be in Germany?", meanwhile: "It stays here.", choices: ["Yes"], instead_of: 1 })), all = c.bots.team!.questions(1), q = all.at(-1)!; assert.equal(all.length, 12); assert.equal(all.some((x) => x.ask === WHERE.question), false); assert.deepEqual([q.ask, q.note, q.choices], ["Shall the site be in Germany?", "It stays here.", ["Yes"]]); await c.bots.close();
});

test("a question needs a goal that is open, its words, and no more choices than one sees at once; a dozen are enough", async () => {
	const c = crew(), none = await c.say("chief", plan([ask(WHERE)])); assert.match(none.steps[0]!.result!, /No goal is open\. Ask them in your answer\./); c.bots.say("chief", plan([begin(), begin({ title: "Second" })])); await c.yes(); await until(() => c.bots.turns("chief")[1]!.steps[1]?.card); await c.yes(); await c.bots.quiet();
	const t = await c.say("chief", plan([ask(WHERE), ask({ ...WHERE, goal: "g7" }), ask({ goal: "g1", question: "What?", meanwhile: " " }), ask({ ...WHERE, goal: "g1", choices: ["a", "b", "c", "d"] }), ...Array.from({ length: 13 }, (_, i) => ask({ goal: "g1", question: `Which ${i}?`, meanwhile: "None." }))])), says = t.steps.map((s) => s.result!);
	assert.match(says[0]!, /Say with goal which one it is for: goal g1, "Games"; goal g2, "Second"/); assert.match(says[1]!, /Say with goal/); assert.match(says[2]!, /what you do until they answer/); assert.match(says[3]!, /more than 3 items/); assert.match(says.at(-1)!, /^12 are open already/); assert.equal(open(c).length, 12);
	assert.deepEqual((await c.say("builder", "hi")).state, "done"); assert.equal(c.log.at(-1)!.request.tools!.some((x) => x.name === "ask_person"), false, "only the chief asks"); await c.bots.close();
});

test("an answer that is taken back before it was read leaves the question open", async () => {
	const c = await asked(), at = c.bots.say("chief", plan([WAIT])); await until(() => c.bots.turn(at)!.steps.length); const id = c.bots.reply(1, "Germany")!; assert.deepEqual(open(c), []); assert.equal(c.bots.drop(id), true); assert.deepEqual(open(c), [WHERE.question]); await c.bots.stop("chief", at); await c.bots.quiet(); await c.bots.close();
});

test("read while the chief is at work: the answer comes with its question, and what is said beside it closes another one", async () => {
	const { shut, open: go } = gate(), hold: BotTool = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { await shut; return { content: "held", isError: false }; } }, asks: () => false };
	const c = crew({ tools: () => [hold], next: () => ({ tool: "hold", input: {} }) }); c.bots.say("chief", plan([begin(), ask(WHERE), ask({ question: "When?", meanwhile: "In May." }), give("Builder", "Make it.")])); await c.yes(); await until(() => c.bots.turns("chief")[1]?.steps.length);
	const word = c.bots.say("chief", plan([close({ question: 2, answer: "June" })], "June it is.")), there = c.bots.reply(1, "Germany")!; assert.deepEqual([word, there].map((l) => c.bots.turn(l)!.soon), [true, true]); go(); await c.bots.quiet();
	const told = c.log.flatMap((a) => a.request.messages.filter((m) => m.role === "user").map((m) => textOf((m as { content: unknown }).content))).find((x) => x.includes("while you were at work"))!; assert.match(told, /Open to them: question 1, "Where shall the site be\?" \(Germany \/ America\); question 2, "When\?"\. If they answer one here/); assert.match(told, /This is their answer to your question "Where shall the site be\?"\. It is closed\./);
	assert.deepEqual([c.bots.answers(word).settled!.map((q) => [q.ask, q.answer]), c.bots.answers(there), open(c)], [[["When?", "June"]], { question: WHERE.question }, []]); assert.equal(c.bots.reopen(2), true); assert.deepEqual(open(c), ["When?"]); await c.bots.close();
});

test("a goal that ends says what was never answered, and that is no question any more", async () => {
	const c = await asked({}, { tool: "end_goal", input: { goal: "g1", checks: [{ met: true, how: "Seen." }, { met: true, how: "Seen." }] } }), end = c.bots.turns("chief")[0]!.steps.at(-1)!; assert.match(end.result!, /what they never answered \("Where shall the site be\?"\), with what you said you would do until then/);
	const late = c.bots.reply(1, "America")!; await c.bots.quiet(); assert.equal(c.bots.turn(late)!.state, "done", "their words are heard all the same"); assert.equal(c.bots.team!.questions(1).length, 1, "it was not answered while it mattered"); await c.bots.close();
});
