// A goal as the page sees it: the card, who is on what, what waits for the person, stop and go on.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { PageGoal } from "../../src/app/api.ts";
import { newHome, until } from "../bot/scripted.ts";
import { talker } from "../harness/stand.ts";
import { app, connected, ended, lastSaid, service, standsFor, type Page } from "./page.ts";

type Said = { role: string; content: unknown }[];
const GOAL = { title: "Games", what: "A site with small games.", done_when: ["There is a page"], team: [{ name: "Builder", does: "builds" }] };
/** Of the calls a line asks for, the next one that has no result yet. A task may ask for some too. */
const does = (after: (round: number) => string | { tool: string; input: object } = () => "Red or blue?") => { let round = 0; return (m: Said) => {
	const said = lastSaid(m), done = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
	if (/What the others say below|The person lets it go on|Do the next piece of it/.test(said)) return done ? "ok" : after(++round);
	return (JSON.parse(/^do: (\[.*\])$/m.exec(said)?.[1] ?? "[]") as { tool: string; input: object }[])[done] ?? "Done.";
}; };
/** Asks the person, on every system: commands are run on a Mac only. */
const LOOK = { tool: "read_file", input: { path: newHome() } };
const plan = (...calls: object[]) => `do: ${JSON.stringify(calls)}`, begin = { tool: "begin_goal", input: GOAL }, give = (task: string, more: object = {}) => ({ tool: "give_task", input: { to: "Builder", title: "Page", task, ...more } });
const goalsOf = (p: Page): readonly PageGoal[] => (p.events.findLast((e) => e.type === "goals" || e.type === "state") as { goals: readonly PageGoal[] }).goals;
const goal = (p: Page, is: (g: PageGoal) => boolean) => until(() => goalsOf(p).find(is));
const cardOf = (p: Page, id: number) => until(() => p.turns.get(id)?.steps.find((s) => s.card));

test("the card says what a yes begins; then the Bot is there, its task is seen as such on both sides, and the goal waits", async () => {
	const shown: string[] = [], a = await connected(does(), { reveal: (f) => { shown.push(f); } }), p = await a.page(), { id } = await a.ask("say", { text: plan(begin, give(plan(LOOK))) }), step = await cardOf(p, id);
	assert.deepEqual(step.plan, { title: "Games", what: GOAL.what, doneWhen: GOAL.done_when, most: 24, hours: null, sites: [], folders: [], team: [{ name: "Builder", job: "Builder", does: "builds", colour: "blue", fresh: true }] }); assert.equal(step.place, "Games"); assert.equal(p.events.some((e) => e.type === "bot"), false);
	await a.ask("answer", { card: step.card!, yes: true }); const bot = await until(() => p.events.find((e) => e.type === "bot")) as Extract<Page["events"][number], { type: "bot" }>; assert.deepEqual([bot.bot.id, bot.bot.name, bot.bot.does, bot.bot.colour], ["builder", "Builder", "builds", "blue"]);
	const wants = await goal(p, (g) => g.tasks[0]?.state === "waiting"), { line } = wants.tasks[0]!; assert.deepEqual({ ...wants.tasks[0], line: 0 }, { bot: "builder", name: "Builder", colour: "blue", id: 1, title: "Page", state: "waiting", line: 0 }); assert.equal(wants.rests, false);
	const given = p.turns.get(line!)!; assert.equal(given.said, "Page"); assert.deepEqual([given.given!.by.name, given.given!.goal], ["Oohki", "Games"]); assert.match(given.given!.task, /^do: /, "the task as it was given, without what Oohki said around it");
	await a.ask("answer", { bot: "builder", card: (await cardOf(p, line!)).card!, yes: false }); const g = await goal(p, (g) => g.rests); assert.deepEqual([g.used, g.most, g.tasks[0]!.state], [1, 24, "done"]); const back = [...p.turns.values()].find((t) => t.back)!; assert.deepEqual([back.said, back.back![0]!.says, back.reply], ["Page", "Done.", "Red or blue?"]);
	assert.equal((await a.ask("showGoal", { goal: 1 })).ok, true); assert.match(shown[0]!, /goals\/g1$/); assert.equal((await a.ask("showGoal", { goal: 2 })).ok, false); assert.equal((await a.ask("dismiss", { bot: "builder" })).ok, false, "it is in on something that is open"); assert.deepEqual((await a.ask("find", { text: "belongs to all" })).found, []); await a.close();
});

test("the card says which goal ends with the yes and which stay open, and then the page shows it as that", async () => {
	const a = await connected(does()), p = await a.page(), put = async (more: object) => { const { id } = await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, ...more } }) }), step = await cardOf(p, id); return { card: step.card!, says: [step.plan!.instead, step.plan!.beside] }; }, yes = async (card: string) => { await a.ask("answer", { card, yes: true }); await a.oohki.bots.quiet(); };
	const one = await put({}); assert.deepEqual(one.says, [undefined, undefined], "nothing to say when there is no other"); await yes(one.card);
	const two = await put({ title: "Music" }); assert.deepEqual(two.says, [undefined, ["Games"]]); await yes(two.card);
	const three = await put({ title: "Apps", instead_of: "g1" }); assert.deepEqual(three.says, ["Games", ["Music"]]); await yes(three.card);
	// The page hears of it a moment after the Bots are quiet, and of all of them at once.
	await goal(p, (g) => g.title === "Apps"); assert.deepEqual(goalsOf(p).map((g) => [g.title, g.state]).sort(), [["Apps", "open"], ["Games", "replaced"], ["Music", "open"]]); await a.close();
});

test("let go on, ended with its conditions, and seen so also by a page that is opened later", async () => {
	const a = await connected(does((round) => round < 2 ? "Shall I?" : { tool: "end_goal", input: { goal: "g1", checks: [{ met: false, how: "There is none." }] } })), p = await a.page(), { id } = await a.ask("say", { text: plan(begin, give("Make it.")) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true });
	await goal(p, (g) => g.rests); assert.equal((await a.ask("further", { goal: 1 })).ok, true); assert.equal((await a.ask("further", { goal: 9 })).ok, false); assert.equal((await a.ask("further", { goal: "g1" as never })).status, 400); await goal(p, (g) => g.state === "missed");
	const on = [...p.turns.values()].find((t) => t.goes)!, step = (await until(() => p.turns.get(on.id)?.steps.find((s) => s.ended))).ended!; assert.equal(on.said, "Games"); assert.deepEqual([step.state, step.title, step.doneWhen, step.checks], ["missed", "Games", GOAL.done_when, [{ met: false, how: "There is none." }]]);
	await a.oohki.bots.quiet(); const later = await a.page(); assert.deepEqual(goalsOf(later), goalsOf(p)); assert.equal((await a.ask("dismiss", { bot: "builder" })).ok, true); await a.close();
});

test("each of them has its colour on the card already, and gets that one with the yes, also when there are more than colours", async () => {
	const a = await connected(does()), p = await a.page(); await a.ask("hire", { name: "Tester", does: "tries it", colour: "coral" }); const team = ["Studio", "Web", "Tester", "Pay", "Growth", "Words", "Sound", "Art"].map((name) => ({ name, does: "helps" })), step = await cardOf(p, (await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team } }) })).id);
	const shown = step.plan!.team.map((b) => [b.name, b.colour]); assert.deepEqual(shown.slice(0, 6), [["Studio", "blue"], ["Web", "green"], ["Tester", "coral"], ["Pay", "violet"], ["Growth", "orange"], ["Words", "pink"]]); assert.ok(shown.every(([, colour]) => colour !== "ink"), "that is the chief's");
	await a.ask("answer", { card: step.card!, yes: true }); await until(() => a.oohki.faces().length === 9); assert.deepEqual(team.map(({ name }) => [name, a.oohki.who(name.toLowerCase()).colour]), shown); await a.close();
});

test("on what each of them works is chosen on the card: for a new one from its first line on, for one that is there from now on, and only with a yes that counts", async () => {
	const s = talker(), HARD = { source: "claude", model: "opus", effort: "high" }, SOFT = { source: "claude", model: "sonnet" }, team = [...GOAL.team, { name: "Tester" }], handed = () => s.calls().map(({ args }) => [args[args.indexOf("--model") + 1], args.includes("--effort") ? args[args.indexOf("--effort") + 1] : undefined]);
	const web = await service("sk-good-key-123", does()); let a = await app({ runners: [s.runner] }), p = await a.page(); await a.ask("connect", { source: "other", address: web.at, key: "sk-good-key-123", model: "small" }); await a.ask("hire", { name: "Tester", does: "tries it", colour: "green" }); await a.ask("connect", { bot: "tester", ...SOFT, effort: "low" });
	const card = async () => (await cardOf(p, (await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team } }, give("Make it."), { tool: "give_task", input: { to: "Tester", title: "Try", task: "Try it." } }) })).id)), first = await card();
	assert.deepEqual(first.plan!.team, [{ name: "Builder", job: "Builder", does: "builds", colour: "blue", fresh: true }, { name: "Tester", job: "Tester", does: "tries it", colour: "green", fresh: false, model: { ...SOFT, effort: "low" } }]);
	const pick = (card: string, name: string, runs: object) => a.ask("connect", { card, name, ...SOFT, ...runs }), on = async (id: string) => (await until(() => { const t = [...p.turns.values()].at(-1)!, x = t.steps.find((y) => y.card === id); return x?.plan; })).team.map((b) => b.model ?? null);
	for (const [name, runs, code] of [["Builder", { ...HARD, effort: "highest" }, "no_effort"], ["Builder", { ...HARD, model: "--resume" }, "no_model"], ["Builder", { source: "other", address: "http://127.0.0.1:9/v1", model: "small" }, "unreachable"], ["Nobody", HARD, "late"]] as const) assert.equal((await pick(first.card!, name, runs)).error!.code, code);
	assert.ok((await pick(first.card!, "Tester", HARD)).ok); await until(async () => (await on(first.card!))[1]?.effort === "high"); assert.equal(a.oohki.who("tester").model!.effort, "low", "it is only on the card so far"); assert.equal((await a.ask("answer", { card: first.card!, yes: false })).ok, true); assert.equal((await pick(first.card!, "Tester", HARD)).error!.code, "late"); assert.equal((await a.ask("answer", { card: first.card!, yes: true })).ok, false);
	assert.deepEqual(a.oohki.who("tester").model, { ...SOFT, effort: "low" }, "a no changes nothing, and neither does a yes that came too late");
	await a.oohki.bots.quiet(); const second = await card(), before = handed().length; assert.deepEqual(second.plan!.team.map((b) => b.model ?? null), [null, { ...SOFT, effort: "low" }], "and nothing of it is on the next card"); await pick(second.card!, "Builder", SOFT); await pick(second.card!, "Builder", HARD); await pick(second.card!, "Tester", {}); await until(async () => (await on(second.card!)).every((m) => m && m.effort !== "low"));
	const later = await a.page(); assert.deepEqual(later.state().bots[0]!.turns.at(-1)!.steps[0]!.plan!.team.map((b) => b.model), [HARD, SOFT], "a page that is opened later shows it too"); assert.equal((await a.ask("answer", { card: second.card!, yes: true })).ok, true); assert.deepEqual(a.oohki.who("tester").model, SOFT);
	// Oohki goes down before the Bot is made, or just after it.
	await a.close(); a = await app({ home: a.home, keys: a.keys, runners: [s.runner] }); p = await a.page(); await goal(p, (g) => g.rests); assert.deepEqual(a.oohki.who("builder").model, HARD); assert.deepEqual(handed().slice(before).sort(), [["opus", "high"], ["sonnet", undefined]]); await a.close(); web.close();
});

test("what the person said of a Bot's model is on the card as the chief wrote it down; they can still choose another; and what there is not is no card", async () => {
	const s = talker(), a = await connected(does(), { runners: [s.runner] }), p = await a.page(); await a.ask("models", {}); for (const name of ["Player", "Reader"]) { await a.ask("hire", { name, does: "x", colour: "blue" }); await a.ask("connect", { bot: name.toLowerCase(), source: "claude", model: "sonnet", effort: "low" }); }
	const put = (team: object[]) => a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team } }) }), builder = { name: "Builder", does: "builds" }, bad = await ended(p, (await put([{ ...builder, model: "opus 5.6" }])).id); assert.equal(bad.steps[0]!.state, "failed"); assert.equal(bad.steps[0]!.card, undefined);
	const step = await cardOf(p, (await put([{ ...builder, model: "Opus 5.5", effort: "high" }, { name: "Player", effort: "max" }, { name: "Reader" }, { name: "Writer", does: "writes", model: "sonnet" }])).id), card = step.card!; assert.deepEqual(step.plan!.team.map((b) => [b.model?.model, b.model?.effort]), [["opus", "high"], ["sonnet", "max"], ["sonnet", "low"], ["sonnet", undefined]]);
	assert.ok((await a.ask("share", { bot: "oohki", card, name: "Reader" })).ok); assert.ok((await a.ask("share", { bot: "oohki", card, name: "Writer" })).ok); await a.ask("answer", { card, yes: true }); await until(() => a.oohki.faces().length === 5);
	assert.deepEqual(["builder", "player", "reader", "writer"].map((id) => a.oohki.who(id).model), [{ source: "claude", model: "opus", effort: "high" }, { source: "claude", model: "sonnet", effort: "max" }, null, null]); await a.close();
});

test("called off, what is under way ends and the goal says so", async () => {
	const a = await connected(does()), p = await a.page(), { id } = await a.ask("say", { text: plan(begin, give(plan(LOOK))) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); const { tasks } = await goal(p, (g) => g.tasks[0]?.state === "waiting");
	assert.equal((await a.ask("callOff", { goal: 1 })).ok, true); assert.equal((await a.ask("callOff", { goal: 1 })).ok, false); const g = await goal(p, (g) => g.state === "stopped"); assert.equal(g.tasks[0]!.state, "stopped"); await ended(p, tasks[0]!.line!, "stopped"); await a.oohki.bots.quiet(); assert.equal([...p.turns.values()].some((t) => t.back), false); await a.close();
});

test("held, it stays open and asks for nothing; let go on it does, and called off it has ended", async () => {
	const a = await connected(does()), p = await a.page(), { id } = await a.ask("say", { text: plan(begin, give(plan(LOOK))) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await goal(p, (g) => g.tasks[0]?.state === "waiting" && !g.aside);
	assert.equal((await a.ask("hold", { goal: 1 })).ok, true); assert.equal((await a.ask("hold", { goal: 9 })).ok, false); const g = await goal(p, (g) => g.aside); assert.deepEqual([g.state, g.rests, g.tasks[0]!.state], ["open", true, "stopped"]); await a.oohki.bots.quiet(); assert.equal([...p.turns.values()].some((t) => t.back), false);
	assert.equal((await a.ask("further", { goal: 1 })).ok, true); await goal(p, (g) => !g.aside); assert.equal((await a.ask("callOff", { goal: 1 })).ok, true); await goal(p, (g) => g.state === "stopped" && !g.rests && !g.aside); await a.close();
});

test("work that a Bot hands to a program for its task is a part of the task", async () => {
	const { stand, todo } = await import("../harness/stand.ts"), s = stand(), a = await connected(does(), { harnesses: [s.harness] }), p = await a.page(), folder = path.join(fs.realpathSync(a.home), "oohki/goals/g1");
	const { id } = await a.ask("say", { text: plan(begin, give(plan({ tool: "hand_over", input: { to: "claude", title: "Write it", task: todo({ write: "page.html" }, { says: "Written." }), folder } }))) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true });
	const { line } = (await goal(p, (g) => g.tasks[0]?.state === "waiting")).tasks[0]!; await a.ask("answer", { bot: "builder", card: (await cardOf(p, line!)).card!, yes: true }); await goal(p, (g) => g.rests);
	assert.equal(fs.existsSync(path.join(folder, "page.html")), true); const of = [...p.turns.values()].filter((t) => t.given || t.work || t.back).map((t) => t.given ? "given" : t.work ? "work" : "back"); assert.deepEqual(of, ["given", "work", "back"], "the chief is told only when the program has ended and the Bot has answered"); await a.close();
});

test("Bots on one goal that reach the limit together are kept, also over a restart, and all go on when the person allows more", async (t) => {
	const M = 1_000_000, KEY = "sk-good-key-123", look = plan(LOOK), team = [...GOAL.team, { name: "Tester", does: "tries it" }], s = await service(KEY, does()); s.says.lists = [{ id: "deepseek-flash" }]; standsFor(t, "https://api.deepseek.com", s.at);
	let a = await app(); const { home, keys } = a; await a.ask("connect", { source: "deepseek", key: KEY, model: "deepseek-flash" }); await a.ask("limit", { day: null, month: null }); let p = await a.page();
	s.says.used = { prompt_tokens: 8 * M, completion_tokens: 0 }; await ended(p, (await a.ask("say", { text: "one" })).id); s.says.used = { prompt_tokens: 0, completion_tokens: 0 };
	const { id } = await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team } }, give(look), { tool: "give_task", input: { to: "Tester", title: "Try", task: look } }) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await ended(p, id);
	const { tasks } = await goal(p, (g) => g.tasks.length === 2 && g.tasks.every((x) => x.state === "waiting")); await a.ask("limit", { day: 1, month: null }); const before = s.heard.length;
	for (const x of tasks) await a.ask("answer", { bot: x.bot, card: (await cardOf(p, x.line!)).card!, yes: false });
	const kept = (g: PageGoal): boolean => g.tasks.every((x) => x.state === "failed" && x.problem === "spent_day"), g = await goal(p, kept); assert.deepEqual([g.state, g.rests, g.used], ["open", false, 2]); await a.oohki.bots.quiet(); assert.equal([...p.turns.values()].some((x) => x.back), false, "nobody is told that it has ended"); await a.close();
	a = await app({ home, keys }); p = await a.page(); await goal(p, kept); await a.oohki.bots.quiet(); assert.equal(s.heard.length, before, "nothing was asked for at the limit"); assert.equal(goalsOf(p)[0]!.state, "open");
	await a.ask("limit", { day: 100, month: null }); const on = await goal(p, (g) => g.rests); assert.deepEqual([on.state, on.tasks.map((x) => [x.state, x.problem])], ["open", [["done", undefined], ["done", undefined]]]); await a.oohki.bots.quiet(); assert.deepEqual([...p.turns.values()].filter((x) => x.back).map((x) => [x.back!.length, x.reply]), [[2, "Red or blue?"]], "the chief hears of both, once"); await a.close(); s.close();
});

test("the chief that reaches the limit with the report in hand goes on with it later; a goal stopped at the limit stays stopped", async (t) => {
	const KEY = "sk-good-key-123", s = await service(KEY, does()); s.says.lists = [{ id: "deepseek-flash" }]; s.says.used = { prompt_tokens: 0, completion_tokens: 0 }; standsFor(t, "https://api.deepseek.com", s.at);
	const a = await app(); await a.ask("connect", { source: "deepseek", key: KEY, model: "deepseek-flash" }); await a.ask("limit", { day: 1, month: null }); const p = await a.page(), look = plan(LOOK), no = async (g: PageGoal, n: number) => a.ask("answer", { bot: "builder", card: (await cardOf(p, g.tasks[n]!.line!)).card!, yes: false });
	const { id } = await a.ask("say", { text: plan(begin, give(look)) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await ended(p, id); const first = await goal(p, (g) => g.tasks[0]?.state === "waiting");
	s.says.used = { prompt_tokens: 8_000_000, completion_tokens: 0 }; await no(first, 0); const back = await until(() => [...p.turns.values()].find((x) => x.back && x.state === "failed")); assert.equal(back.problem!.code, "spent_day"); const g = await goal(p, (g) => g.tasks[0]!.state === "done"); assert.deepEqual([g.state, g.rests], ["open", false]);
	s.says.used = { prompt_tokens: 0, completion_tokens: 0 }; await a.ask("limit", { day: 3, month: null }); /* the 8 million cost $1.20, and $2.40 at the hours when this model is dearer */ assert.equal((await ended(p, back.id)).back![0]!.says, "Done."); await goal(p, (g) => g.rests); assert.equal([...p.turns.values()].filter((x) => x.back).length, 1);
	const again = await a.ask("say", { text: plan(give(look, { goal: "g1" })) }); await ended(p, again.id); const second = await goal(p, (g) => g.tasks[1]?.state === "waiting"); await a.ask("limit", { day: 1, month: null }); await no(second, 1); await goal(p, (g) => g.tasks[1]!.problem === "spent_day"); const before = s.heard.length;
	assert.equal((await a.ask("callOff", { goal: 1 })).ok, true); await a.ask("limit", { day: 100, month: null }); await a.oohki.bots.quiet(); const over = await goal(p, (g) => g.state === "stopped"); assert.equal(over.tasks[1]!.state, "stopped"); assert.equal(s.heard.length, before, "nobody goes on with what was stopped"); await a.close(); s.close();
});

test("one stands still: what the other has done is seen where the chief was told, and how it is with the first now; given to another, both sides say so", async () => {
	const clock = { now: Date.UTC(2026, 11, 24, 9) }, two = { ...begin, input: { ...GOAL, team: [{ name: "Builder", does: "builds" }, { name: "Writer", does: "writes" }] } }, a = await connected(does((round) => round > 1 ? "Good." : "Builder waits for you."), { now: () => clock.now }), p = await a.page(), { bots } = a.oohki;
	const { id } = await a.ask("say", { text: plan(two, give(plan(LOOK)), { tool: "give_task", input: { to: "Writer", title: "Text", task: "Write it." } }) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); await goal(p, (g) => g.tasks[0]?.state === "waiting" && g.tasks[1]?.state === "done"); await until(() => bots.turn(id)!.state === "done");
	bots.look(); clock.now += 360_000; bots.look(); const told = await until(() => [...p.turns.values()].find((t) => t.back && t.state === "done")), rows = (): unknown => p.turns.get(told.id)!.back!.map((t) => [t.title, t.name, t.state, t.says]); assert.deepEqual(rows(), [["Page", "Builder", "waiting", undefined], ["Text", "Writer", "done", "Done."]]); assert.deepEqual([told.said, told.reply], ["Page, Text", "Builder waits for you."]);
	clock.now += 1_000; await a.ask("say", { text: plan({ tool: "give_task", input: { to: "Writer", title: "Page", task: "Make it.", goal: "g1", instead_of: 1 } }) }); const g = await goal(p, (g) => g.rests); assert.deepEqual(g.tasks.map((t) => [t.name, t.state]), [["Builder", "stopped"], ["Writer", "done"], ["Writer", "done"]]);
	const first = await until(() => [...p.turns.values()].find((t) => t.given?.instead)); assert.deepEqual([first.state, first.given!.instead, first.given!.by.name, first.steps[0]!.state], ["stopped", "Writer", "Oohki", "stopped"]); await until(() => p.turns.get(told.id)!.back![0]!.state === "stopped"); assert.deepEqual(rows(), [["Page", "Builder", "stopped", undefined], ["Text", "Writer", "done", "Done."]]); await a.close();
});

test("the time is over while a card waits: the goal ends, and nobody is told that they stopped it", async () => {
	const clock = { now: Date.UTC(2026, 11, 24, 9) }, a = await connected(does(() => ({ tool: "end_goal", input: { goal: "g1", checks: [{ met: false, how: "There is none." }] } })), { now: () => clock.now }), p = await a.page(), { bots } = a.oohki, { id } = await a.ask("say", { text: plan({ ...begin, input: { ...GOAL, hours: 1 } }, give(plan(LOOK))) });
	await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); const { line } = (await goal(p, (g) => g.tasks[0]?.state === "waiting")).tasks[0]!; await until(() => bots.turn(id)!.state === "done"); clock.now += 3_660_000; bots.look(); clock.now += 660_000; bots.look();
	await goal(p, (g) => g.state === "missed" && g.tasks[0]!.state === "limit"); const turn = await until(() => { const t = p.turns.get(line!); return t?.state === "limit" ? t : undefined; }); assert.equal(turn.steps[0]!.state, "stopped"); assert.equal(turn.given!.instead, undefined); await a.close();
});

test("the chief ends the goal while one stands still: the page says that this is not finished, and not that they stopped it", async () => {
	const clock = { now: Date.UTC(2026, 11, 24, 9) }, a = await connected(does(() => ({ tool: "end_goal", input: { goal: "g1", checks: [{ met: true, how: "Opened it." }] } })), { now: () => clock.now }), p = await a.page(), { bots } = a.oohki;
	const { id } = await a.ask("say", { text: plan({ ...begin, input: { ...GOAL, team: [...GOAL.team, { name: "Writer", does: "writes" }] } }, give(plan(LOOK)), { tool: "give_task", input: { to: "Writer", title: "Text", task: "Write it." } }) }); await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); const { line } = (await goal(p, (g) => g.tasks[0]?.state === "waiting" && g.tasks[1]?.state === "done")).tasks[0]!; await until(() => bots.turn(id)!.state === "done");
	bots.look(); clock.now += 360_000; bots.look(); await goal(p, (g) => g.state === "done" && g.tasks[0]!.state === "limit"); const turn = await until(() => { const t = p.turns.get(line!); return t?.state === "limit" ? t : undefined; }); assert.equal(turn.steps[0]!.state, "stopped");
	const told = await until(() => [...p.turns.values()].find((t) => t.back && t.state === "done" && t.back[0]!.state === "limit")); assert.deepEqual(told.back!.map((t) => [t.title, t.state]), [["Page", "limit"], ["Text", "done"]]); await a.close();
});

test("a goal of the chief alone: the card names nobody else, each piece counts, and the last word on it is known as that", async () => {
	let n = 0; const a = await connected(does(() => ++n < 2 ? { tool: "write_file", input: { path: "one.txt", content: "x" } } : "Red or blue?")), p = await a.page(), { id } = await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team: undefined } }) }), step = await cardOf(p, id);
	assert.deepEqual([step.plan!.team, step.plan!.most], [[], 24]); await a.ask("answer", { card: step.card!, yes: true }); const g = await goal(p, (x) => x.rests && x.used === 2); assert.deepEqual([g.team, g.tasks, g.most], [[], [], 24]); await a.oohki.bots.quiet();
	const rounds = await until(() => { const all = [...p.turns.values()].filter((x) => x.byItself === "alone" && x.state === "done"); return all.length === 2 ? all : undefined; }); assert.deepEqual(rounds.map((x) => [x.last ?? false, x.reply]), [[false, "ok"], [true, "Red or blue?"]]);
	const { id: word } = await a.ask("say", { text: "Never mind." }); await ended(p, word); await a.close();
});

test("while a day is set for it, the page is told when it goes on; taken off by the person, it is their turn", async () => {
	const clock = { now: Date.parse("2026-12-24T09:00:00") }, a = await connected(does(() => "Nothing to do until then."), { now: () => clock.now }), p = await a.page(), set = { tool: "schedule", input: { title: "The numbers", task: "Look at them.", date: "2026-12-28", time: "09:00" } }, { id } = await a.ask("say", { text: plan({ tool: "begin_goal", input: { ...GOAL, team: undefined } }, set) });
	await a.ask("answer", { card: (await cardOf(p, id)).card!, yes: true }); const g = await goal(p, (x) => !!x.comes); assert.deepEqual([g.comes, g.rests, g.aside], [{ title: "The numbers", at: Date.parse("2026-12-28T09:00:00") }, false, false]); await a.oohki.bots.quiet();
	assert.equal((await a.ask("time", { bot: "oohki", id: 1, what: "pause" })).ok, true); await goal(p, (x) => x.rests && !x.comes); assert.equal((await a.ask("time", { bot: "oohki", id: 1, what: "on" })).ok, true); await goal(p, (x) => !!x.comes);
	assert.equal((await a.ask("time", { bot: "oohki", id: 1, what: "remove" })).ok, true); await goal(p, (x) => x.rests && !x.comes); await a.close();
});
