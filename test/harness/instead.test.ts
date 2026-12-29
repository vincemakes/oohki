// Who writes while a card is open is read at once, also by a Bot that runs on Claude Code or Codex.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { isThere } from "../../src/harness/process.ts";
import { cardOf, newHome, until } from "../bot/scripted.ts";
import { brain, type Brain } from "./brain.ts";
import { todo, type By } from "./stand.ts";

const heard = (b: Brain): string[] => b.stand.all("heard").map((h) => h.line as string), WROTE = /They wrote instead of pressing a button/;
for (const by of ["claude", "codex"] as const satisfies readonly By[]) suite(by, () => {
	const asks = { run: "x", ruled: true, net: by === "codex" };
	for (const what of ["a step of its own", "a tool of Oohki's"]) test(`the card for ${what} is put down, and the words are read with that`, async () => {
		const b = brain({ by }), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs); const id = b.bots.say("nest", todo(what.startsWith("a step") ? asks : { ours: "open_folder", input: { path: docs, why: "x" } }, { run: "two" }, { says: "All done." })), card = await cardOf(b.bots), word = b.bots.say("nest", "Make it blue."); await b.bots.quiet();
		const t = b.bots.turn(id)!; assert.deepEqual([t.state, t.reply, t.steps.map((s) => [s.state, s.instead]), t.meanwhile!.map((m) => [m.line, m.steps]), t.steps[1]!.before], ["done", "All done.", [["refused", true], ["done", undefined]], [[word, 1]], "Yes: Make it blue."]); assert.equal(b.stand.text("ran"), '"two"\n'); assert.deepEqual(b.bots.opened("nest"), []); assert.equal(b.stand.calls().length, 1);
		// Claude Code and a tool of ours take the reason with the answer. Codex has no place for one: it is told beside it.
		if (by === "claude") assert.match(JSON.stringify(b.stand.all("said")), WROTE); else if (what.startsWith("a step")) assert.match(heard(b).join(), WROTE); assert.equal(await b.bots.answer("nest", card, true), false); await b.close();
	});

	test("a new card may come after that, and waits like any other", async () => {
		const b = brain({ by }), id = b.bots.say("nest", todo(asks, { ...asks, run: "at nine" })), old = await cardOf(b.bots); b.bots.say("nest", "Yes, but at nine."); const card = await until(() => b.bots.turn(id)!.steps[1]?.card); assert.notEqual(card, old); assert.equal(b.stand.text("ran"), ""); await new Promise((r) => setTimeout(r, 100)); assert.equal(b.bots.turn(id)!.state, "waiting");
		assert.equal(await b.bots.answer("nest", card, true), true); await b.bots.quiet(); assert.equal(b.stand.text("ran"), '"at nine"\n'); await b.close();
	});

	test("asked for at once with others: all are put down, though the program reads only after the last of them", async () => {
		const b = brain({ by }), id = b.bots.say("nest", todo({ atOnce: [asks, { ...asks, run: "y" }] }, { says: "All done." })); await cardOf(b.bots); b.bots.say("nest", "Neither."); await b.bots.quiet(); assert.deepEqual(b.bots.turn(id)!.steps.map((s) => s.instead), [true, true]); assert.equal(b.stand.text("ran"), ""); assert.equal(heard(b).filter((l) => l.startsWith("Neither.")).length, 1); await b.close();
	});

	for (const [where, when] of [["card", "while the card was open"], ["decided", "when it was put down"], ["told", "when it was put down and that was told, but not the words"]] as const) test(`kill -9 ${when}: the words are read once, and nothing is done`, async () => {
		const root = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-brain.ts"), root, where, by], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
		await new Promise<void>((ready, failed) => { child.stdout.on("data", (x) => { if (String(x).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
		const b = brain({ root, by }), before = b.stand.calls()[0]!.pid; await until(() => !isThere(before), 12_000); b.bots.start(); let word = 2; if (where === "card") { await cardOf(b.bots); word = b.bots.say("nest", "Make it blue."); } const card = await until(() => { const t = b.bots.turns("nest")[0]!; return t.steps[0]!.instead && (t.steps[1]?.card ?? t.state === "done"); }, 12_000);
		// The stand-in begins its line anew, and asks again.
		if (typeof card === "string") await b.bots.answer("nest", card, false); await b.bots.quiet(); assert.equal(b.bots.turn(word)!.readIn, 1); assert.equal(b.bots.turns("nest").length, 1); const all = heard(b); assert.match(all[1]!, WROTE); assert.match(all[1]!, /\)\n\nMake it blue\./, "both at once"); assert.equal(heard(b).filter((l) => /^Make it blue\./m.test(l)).length, 1); assert.equal(b.stand.text("ran"), ""); await b.close();
	});
});
