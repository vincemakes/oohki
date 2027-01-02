// A card stops nobody from talking: who writes is read at once, and the card is put down as not done.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Adapter } from "@vincemakes/kiso-core";
import type { Bots, BotTool, Step } from "../../src/bot/index.ts";
import { aFolder, cardOf, newHome, set, textOf, until, type Asked, type Call, type Script } from "./scripted.ts";
import { begin, crew, give, plan } from "./team.ts";

const NOT_DONE = /They wrote instead of pressing a button/;
/** What a request had last: the ends of its steps, and what was said. */
const told = (a: Asked): string[] => a.request.messages.map((m) => `${m.role}: ${m.role === "assistant" ? "" : textOf(m.content)}`);
const first = (bots: Bots, bot = "nest"): Step | undefined => bots.turns(bot)[0]?.steps[0];
const looks = (look: Call): Script => ({ line, step }) => line === "Look there." && !step ? look : `did: ${line}`;

test("what the person writes while a card is open is read at once, together with that nothing was done", async () => {
	const { look, opened } = aFolder(), { bots, log } = set(looks(look)), id = bots.say("nest", "Look there."), card = await cardOf(bots), word = bots.say("nest", "First tell me what you found."); await bots.quiet();
	const t = bots.turn(id)!; assert.deepEqual([t.state, t.steps.length, t.steps[0]!.state, t.steps[0]!.instead, t.steps[0]!.card], ["done", 1, "refused", true, undefined]); assert.equal(opened(bots), false); assert.deepEqual([bots.turn(word)!.readIn, t.meanwhile!.map((m) => [m.line, m.steps]), t.reply], [id, [[word, 1]], "did: First tell me what you found."]);
	assert.equal(log.length, 2, "one request for both"); const [end, said] = told(log[1]!).slice(-2); assert.match(end!, /^tool: /); assert.match(end!, NOT_DONE); assert.match(said!, /^user: First tell me/); assert.equal(await bots.answer("nest", card, true), false, "the card is gone"); await bots.close();
});

test("if there is still a question, a new card comes, and stays until it is answered", async () => {
	const { look, opened } = aFolder(), { bots } = set(({ line, step }) => step ? "Seen." : line.startsWith("Look") || line.startsWith("Yes, but") ? look : "ok"); bots.say("nest", "Look there."); const old = await cardOf(bots); bots.say("nest", "Yes, but at nine.");
	const card = await until(() => first(bots)?.instead && bots.turns("nest")[0]!.steps[1]?.card); assert.notEqual(card, old); assert.equal(opened(bots), false, "words are no yes"); await new Promise((r) => setTimeout(r, 30)); assert.equal(bots.turns("nest")[0]!.state, "waiting"); assert.equal(await bots.answer("nest", card, true), true); await bots.quiet(); assert.equal(opened(bots), true); await bots.close();
});

test("all cards of one answer are put down, also those that come up after the first", async () => {
	const two = [aFolder(), aFolder()]; let n = 0; const seen: string[] = [], adapter: Adapter = { async *stream({ messages }) { seen.push(JSON.stringify(messages)); if (!n++) { for (const [i, { look }] of two.entries()) { yield { seq: 0, type: "tool_call_start", callId: `c${i}`, name: look.tool }; yield { seq: 0, type: "tool_call_end", callId: `c${i}`, name: look.tool, input: look.input }; } yield { seq: 0, type: "stop", reason: "tool_use" }; return; } yield { seq: 0, type: "text_start" }; yield { seq: 0, type: "text_delta", text: "ok" }; yield { seq: 0, type: "text_end" }; yield { seq: 0, type: "stop", reason: "end_turn" }; } };
	const { bots } = set(() => "", { connect: () => ({ model: "x", windowTokens: 1_000_000, adapter }) }); bots.say("nest", "Look there."); await cardOf(bots); bots.say("nest", "Neither."); await bots.quiet();
	assert.deepEqual(bots.turns("nest")[0]!.steps.map((s) => s.instead), [true, true]); assert.equal(seen.length, 2); assert.ok(two.every((f) => !f.opened(bots))); await bots.close();
});

test("only the person does that, and only where it is said to this work", async () => {
	const { look } = aFolder(), c = crew(); c.bots.say("builder", plan([look])); const card = await until(() => first(c.bots, "builder")?.card);
	c.bots.tell("builder", "x 1", "(From Oohki, not from the person.) Something happened."); const [chat] = c.bots.post("@Builder How far are you?"); await new Promise((r) => setTimeout(r, 50)); assert.equal(first(c.bots, "builder")?.card, card); assert.equal(c.bots.turn(chat!)!.state, "queued");
	await c.bots.answer("builder", card, false); await c.bots.quiet(); assert.equal(first(c.bots, "builder")?.instead, undefined); assert.equal(c.bots.turn(chat!)!.readIn, undefined); await c.bots.close();
});

test("in the team chat, and in a task that the chief gave", async () => {
	const { look } = aFolder(), c = crew(), [line] = c.bots.post(`@Builder Look.\n${plan([look])}`); await until(() => first(c.bots, "builder")?.card); const [word] = c.bots.post("@Builder How far are you?"); await c.bots.quiet(); assert.equal(c.bots.turn(word!)!.readIn, line); assert.equal(first(c.bots, "builder")?.instead, true); assert.deepEqual(c.bots.posts().map((p) => p.kind), ["said", "said", "answer"]); await c.bots.close();
	const d = crew(); d.bots.say("chief", plan([give("Builder", plan([look], "Built."))])); await until(() => first(d.bots, "builder")?.card); const alone = d.bots.say("builder", "Leave that out."); await d.bots.quiet(); assert.notEqual(d.bots.turn(alone)!.readIn, undefined); assert.equal(first(d.bots, "builder")?.instead, true); assert.equal(d.bots.team!.task(1)!.state, "done"); await d.bots.close();
});

test("an answer to a question is no word instead of a yes: the card stays", async () => {
	const { look } = aFolder(), c = crew(); c.bots.say("chief", plan([begin(), { tool: "ask_person", input: { goal: "g1", question: "Where?", meanwhile: "Here." } }, look])); await c.yes(); const card = await until(() => c.bots.turns("chief")[0]!.steps[2]?.card);
	assert.ok(c.bots.reply(1, "There.")); await new Promise((r) => setTimeout(r, 50)); assert.equal(c.bots.turns("chief")[0]!.steps[2]!.card, card); await c.bots.close(20);
});

test("said while a step is done, it does not wait behind the card that comes with that step", async () => {
	const { look, opened } = aFolder(); let open = (): void => {}, begun = false, n = 0; const shut = new Promise<void>((r) => { open = r; }), hold: BotTool = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { begun = true; await shut; return { content: "held", isError: false }; } }, asks: () => false };
	const adapter: Adapter = { async *stream() { if (!n++) { for (const [callId, name, input] of [["a", "hold", {}], ["b", look.tool, look.input]] as const) { yield { seq: 0, type: "tool_call_start", callId, name }; yield { seq: 0, type: "tool_call_end", callId, name, input }; } yield { seq: 0, type: "stop", reason: "tool_use" }; return; } yield { seq: 0, type: "text_start" }; yield { seq: 0, type: "text_delta", text: "ok" }; yield { seq: 0, type: "text_end" }; yield { seq: 0, type: "stop", reason: "end_turn" }; } };
	const { bots } = set(() => "", { tools: () => [hold], connect: () => ({ model: "x", windowTokens: 1_000_000, adapter }) }); bots.say("nest", "Go."); await until(() => begun); bots.say("nest", "Wait."); open(); await bots.quiet(); assert.deepEqual(bots.turns("nest")[0]!.steps.map((s) => [s.tool, s.state, s.instead]), [["hold", "done", undefined], [look.tool, "refused", true]]); assert.equal(opened(bots), false); await bots.close();
});

test("after a restart with the card still open", async () => {
	const { look, opened } = aFolder(), one = set(looks(look)); one.bots.say("nest", "Look there."); await cardOf(one.bots); await one.bots.close(50);
	const two = set(looks(look), { home: one.home }); two.bots.start(); await cardOf(two.bots); const id = two.bots.say("nest", "Hurry."); await two.bots.quiet(); assert.deepEqual([two.bots.turn(id)!.readIn, first(two.bots)?.instead, opened(two.bots)], [1, true, false]); assert.equal(two.bots.turns("nest").length, 1); await two.bots.close();
});

// Said before it is taken up, at once after, and a little later: whichever comes first, the words are read once.
for (const later of [-1, 0, 1, 3, 10]) test(`a card for a step that is gone closes itself, and does not count as put down for what they write (${later < 0 ? "before it starts" : `${later} ms`})`, async () => {
	const post = { tool: { name: "post", description: "", parameters: { type: "object", properties: {} }, execute: async () => ({ content: "posted", isError: false as const }) } }, does: Script = ({ line, step }) => line.startsWith("Post") && !step ? { tool: "post", input: {} } : "I say so.";
	const old = set(does, { tools: () => [post] }); old.bots.say("nest", "Post it."); await cardOf(old.bots); await old.bots.close(50);
	const { bots, log } = set(does, { home: old.home }); let id = 0; const say = () => { id = bots.say("nest", "Hurry."); }; if (later < 0) say(); bots.start(); if (later === 0) say(); if (later > 0) { await new Promise((r) => setTimeout(r, later)); say(); } await bots.quiet();
	const [step] = bots.turns("nest")[0]!.steps; assert.deepEqual([step!.state, step!.instead, step!.card], ["failed", undefined, undefined]); assert.ok(told(log[0]!).some((m) => /no such tool any more/.test(m))); assert.ok(bots.turns("nest").every((t) => t.state === "done"));
	assert.equal(told(log.at(-1)!).filter((m) => m.startsWith("user: ") && m.includes("Hurry.")).length, 1); assert.equal(bots.turns("nest").filter((t) => t.id === id).length + bots.turns("nest").flatMap((t) => t.meanwhile ?? []).filter((m) => m.line === id).length, 1); await bots.close();
});

for (const [where, when] of [["stored", "when the words are written down and the card still stands"], ["decided", "when the card is put down and the Bot was not told"], ["told", "when the step has its end and the words are not read"]] as const) test(`kill -9 ${when}: neither is lost`, async () => {
	const home = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-instead.ts"), home, where], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (d) => { if (String(d).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
	const { bots, log } = set(({ line }) => `did: ${line}`, { home }); bots.start(); await bots.quiet(); const [t, ...more] = bots.turns("nest"); assert.equal(more.length, 0); assert.deepEqual([t!.state, t!.steps.map((s) => [s.state, s.instead]), t!.meanwhile!.map((m) => m.said)], ["done", [["refused", true]], ["Hurry."]]); assert.match(t!.reply, /did: Hurry\.$/);
	assert.equal(log.length, 1, "both at once"); const last = told(log.at(-1)!); assert.equal(last.filter((m) => m.startsWith("user: Hurry.")).length, 1); assert.equal(last.filter((m) => NOT_DONE.test(m)).length, 1); await bots.close();
});
