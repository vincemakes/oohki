// Of a line that is over the page is sent what the conversation shows, and the rest when somebody opens it.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { LiveEvent, PageBot, PageStep, PageTurn } from "../../src/app/api.ts";
import { isTold, saidIn } from "../../src/app/told.ts";
import { heard } from "../../src/web/heard.ts";
import { newHome, until } from "../bot/scripted.ts";
import { connected, ended, lastIsResult, lastSaid } from "./page.ts";

const LONG = "word ".repeat(400);
/** Does one after the other, and then says that it has. */
const does = (calls: readonly { readonly tool: string; readonly input: object }[], reply = "Done.") => { let n = 0; return () => calls[n++] ?? reply; };
const names = (steps: readonly PageStep[]): string[] => steps.map((s) => s.tool);
const over = (turns: ReadonlyMap<number, PageTurn>, id: number): Promise<PageTurn> => until(() => { const t = turns.get(id); return t && t.state !== "queued" && t.state !== "working" && t.state !== "waiting" ? t : undefined; });

test("the way to an answer is not sent with it: how long it was is known, and it is all there when asked for", async () => {
	const person = fs.realpathSync(newHome()), file = path.join(person, "a.txt"); fs.writeFileSync(file, LONG);
	const a = await connected(does([{ tool: "recall", input: { query: "mill" } }, { tool: "write_file", input: { path: "a.txt", content: LONG } }, { tool: "read_file", input: { path: "a.txt" } }, { tool: "read_file", input: { path: "gone.txt" } }]), { person }), p = await a.page(), { id } = await a.ask("say", { text: "Go." });
	const end = await over(p.turns, id), late = (await a.page()).turns.get(id)!;
	for (const turn of [end, late]) {
		assert.deepEqual([names(turn.steps), turn.all, turn.reply], [["write_file"], 4, "Done."]); const [wrote] = turn.steps;
		assert.deepEqual([wrote!.place, wrote!.more, wrote!.result], ["a.txt", true, undefined]); assert.ok(JSON.stringify(turn).length < 1200, "nor what was written");
	}
	const { steps } = await a.ask("steps", { line: id }); assert.deepEqual(names(steps), ["recall", "write_file", "read_file", "read_file"]); assert.deepEqual(steps.map((s) => s.state), ["done", "done", "done", "failed"]); assert.ok(steps.every((s) => s.result === undefined && s.more));
	const [whole, ...others] = (await a.ask("steps", { line: id, step: steps[2]!.id })).steps; assert.equal(others.length, 0); assert.match(whole!.result!, /word word/); assert.equal(whole!.more, undefined); assert.equal((await a.ask("steps", { line: id, step: steps[1]!.id })).steps[0]!.input["content"], LONG);
	const { id: other } = await a.ask("hire", { name: "Reader", does: "", colour: "blue" }); assert.deepEqual((await a.ask("steps", { bot: other, line: id })).steps, [], "it is not a line of that Bot's"); await a.close();
});

test("while it is under way all of it is there, with what came of it", async () => {
	const a = await connected(does([{ tool: "recall", input: { query: LONG } }, { tool: "schedule", input: { title: "Look", task: "Look.", time: "09:00" } }])), p = await a.page(), { id } = await a.ask("say", { text: "Go." });
	const turn = await ended(p, id, "waiting"); assert.deepEqual([names(turn.steps), turn.all], [["recall", "schedule"], undefined]); assert.equal(turn.steps[0]!.input["query"], LONG); assert.ok(turn.steps[0]!.result);
	const { card } = turn.steps[1]!; assert.ok(card); assert.equal((await a.page()).turns.get(id)!.steps.length, 2); await a.ask("answer", { card, yes: true }); assert.deepEqual(names((await over(p.turns, id)).steps), ["schedule"]);
	// A yes that comes and goes between two looks is not missed either.
	assert.equal(p.events.findLast((e) => e.type === "holds")!.holds.times.length, 1); await a.close();
});

test("what the person said meanwhile stays where they said it", async () => {
	const look = { tool: "read_file", input: { path: newHome() } }, calls = [{ tool: "recall", input: { query: "a" } }, { tool: "write_file", input: { path: "a.txt", content: "a" } }, { tool: "recall", input: { query: "b" } }, look, { tool: "write_file", input: { path: "b.txt", content: "b" } }];
	const a = await connected(does(calls)), p = await a.page(), { id } = await a.ask("say", { text: "Go." }), { card } = await until(() => p.turns.get(id)?.steps.find((s) => s.card)), { id: more } = await a.ask("say", { text: "Mind the zebra." });
	await until(() => p.turns.get(more)?.soon); await a.ask("answer", { card: card!, yes: false }); const end = await over(p.turns, id);
	assert.deepEqual(end.steps.map((s) => s.place), ["a.txt", "b.txt"]); assert.deepEqual(end.meanwhile, [{ line: more, said: "Mind the zebra.", steps: 1 }], "after the first of these two"); assert.equal(end.all, 5); await a.close();
});

test("it opens with the last lines, and with all that are not over, however many came after them", async () => {
	const a = await connected((m) => lastSaid(m) === "stay" && !lastIsResult(m) ? { tool: "schedule", input: { title: "Look", task: "Look.", time: "09:00" } } : "ok"); let last = 0;
	for (let i = 1; i <= 60; i++) last = (await a.ask("say", { text: `line ${i}` })).id; await a.oohki.bots.quiet();
	const first = (await a.page()).state().bots[0]!; assert.deepEqual([first.turns[0]!.said, first.turns.at(-1)!.id, first.more], ["line 49", last, true]);
	const b = await a.ask("older", { before: first.turns[0]!.id }), c = await a.ask("older", { before: b.turns[0]!.id }); assert.deepEqual([b.turns.length, b.more, c.turns.length, c.more, c.turns[0]!.said], [40, true, 8, false, "line 1"]);
	const p = await a.page(), stays = (await a.ask("say", { text: "stay" })).id; await until(() => p.turns.get(stays)?.state === "waiting"); for (let i = 1; i <= 15; i++) a.oohki.bots.say("oohki", `behind ${i}`);
	const now = (await a.page()).state().bots[0]!; assert.deepEqual([now.turns.length, now.turns[0]!.id, now.turns[0]!.state, now.more], [16, stays, "waiting", true]); await a.close();
});

test("what they said yes to is known from further back than that, and what is behind it stays away", async () => {
	const said = (m: Parameters<typeof lastSaid>[0]) => /^yes (\d+)$/.exec(lastSaid(m))?.[1], a = await connected((m) => said(m) && !lastIsResult(m) ? { tool: "schedule", input: { title: `Look ${said(m)}`, task: LONG, time: "09:00" } } : "ok"), p = await a.page();
	for (const text of ["yes 1", "yes 2"]) { const { id } = await a.ask("say", { text }), { card } = await until(() => p.turns.get(id)?.steps.find((s) => s.card)); await a.ask("answer", { card: card!, yes: true }); await over(p.turns, id); }
	for (let i = 1; i <= 20; i++) await a.ask("say", { text: `line ${i}` }); await a.oohki.bots.quiet();
	const { yes, more } = await a.ask("agreed", {}); assert.deepEqual([yes.map(({ step }) => step.place), more], [["Look 1", "Look 2"], false]); assert.ok(yes.every(({ step, line, at }) => step.agreed && line && at && JSON.stringify(step).length < 1000)); await a.close();
});

test("the page finds the same in what it was sent as there was in all of it", () => {
	const step = (id: number, tool: string, state: PageStep["state"], more: Partial<PageStep> = {}): PageStep => ({ id, tool, input: {}, state, ...more }), steps = [step(1, "read_file", "done", { before: "First." }), step(2, "run", "done", { input: { changes: ["/x"] } }), step(3, "run", "done", { before: "Then." }), step(4, "read_file", "failed")];
	const line = (more: Partial<PageTurn>): PageTurn => ({ id: 1, at: 0, said: "x", state: "stopped", reply: "", steps, ...more }), seen = (t: PageTurn): number[] => { const isSaid = saidIn(t); return t.steps.filter((s) => isTold(s) || isSaid(s)).map((s) => s.id); };
	assert.deepEqual(seen(line({})), [2, 3], "where no answer came, the last that was said stands for it"); assert.deepEqual(seen(line({ steps: steps.slice(1, 3) })), [2, 3]); assert.deepEqual(seen(line({ reply: "Yes." })), [2]); assert.deepEqual(seen(line({ state: "working" })), [2]);
});

test("after a break what was looked up before is kept, but no line that was under way then and may be over now", () => {
	const line = (id: number, state: PageTurn["state"] = "done"): PageTurn => ({ id, at: 0, said: `${id}`, state, reply: "", steps: [] }), bot = (turns: PageTurn[], more: boolean): PageBot => ({ id: "oohki", turns, more }) as unknown as PageBot, now = { type: "state", bots: [bot([line(3), line(4)], true)] } as unknown as LiveEvent;
	const ids = (had: PageBot): unknown[] => { const [b] = heard([had], now); return [b!.turns.map((x) => x.id), b!.more]; };
	assert.deepEqual(ids(bot([line(1), line(2), line(3)], false)), [[1, 2, 3, 4], false]); assert.deepEqual(ids(bot([line(1), line(2, "working"), line(3, "queued")], false)), [[3, 4], true]);
});
