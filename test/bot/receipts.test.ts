// What was handed over to another team: who gave it away sees where it stands, and has a line of it once it has ended. No model is asked for that.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Bot, Turn } from "../../src/bot/index.ts";
import { aFolder, until } from "./scripted.ts";
import { begin, BUILDER, CHIEF, crew, give, plan, WAIT, WRITER, type Crew } from "./team.ts";

const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, COOK: Bot = { id: "cook", name: "Cook", role: "You cook.", team: "juno" }, MAX: Bot = { id: "max", name: "Max", role: "You help.", team: "max" };
const ALL = [CHIEF, BUILDER, WRITER, JUNO, COOK, MAX], house = (options: Parameters<typeof crew>[0] = {}): Crew => crew({ bots: ALL, ...options });
const receipts = (c: Crew, bot = "chief"): Turn[] => c.bots.turns(bot, { receipts: true }).filter((t) => t.news?.startsWith("receipt "));
const handed = (c: Crew, bot: string): number => c.bots.turns(bot).find((t) => t.news?.startsWith("handed "))!.id;
const over = (c: Crew, to: string, task: string, more: object = {}): number => c.bots.say("chief", `Let ${to} do it.\n${plan([give(to, task, more)])}`);
const ends = { tool: "end_goal", input: { goal: "g1", checks: [{ met: true, how: "Looked." }, { met: true, how: "Looked." }] } };

test("a small thing: it is worked on, then it is done, and one line of it comes at the end, which no model wrote or reads", async () => {
	const c = house(); c.bots.say("cook", plan([WAIT])); const moved: number[] = []; c.bots.watch((l) => { moved.push(l); }); const line = over(c, "Juno", plan([give("Cook", "Bake it.")], "It is baked.")); await until(() => c.bots.turns("juno").some((t) => t.state === "done")); await until(() => c.bots.turn(line)!.state === "done"); const id = handed(c, "juno");
	assert.equal(c.bots.fateOf(id)!.fate, "works", "Cook has not done it yet"); assert.deepEqual(receipts(c), []); const asked = c.log.length, mine = (): number => c.log.filter((a) => a.system.startsWith("You are Oohki.")).length, before = mine(); await c.bots.stop("cook", c.bots.turns("cook")[0]!.id); await c.bots.quiet();
	assert.ok(c.log.length > asked); assert.equal(mine(), before); const [r, ...more] = receipts(c); assert.deepEqual([r!.state, r!.news, r!.said, r!.reply, more.length], ["done", `receipt ${id}`, "", "", 0]); assert.ok(moved.includes(r!.id)); const is = c.bots.fateOf(id)!; assert.deepEqual([is.fate, is.by], ["done", "juno"]); assert.match(c.bots.turn(is.line)!.news!, /^tasks /, "the last word on it");
	assert.ok(c.bots.turns("chief").every((t) => !t.news?.startsWith("receipt"))); c.clock.now += 7_200_000; await c.say("chief", "Hello."); assert.doesNotMatch(c.log.at(-1)!.system, /receipt/); assert.match(c.log.at(-1)!.system, /They: Let Juno do it/); assert.equal(receipts(c).length, 1); await c.bots.close();
});

test("a goal: it waits for the person, goes on, and is reached; after a restart it is not told twice", async () => {
	const c = house(), folder = aFolder(); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await c.yes(); await c.bots.quiet(); const line = over(c, "Juno", plan([folder.look], "What kind of games?"), { goal: "g1" }); await until(() => c.bots.turns("juno")[0]?.state === "waiting"); const id = handed(c, "juno");
	assert.equal(c.bots.fateOf(id)!.fate, "waits", "a card is open"); await c.yes("juno"); await c.bots.quiet(); assert.equal(c.bots.turn(line)!.state, "done"); assert.equal(c.bots.fateOf(id)!.fate, "waits", "it asks, and nothing goes on"); assert.deepEqual(receipts(c), []);
	c.bots.teamOf("juno")!.hold(1); assert.equal(c.bots.fateOf(id)!.fate, "rests"); c.clock.now += 1_000; await c.say("juno", plan([ends], "There is a page.")); await until(() => receipts(c).length); assert.equal(c.bots.fateOf(id)!.fate, "done"); assert.equal(c.bots.turn(c.bots.fateOf(id)!.line)!.reply, "There is a page."); await c.bots.close();
	const again = house({ home: c.home, clock: c.clock }); again.bots.start(); again.bots.look(); await again.bots.quiet(); assert.equal(receipts(again).length, 1); await again.bots.close();
});

test("what the person ends there is no news here, and neither is what comes back", async () => {
	const c = house(); c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await c.yes(); await c.bots.quiet(); over(c, "Juno", "Go on with it.", { goal: "g1" }); await c.bots.quiet(); const id = handed(c, "juno"); c.bots.teamOf("juno")!.stop(1); assert.equal(c.bots.fateOf(id)!.fate, "stopped"); await c.bots.quiet(); assert.deepEqual(receipts(c), []); await c.bots.close();
	const d = house(); d.bots.say("chief", plan([begin({ team: [{ name: "Builder" }] })])); await d.yes(); await d.bots.quiet(); over(d, "Juno", "Go on with it.", { goal: "g1" }); await d.bots.quiet(); d.bots.say("juno", `Give it back to Oohki.\n${plan([give("Oohki", "It is yours again.", { goal: "g1" })])}`); await d.bots.quiet(); assert.equal(d.bots.fateOf(handed(d, "juno")), undefined);
	await d.say("chief", plan([ends])); assert.deepEqual(receipts(d), []); assert.equal(receipts(d, "juno").length, 1, "Juno gave it away last"); await d.bots.close();
});

test("two teams in one line are two hand-overs, and each has its own end", async () => {
	const c = house(); await c.say("chief", `Juno bakes, Max drives.\n${plan([give("Juno", plan([], "Baked.")), give("Max", plan([], "Driven."))])}`); const all = receipts(c).map((r) => c.bots.fateOf(Number(r.news!.split(" ")[1]))!); assert.deepEqual(all.map((x) => [x.by, x.fate, c.bots.turn(x.line)!.reply]).sort(), [["juno", "done", "Baked."], ["max", "done", "Driven."]]); await c.bots.close();
});

test("what was handed over before there were receipts gets none now", async () => {
	const c = house(); over(c, "Juno", plan([WAIT])); await until(() => c.bots.turns("juno")[0]?.steps.length); await c.bots.close(0); const db = new DatabaseSync(path.join(c.home, "oohki.sqlite")); db.exec("UPDATE line SET handed = json_remove(handed, '$.line') WHERE handed IS NOT NULL"); db.close();
	const d = house({ home: c.home, clock: c.clock }); await d.bots.stop("juno", d.bots.turns("juno")[0]!.id); d.bots.start(); await d.bots.quiet(); assert.deepEqual(receipts(d), []); await d.bots.close();
});
