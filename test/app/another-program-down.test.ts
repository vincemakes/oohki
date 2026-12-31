// A Bot is put on another program, and Oohki goes down before its line is at an end: the other one takes the line up.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { todo } from "../harness/stand.ts";
import { ended } from "./page.ts";
import { again, builder, cardOf, CLAUDE, CODEX, files, go, lineOf } from "./two-programs.ts";

test("Oohki goes down with the card open, and the other program takes the line up: told of all, the yes is good for that step, once", async () => {
	const b = await builder(todo({ run: "send", ruled: true }, { says: "Sent." })); await b.on(CLAUDE); const { id } = await b.begin(), card = await cardOf(b.p, id); await b.on(CODEX); const { a, p, end } = await again(b);
	assert.equal(a.oohki.who("builder").model!.source, "codex"); assert.equal((await cardOf(p, id)).card, card.card); assert.equal(b.x.all("threads").length, 0, "it waits for them"); await a.ask("answer", { bot: "builder", card: card.card!, yes: true }); await ended(p, id); await a.oohki.bots.quiet();
	assert.match(b.x.all("came")[0], /^- run [^\n]*send[^\n]*: failed\. Oohki went down before this was done\./m); assert.deepEqual([b.c.all("ran"), b.x.all("ran"), b.reports.length], [[], ["send"], 1]); assert.equal(a.oohki.bots.team!.goal(1)!.state, "open"); await end();
});

test("the same with a model with a key: the yes is good for the step, and Oohki does it", { skip: process.platform !== "darwin" }, async () => {
	const b = await builder(todo({ run: "echo sent >> letters", ruled: true }, { says: "Sent." })); await b.on(CLAUDE); const { id } = await b.begin(), card = await cardOf(b.p, id); await b.ask("share", { bot: "builder" }); const { a, p, end } = await again(b);
	await a.ask("answer", { bot: "builder", card: card.card!, yes: true }); await ended(p, id); await a.oohki.bots.quiet(); assert.equal(fs.readFileSync(path.join(a.oohki.bots.filesOf("builder"), "letters"), "utf8"), "sent\n"); assert.equal(b.reports.length, 1); await end();
});

test("Oohki goes down in the middle of a step: the other program is told that nobody knows whether it happened", async () => {
	const [never] = files("never"), b = await builder(todo({ run: "send", takes: never }, { says: "Sent." })); await b.on(CLAUDE); const { id } = await b.begin(); await until(() => b.c.all("ran").length && lineOf(b, "builder").steps[0]?.execution); await b.on(CODEX); const { p, end } = await again(b); go(never!);
	await until(() => b.x.all("came").length); assert.match(b.x.all("came")[0], /^- run [^\n]*send[^\n]*: Oohki went down during this step\. It is not known whether it happened\./m); await ended(p, id); assert.deepEqual(b.c.all("ran"), ["send"]); await end();
});
