// How what a Bot keeps stays short, and true: one sentence settles several, and several go at once.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { say, set, until, type Call, type Script, type Set } from "./scripted.ts";

const remember = (input: Record<string, unknown>): Call => ({ tool: "remember", input }), forget = (...facts: number[]): Call => ({ tool: "forget", input: { facts } });
/** Does these calls for the line it is given, one after another. */
const doing = (plan: Record<string, Call[]>): Script => ({ line, step }) => plan[line]?.[step] ?? "ok";
const kept = (s: Set) => s.bots.facts("nest").map((f) => [f.n, f.quote]);

test("one sentence takes the place of several, and Undo brings all of them back; several are forgotten with one card", async () => {
	const lines = ["Fifty games will do.", "Three a week.", "Never mind the number, make them good."], s = set(doing({ [lines[0]!]: [remember({ quote: lines[0] })], [lines[1]!]: [remember({ quote: lines[1] })], [lines[2]!]: [remember({ quote: lines[2], replaces: [1, 2] })], "All of that is over.": [forget(1, 2)], "And nine?": [forget(1, 9)] }));
	for (const l of lines.slice(0, 2)) await say(s.bots, l); const { steps: [step] } = await say(s.bots, lines[2]!); assert.equal(step!.result, "Kept as [3]. [1], [2] no longer hold."); assert.deepEqual(kept(s), [[3, lines[2]]]); assert.deepEqual(s.bots.memoryChange(step!.execution!)!.removed.map((f) => f.n), [1, 2]);
	assert.equal(s.bots.undoMemory(step!.execution!), true); assert.deepEqual(kept(s), [[1, lines[0]], [2, lines[1]]]); assert.equal((await say(s.bots, "And nine?")).steps[0]!.result, "There is no fact [9]."); assert.equal(kept(s).length, 2, "none of them");
	const id = s.bots.say("nest", "All of that is over."), card = await until(() => s.bots.turn(id)!.steps[0]?.card); await s.bots.answer("nest", card, true); await s.bots.quiet(); const done = s.bots.turn(id)!.steps[0]!; assert.equal(done.result, "[1], [2] no longer hold."); assert.deepEqual(kept(s), []);
	assert.equal(s.bots.undoMemory(done.execution!), true); assert.equal(kept(s).length, 2); await s.bots.close();
});

test("nearly full, the Bot is told so, once with each tenth more", async () => {
	const s = set(({ line, step }) => step || line === "so?" ? "ok" : remember({ quote: line })), dir = path.join(s.home, "bots/nest/memory"); for (let n = 101; n <= 130; n++) fs.writeFileSync(path.join(dir, `${n}.md`), `Rule ${n} holds.\n`);
	const said: (string | undefined)[] = []; for (let i = 1; i <= 12; i++) said.push(/The list of what you keep is .*?\./.exec((await say(s.bots, `Mind the number ${i}.`)).steps[0]!.result!)?.[0]);
	assert.deepEqual(said.flatMap((x, i) => x ? [[i + 1, x]] : []), [[2, "The list of what you keep is 80% full."], [6, "The list of what you keep is 90% full."], [10, "The list of what you keep is 100% full."]]);
	await s.bots.close();
});

test("what was changed before several could go at once can still be undone", async () => {
	const s = set(doing({ "It is Harbour Ltd.": [remember({ quote: "It is Harbour Ltd." })], "It is Pier Ltd now.": [remember({ quote: "It is Pier Ltd now.", replaces: [1] })] })); await say(s.bots, "It is Harbour Ltd."); const { execution } = (await say(s.bots, "It is Pier Ltd now.")).steps[0]!; await s.bots.close();
	const db = new DatabaseSync(path.join(s.home, "oohki.sqlite")); db.exec("ALTER TABLE memory_change DROP COLUMN also"); db.close(); const later = set(() => "ok", { home: s.home, clock: s.clock }); assert.equal(later.bots.undoMemory(execution!), true); assert.deepEqual(kept(later), [[1, "It is Harbour Ltd."]]); await later.bots.close();
});
