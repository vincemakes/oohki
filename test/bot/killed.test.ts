// kill -9 at the worst moments. Each leaves a folder that the next process must make sense of.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { cardOf, newHome, set, type Script } from "./scripted.ts";

async function killedWhile(where: string): Promise<string> {
	const home = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child.ts"), home, where], { stdio: ["ignore", "pipe", "inherit"] });
	const gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (d) => { if (String(d).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); });
	child.kill("SIGKILL"); await gone;
	return home;
}
const slow = (home: string) => ({ tool: { name: "book", description: "", parameters: { type: "object", properties: {} }, execute: async () => { fs.appendFileSync(path.join(home, "booked"), "x"); return { content: "booked", isError: false as const }; } }, asks: () => false });
const after = (home: string, script: Script) => { const s = set(script, { home, tools: () => [slow(home)] }); s.bots.start(); s.bots.say("nest", "are you there?"); return s; };
const seen = (s: ReturnType<typeof set>) => s.bots.turns("nest").map((t) => [t.said, t.state]);

test("while the model talks: no line is lost, none is done twice", async () => {
	const s = after(await killedWhile("talking"), ({ line }) => `did ${line}`); await s.bots.quiet();
	assert.deepEqual(s.bots.turns("nest").map((t) => [t.said, t.reply]), [["Book it.", "did Book it."], ["are you there?", "did are you there?"]]);
	assert.equal(s.log.length, 2); await s.bots.close();
});

test("while a card waits: the card is still there, a yes does it once, and what was said meanwhile is read then", async () => {
	const s = after(await killedWhile("card"), () => "ok"), card = await cardOf(s.bots);
	assert.deepEqual(seen(s), [["Book it.", "waiting"], ["are you there?", "queued"]]); assert.deepEqual(s.bots.opened("nest"), []);
	await s.bots.answer("nest", card, true); await s.bots.quiet();
	assert.equal(s.bots.opened("nest").length, 1); assert.deepEqual(seen(s), [["Book it.", "done"]]); assert.deepEqual(s.bots.turns("nest")[0]!.meanwhile!.map((m) => m.said), ["are you there?"]); await s.bots.close();
});

test("in the middle of a step that cannot be repeated: not done again, the Bot is told nobody knows, the page shows it", async () => {
	const home = await killedWhile("step"), s = after(home, () => "I will look first."); await s.bots.quiet();
	assert.equal(fs.readFileSync(path.join(home, "booked"), "utf8"), "x"); assert.match(s.log[0]!.results[0]!, /not known whether it happened/);
	assert.equal(s.bots.turns("nest")[0]!.steps[0]!.state, "unknown"); assert.deepEqual(seen(s).map((x) => x[1]), ["done", "done"]); await s.bots.close();
});

test("between keeping a fact and saying so: it is kept once", async () => {
	const s = after(await killedWhile("memory"), ({ line, step, results }) => line === "Book it." && !step || results.at(-1)?.includes("rerun") ? { tool: "remember", input: { quote: line, note: "n" } } : "ok");
	const wait = await Promise.race([s.bots.quiet().then(() => null), cardOf(s.bots).catch(() => null)]); if (wait) { await s.bots.answer("nest", wait, true); await s.bots.quiet(); }
	assert.equal(s.bots.facts("nest").length, 1); assert.deepEqual(seen(s).map((x) => x[1]), ["done", "done"]);
	const step = s.bots.turns("nest")[0]!.steps[0]!; assert.equal(step.state, "done", "the page does not say that it was not kept"); assert.match(step.result!, /Kept as \[1\]/); assert.equal(s.bots.undoMemory(step.execution!), true); assert.equal(s.bots.facts("nest").length, 0); await s.bots.close();
});

test("while a command runs: it does not go on without Oohki", { skip: process.platform === "darwin" ? false : "commands run on a Mac only" }, async () => {
	const home = await killedWhile("command"), beat = path.join(home, "bots/nest/files/beat"), size = () => fs.statSync(beat).size; await new Promise((r) => setTimeout(r, 2_500));
	const then = size(); await new Promise((r) => setTimeout(r, 400)); assert.equal(size(), then, "it is still running");
	const s = after(home, () => "I will look first."); await s.bots.quiet(); assert.match(s.log[0]!.results[0]!, /not known whether it happened/); await s.bots.close();
});

test("while a card waits for a step that Oohki no longer has: nobody is asked for it, and the Bot hears that nothing was done", async () => {
	const home = newHome(), post = { tool: { name: "post", description: "", parameters: { type: "object", properties: {} }, execute: async () => ({ content: "posted", isError: false as const }) } }, does: Script = ({ step }) => step ? "I say so." : { tool: "post", input: {} };
	const old = set(does, { home, tools: () => [post] }); old.bots.say("nest", "Post it."); await cardOf(old.bots); await old.bots.close();
	const s = set(does, { home }); s.bots.start(); await s.bots.quiet(); const [turn] = s.bots.turns("nest"), [step] = turn!.steps;
	assert.deepEqual([turn!.state, turn!.reply, step!.state, step!.card], ["done", "I say so.", "failed", undefined]); assert.match(step!.result!, /no such tool any more, so nothing was done/); assert.match(s.log[0]!.results[0]!, /nothing was done/); assert.doesNotMatch(s.log[0]!.results[0]!, /partially/); await s.bots.close();
});
