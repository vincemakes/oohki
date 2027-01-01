// When the person is called: for what waits for their yes, and for the end of what they waited for. For nothing else.
import test from "node:test";
import assert from "node:assert/strict";
import type { PageBot, PageGoal, PageRunning, PageTurn, PageWork } from "../../src/app/api.ts";
import { calls, waiting, type Call } from "../../src/desktop/calls.ts";
import { eventsOf, heard } from "../../src/web/heard.ts";
import { newHome, until } from "../bot/scripted.ts";
import { connected, lastIsResult, lastSaid } from "./page.ts";

const turn = (id: number, state: PageTurn["state"], more: Partial<PageTurn> = {}): PageTurn => ({ id, at: 0, said: "Do it", state, steps: [], reply: "", ...more } as PageTurn);
const bot = (turns: readonly PageTurn[], works: readonly PageRunning[] = [], id = "ledger", name = "Ledger"): PageBot => ({ id, name, job: "", does: "", colour: "blue", team: "oohki", model: null, holds: { kept: [], open: [], sites: [], uploads: [], services: [], times: [] }, turns, more: false, works } as PageBot);
const work = (state: PageWork["state"], more: Partial<PageWork> = {}): PageWork => ({ id: 3, title: "snake", by: "Claude Code", ground: "copy", folder: "~/snake", state, begun: 0, ...more });
const card = (tool: string, more = {}): Partial<PageTurn> => ({ steps: [{ id: 1, tool, input: {}, state: "waiting", card: "card-1", ...more }] as unknown as PageTurn["steps"] });
const bodies = (before: PageTurn, after: PageTurn): string[] => calls([bot([before])], [bot([after])]).map((c) => c.body);

test("what waits for a yes is called for once, by whom and for what", () => {
	const asks = turn(5, "waiting", card("run")), before = [bot([turn(5, "working")])], now = [bot([asks])], [call, ...more] = calls(before, now);
	assert.deepEqual(call, { id: "card-1", bot: "ledger", line: 5, title: "Ledger", body: "Wants to run a command", waits: true }); assert.deepEqual(more, []); assert.deepEqual(calls(now, now), []); assert.deepEqual(waiting(now, []), [call]); assert.deepEqual(waiting([bot([turn(5, "working")])], []), []);
	assert.deepEqual(waiting([bot([turn(5, "waiting", card("reach", { place: "example.com" }))])], []).map((c) => c.body), ["Wants to reach example.com"]);
	const running = (asks: object[]): PageRunning => ({ ...work("running"), doing: { kind: "think", what: "" }, asks } as unknown as PageRunning), asked = calls([bot([], [running([])])], [bot([], [running([{ id: "a1" }])])]);
	assert.deepEqual(asked, [{ id: "3 a1", bot: "ledger", title: "Ledger", body: "Claude Code needs your yes. For \u201csnake\u201d.", waits: true }]);
});

test("an end is told in its own words: an answer, a failure, work that was handed over", () => {
	assert.deepEqual(bodies(turn(5, "working"), turn(5, "done", { reply: "## The **first** ferry\n\nleaves at [06:40](https://ferry.example)." })), ["The first ferry leaves at 06:40."]);
	assert.deepEqual(bodies(turn(5, "queued"), turn(5, "failed", { problem: { code: "auth", message: "401 sk-secret" } })).map((b) => /sk-secret/.test(b)), [false]); assert.deepEqual(bodies(turn(5, "working"), turn(5, "limit")), ["Not finished"]);
	assert.match(bodies(turn(5, "working"), turn(5, "failed", { problem: { code: "signed_out", message: "x", by: "Claude Code" } }))[0]!, /^Claude Code is not signed in\. /);
	const told = (state: PageWork["state"], more: Partial<PageWork> = {}): string[] => bodies(turn(6, "working", { news: "work 3" }), turn(6, "done", { news: "work 3", reply: "It is there.", work: work(state, more) }));
	assert.deepEqual(told("done", { changed: { files: ["a", "b"], more: 4 } as unknown as NonNullable<PageWork["changed"]> }), ["Claude Code is done with \u201csnake\u201d. 6 files changed."]); assert.deepEqual(told("failed"), ["Claude Code could not finish \u201csnake\u201d."]);
	const timed = { title: "News", due: 0, late: false, missed: 0 }; assert.deepEqual(bodies(turn(5, "queued"), turn(5, "done", { reply: "Two new things.", timed: { ...timed, quiet: false } })), ["Two new things."]); assert.deepEqual(bodies(turn(5, "queued"), turn(5, "done", { timed: { ...timed, quiet: true } })), [], "there was nothing to tell");
	assert.deepEqual(calls([bot([])], [bot([turn(5, "done", { said: "The door", receipt: { by: { bot: "nest", name: "Nest", colour: "green" }, line: 4, fate: "done" } })])]), [], "whoever did it has called");
	const long = bodies(turn(5, "working"), turn(5, "done", { reply: "word ".repeat(200) }))[0]!; assert.ok(long.length <= 161 && long.endsWith("word\u2026"), long);
	// A line that came and ended between two looks.
	assert.deepEqual(calls([bot([turn(5, "done")])], [bot([turn(5, "done"), turn(6, "done", { reply: "Quick." })])]).map((c) => [c.line, c.body, c.waits]), [[6, "Quick.", false]]);
});

test("Bots that work together call for a yes, and for the chief's word; not for every task between them", () => {
	const given = { given: { by: { bot: "oohki", name: "Oohki", colour: "ink" }, title: "Page", task: "Make it" } } as Partial<PageTurn>, back = { back: [{ bot: "ledger", name: "Ledger", colour: "blue", id: 1, title: "Page", state: "done" }], reply: "It is there." } as Partial<PageTurn>, ends = (state: PageTurn["state"], more: Partial<PageTurn>): string[] => bodies(turn(5, "working"), turn(5, state, more));
	assert.deepEqual(ends("done", { ...given, reply: "Made." }), []); assert.deepEqual(ends("limit", given), []); assert.equal(ends("failed", { ...given, problem: { code: "limit", message: "x" } }).length, 1, "nothing goes on until they do something");
	assert.deepEqual(ends("done", { ...given, reply: "Made, in blue.", meanwhile: [{ line: 7, said: "Blue, please.", steps: 1 }] }), ["Made, in blue."], "they had put in a word");
	assert.deepEqual(ends("done", back), ["It is there."]); assert.deepEqual(ends("done", { ...back, steps: [{ id: 1, tool: "give_task", input: {}, state: "done" }] as unknown as PageTurn["steps"] }), [], "more is on its way");
	assert.deepEqual(ends("waiting", { ...given, ...card("hire_bot", { place: "Painter" }) }), ["Suggests a new bot: Painter"]);
	// With a time they go on without the person, and only what they came to is worth a call.
	assert.deepEqual(ends("failed", { ...given, problem: { code: "limit", message: "x", again: 9 } }), [], "it is tried again without them"); assert.deepEqual(ends("done", { goes: "Games", byItself: "alone", reply: "Round 7." }), []); assert.deepEqual(ends("done", { goes: "Games", byItself: "alone", last: true, reply: "Red or blue?" }), ["Red or blue?"], "nothing more comes by itself"); assert.deepEqual(ends("done", { goes: "Games", byItself: "over", reply: "This is what there is." }), ["This is what there is."]);
});

test("nobody is called for what they did themselves, for steps in between, or for what is old", () => {
	assert.deepEqual(bodies(turn(5, "working"), turn(5, "stopped")), []); assert.deepEqual(bodies(turn(6, "working"), turn(6, "done", { work: work("stopped") })), []);
	assert.deepEqual(bodies(turn(5, "working"), turn(5, "working", { reply: "I look" })), []); assert.deepEqual(bodies(turn(5, "done"), turn(5, "done", { reply: "x" })), []);
	// It is only handed over: its end is told by itself.
	assert.deepEqual(bodies(turn(5, "working"), turn(5, "done", { reply: "Handed over.", steps: [{ id: 1, tool: "hand_over", input: {}, state: "done" }] as unknown as PageTurn["steps"] })), []);
	assert.deepEqual(calls([], [bot([turn(1, "done", { reply: "from before" })])]), [], "a Bot that is new here");
});

const goal = (more: Partial<PageGoal> = {}): PageGoal => ({ id: 4, title: "A shop", state: "open", chief: "ledger", rests: false, aside: false, tasks: [], questions: [], ...more } as unknown as PageGoal);
test("a goal for which nothing goes on without them calls for them: in its chief's last words, and not once more for those", () => {
	const at = [bot([turn(5, "working")])], ended = [bot([turn(5, "done", { reply: "Red or blue?" })])], rests = goal({ rests: true }), called = { id: "rests 4", bot: "ledger", line: 5, title: "Ledger", body: "Red or blue?", waits: true };
	assert.deepEqual(calls(at, ended, [goal()], [rests]), [called]); assert.deepEqual(calls(ended, ended, [rests], [rests]), [], "once"); assert.deepEqual(waiting(ended, [rests]), [called]);
	assert.deepEqual(calls(at, ended, [goal()], [goal()]).map((c) => c.waits), [false], "something still goes on for it");
	// They had it stopped, have turned to something else, or it is over.
	for (const calm of [{ aside: true }, { state: "done" } as const]) assert.deepEqual(waiting(ended, [goal({ rests: true, ...calm })]), []);
	assert.deepEqual(waiting([bot([turn(5, "stopped")])], [rests]).map((c) => c.body), ["\u201cA shop\u201d waits for your word."], "nothing was said");
	assert.deepEqual(waiting(ended, [rests, goal({ id: 9, title: "A game", rests: true })]).map((c) => c.id), ["rests 4", "rests 9"]);
});

test("what could not go on waits for them when it is for a goal, unless it is tried again by itself", () => {
	const failed = (again?: number): PageTurn => turn(7, "failed", { problem: { code: "auth", message: "x", ...(again === undefined ? {} : { again }) } }), its = (bots: PageBot[], goals: PageGoal[]): [string, boolean][] => calls([bot([turn(7, "working")]), bot([turn(8, "working")], [], "nest", "Nest")], bots, [], goals).map((c) => [c.id, c.waits]), nest = bot([turn(8, "working")], [], "nest", "Nest");
	assert.deepEqual(its([bot([failed()]), nest], [goal()]), [["stuck 7", true]], "who leads it"); assert.deepEqual(its([bot([failed()]), nest], []), [["end 7", false]], "for no goal"); assert.deepEqual(its([bot([failed(9)]), nest], [goal()]), []);
	const task = (again?: number): PageGoal => goal({ chief: "nest", tasks: [{ id: 1, title: "Page", state: "failed", bot: "ledger", name: "Ledger", colour: "blue", line: 7, ...(again === undefined ? {} : { again }) }] as unknown as PageGoal["tasks"] });
	assert.deepEqual(its([bot([failed()]), nest], [task()]), [["stuck 7", true]]); assert.deepEqual(its([bot([failed(9)]), nest], [task(9)]), []);
});

test("followed from the outside, with the real Oohki: a card, a yes, an end", async () => {
	const things = newHome(), a = await connected((m) => lastIsResult(m) ? "Written." : /note/.test(lastSaid(m)) ? { tool: "read_file", input: { path: things } } : "Hello."), told: Call[] = [], stop = new AbortController(); let bots: readonly PageBot[] | undefined;
	const following = (async () => { for await (const e of eventsOf(await fetch(`${a.served.url}api/live`, { headers: { authorization: `Bearer ${a.oohki.token}` }, signal: stop.signal }))) { const now = heard(bots ?? [], e); if (bots) told.push(...calls(bots, now)); bots = now; } })().catch(() => {});
	await until(() => bots); await a.ask("say", { text: "Look for my note" }); const [call] = await until(() => told.length ? told : undefined); assert.equal(call!.waits, true); assert.match(call!.body, /^Wants to look into /); assert.equal(waiting(bots!, []).length, 1);
	await a.ask("answer", { card: call!.id, yes: true }); await until(() => told.length === 2); assert.deepEqual([told[1]!.title, told[1]!.body, told[1]!.waits], ["Oohki", "Written.", false]); assert.deepEqual(waiting(bots!, []), []); stop.abort(); await following; await a.close();
});
