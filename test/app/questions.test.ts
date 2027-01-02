// What the page is told of the questions that nobody waits for, and what the person does with them there.
import test from "node:test";
import assert from "node:assert/strict";
import { until } from "../bot/scripted.ts";
import type { PageGoal } from "../../src/app/api.ts";
import { connected, ended, lastIsResult, lastSaid, type Page } from "./page.ts";

const GOAL = { title: "Games", what: "Small games.", done_when: ["There is one"], team: [{ name: "Builder", does: "Builds." }] }, WHERE = { question: "Where shall the site be?", meanwhile: "Germany. Until then it stays here.", choices: ["Germany", "America"] };
const goals = ({ events }: Page): readonly PageGoal[] => events.findLast((e) => e.type === "goals" || e.type === "state")!.goals as readonly PageGoal[];
/** Each line is answered with the calls that stand for it, one after another. */
async function begun(says: Record<string, { tool: string; input: object }[]> = {}) {
	const all: typeof says = { "Go.": [{ tool: "begin_goal", input: GOAL }, { tool: "ask_person", input: WHERE }], ...says };
	const a = await connected((m) => { const n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return all[lastSaid(m)]?.[n] ?? (lastIsResult(m) ? "Done." : "ok"); }), page = await a.page();
	const { id } = await a.ask("say", { text: "Go." }), card = await until(() => page.turns.get(id)?.steps.find((s) => s.card)?.card); await a.ask("answer", { card, yes: true }); await ended(page, id); return { a, page, id };
}

test("a question is there with its goal; answered with a choice it is gone, and the answer is a line of theirs that says to what", async () => {
	const { a, page } = await begun(); await until(() => goals(page)[0]?.questions.length); assert.deepEqual([goals(page)[0]!.questions, goals(page)[0]!.rests], [[{ id: 1, ask: WHERE.question, note: WHERE.meanwhile, choices: WHERE.choices }], true]);
	const { id } = await a.ask("reply", { question: 1, text: "Germany" }), t = await ended(page, id); assert.deepEqual([t.said, t.question, t.settled], ["Germany", WHERE.question, undefined]); assert.deepEqual(goals(page)[0]!.questions, []);
	assert.deepEqual((await Promise.all([a.ask("reply", { question: 7, text: "x" }), a.ask("reply", { question: 1, text: " " }), a.ask("reply", { question: "1" as never, text: "x" })])).map((r) => r.status), [404, 400, 400]); page.close(); await a.close();
});

test("what the chief takes from their words is seen beneath them, and can be taken back", async () => {
	const { a, page } = await begun({ "In Germany, please.": [{ tool: "close_question", input: { question: 1, answer: "Germany" } }] }), { id } = await a.ask("say", { text: "In Germany, please." }), t = await ended(page, id);
	assert.deepEqual(t.settled, [{ id: 1, ask: WHERE.question, answer: "Germany", open: true }]); assert.equal(t.steps[0]!.place, WHERE.question); assert.deepEqual(goals(page)[0]!.questions, []);
	assert.equal((await a.ask("reopen", { question: 1 })).ok, true); await until(() => goals(page)[0]!.questions.length === 1 && !page.turns.get(id)!.settled); assert.equal((await a.ask("reopen", { question: 1 })).ok, false); page.close(); await a.close();
});

test("where a goal was ended stands what they never answered, and it is asked no more", async () => {
	const { a, page } = await begun({ "End it.": [{ tool: "end_goal", input: { goal: "g1", checks: [{ met: true, how: "Seen." }] } }] }), { id } = await a.ask("say", { text: "End it." }), t = await ended(page, id);
	assert.deepEqual(t.steps[0]!.ended!.unanswered, [{ ask: WHERE.question, note: WHERE.meanwhile }]); await until(() => goals(page)[0]!.state === "done"); assert.deepEqual(goals(page)[0]!.questions, []); page.close(); await a.close();
});
