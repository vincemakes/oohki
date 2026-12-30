// What holds whatever the work is, kept once and known to every Bot.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { gate, set, until, type Call, type Script, type Set } from "./scripted.ts";

const ALL = "What all their Bots know of them", OWN = "What you keep about them", FIRM = "My firm is called Harbour Ltd.", NO_ADS = "There is no money for ads.", FISH = "I eat no fish.";
const remember = (input: Record<string, unknown>): Call => ({ tool: "remember", input });
/** Does these calls for the line it is given, one after another. */
const doing = (plan: Record<string, Call[]>): Script => ({ line, step }) => plan[line]?.[step] ?? "ok";
const two = (script: Script, options: Parameters<typeof set>[1] = {}): Set => { const s = set(script, options); if (s.bots.list().length < 2) s.bots.create({ id: "ledger", name: "Ledger", role: "You keep the books." }); return s; };
const say = async (s: Set, bot: string, text: string) => { const id = s.bots.say(bot, text); await s.bots.quiet(); return s.bots.turn(id)!; };
const kept = (s: Set, bot = "nest") => s.bots.facts(bot).map((f) => [f.n, f.quote]);
/** What it was told at the start, by the headings. */
const told = async (s: Set, bot: string): Promise<{ readonly all: string; readonly own: string; readonly system: string }> => { await say(s, bot, "so?"); const { system } = s.log.at(-1)!, under = (head: string) => system.split("\n\n").find((x) => x.startsWith(head)) ?? ""; return { all: under(ALL), own: under(OWN), system }; };

test("what holds whatever the work is, is said to one Bot and known to all, at their next line; the rest stays with that one", async () => {
	const s = two(doing({ [FIRM]: [remember({ quote: FIRM, for_all: true })], [FISH]: [remember({ quote: FISH })] })); await say(s, "ledger", "hello"); const { steps: [step] } = await say(s, "nest", FIRM); await say(s, "nest", FISH);
	assert.deepEqual([step!.state, step!.agreed, step!.result], ["done", undefined, "Kept for all their Bots as [10001]."]); assert.equal(fs.readFileSync(path.join(s.home, "memory/10001.md"), "utf8"), "---\nsaid: 2026-12-23\nline: 2\n---\nMy firm is called Harbour Ltd.\n");
	const its = await told(s, "ledger"); assert.match(its.all, /\[10001\] \(2026-12-23\) My firm is called Harbour Ltd\./); assert.ok(!its.system.includes(FISH)); assert.equal(its.own, ""); assert.deepEqual([kept(s), kept(s, "ledger")], [[[1, FISH], [10001, FIRM]], [[10001, FIRM]]]);
	const before = s.log.at(-1)!.system; await told(s, "ledger"); assert.equal(s.log.at(-1)!.system, before, "once: then its stretch goes on");
	// It is nobody's own: the Bot that heard it can go, and one that comes later knows it.
	s.bots.dismiss("nest"); s.bots.create({ id: "scout", name: "Scout", role: "You look around." }); assert.match((await told(s, "scout")).all, /Harbour/); await s.bots.close();
});

test("taken back or changed by one, it is so for all, also for one that was at work just then", async () => {
	const g = gate(), s = two(async (asked) => { if (asked.line === "wait") await g.shut; return doing({ [FIRM]: [remember({ quote: FIRM, for_all: true })], "It is Pier Ltd now.": [remember({ quote: "It is Pier Ltd now.", for_all: true, replaces: [10001] })] })(asked); });
	await say(s, "nest", FIRM); await told(s, "ledger"); s.bots.say("ledger", "wait"); await until(() => s.log.at(-1)!.line === "wait"); const id = s.bots.say("nest", "It is Pier Ltd now."); await until(() => s.bots.turn(id)!.state === "done"); g.open(); await s.bots.quiet();
	const after = await told(s, "ledger"); assert.match(after.all, /\[10002\].*Pier/); assert.ok(!after.system.includes("Harbour")); const { execution } = s.bots.turn(id)!.steps[0]!;
	assert.equal(s.bots.undoMemory(execution!), true); assert.match((await told(s, "ledger")).all, /\[10001\].*Harbour/); assert.equal(s.bots.forget("ledger", 10001), true); assert.equal((await told(s, "nest")).all, ""); assert.equal(s.bots.restore("nest", 10001), true); assert.match((await told(s, "ledger")).all, /Harbour/); await s.bots.close();
});

test("the person turns what one Bot knows into what all know, and back: it was still said when it was said", async () => {
	const s = two(doing({ [NO_ADS]: [remember({ quote: NO_ADS })] })); await say(s, "nest", NO_ADS); s.clock.now += 24 * 3_600_000; assert.equal(s.bots.correct("nest", 1, { quote: NO_ADS, all: true }), true); assert.deepEqual([kept(s), kept(s, "ledger")], [[[10001, NO_ADS]], [[10001, NO_ADS]]]);
	assert.match((await told(s, "ledger")).all, /\(2026-12-23\) There is no money/); assert.match((await told(s, "nest")).system, /They: There is no money for ads\./, "their line is still theirs");
	assert.equal(s.bots.correct("ledger", 10001, { quote: "There is a little money for ads." }), true); assert.deepEqual(kept(s), [[10002, "There is a little money for ads."]], "other words, and still for all");
	assert.equal(s.bots.correct("nest", 10002, { quote: "There is a little money for ads.", all: false }), true); assert.deepEqual([kept(s), kept(s, "ledger")], [[[2, "There is a little money for ads."]], []]); assert.equal((await told(s, "ledger")).all, ""); await s.bots.close();
});

test("the same is not kept twice: not by one Bot for itself when all know it, and its own goes when all are to know", async () => {
	const s = two(doing({ [FIRM]: [remember({ quote: FIRM })], "Tell the others.": [remember({ quote: FIRM, for_all: true })], [NO_ADS]: [remember({ quote: NO_ADS, for_all: true })] })); await say(s, "nest", FIRM);
	const { steps: [step] } = await say(s, "nest", "Tell the others."); assert.deepEqual([step!.agreed, step!.result], [undefined, "Kept for all their Bots as [10001]. [1] no longer holds."]); assert.deepEqual(kept(s), [[10001, FIRM]]);
	assert.equal((await say(s, "ledger", FIRM)).steps[0]!.result, "Already kept as [10001]."); assert.deepEqual(kept(s, "ledger"), [[10001, FIRM]]); await s.bots.close();
});

test("what one Bot keeps for itself cannot push out what all know", async () => {
	const s = two(doing({ [FIRM]: [remember({ quote: FIRM, for_all: true })] })), dir = path.join(s.home, "bots/nest/memory"); for (let n = 101; n <= 150; n++) fs.writeFileSync(path.join(dir, `${n}.md`), `Rule ${n} holds.\n`);
	assert.equal((await say(s, "nest", FIRM)).steps[0]!.result, "Kept for all their Bots as [10001].", "there is room"); s.clock.now += 2 * 3_600_000; const { all, own } = await told(s, "nest"); assert.match(all, /Harbour/); assert.match(own, /\(10 older ones: use recall\)/); await s.bots.close();
});
