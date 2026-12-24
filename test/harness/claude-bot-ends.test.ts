// A Bot that runs on Claude Code, and whatever may end it: how a line goes on after that.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import type { Step } from "../../src/bot/index.ts";
import { isThere } from "../../src/harness/process.ts";
import { newHome, until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";

const line = (...steps: object[]): string => `Please.\ndo: ${JSON.stringify(steps)}`;
const short = (steps: readonly Step[]): string[] => steps.map((s) => `${s.tool} ${s.state}`);

test("stopped: it ends at once, and the next line goes on in the same session", async () => {
	const b = brain(), id = b.bots.say("nest", line({ text: "I begin." }, { run: "long", takes: "/never" })); await until(() => b.stand.text("ran") && b.bots.turn(id)!.steps.length); const pid = b.stand.calls()[0]!.pid; assert.equal(await b.bots.stop("nest", id), true); await b.bots.quiet(); const t = b.bots.turn(id)!; assert.equal(t.state, "stopped"); assert.match(short(t.steps).join(), /^run (stopped|failed)$/);
	assert.match((await b.say("Go on.")).reply, /this came before and was broken off[^]*\n\nGo on\.$/); assert.throws(() => process.kill(pid, 0)); assert.ok(b.stand.calls()[1]!.args.includes("--resume")); await b.close();
});

test("what stops it is said in words, the line is kept, and tried again it goes on", async () => {
	const b = brain(), limit = await b.say(line({ text: "I begin." }, { limit: "You've hit your limit \u00b7 resets 3pm" })); assert.equal(limit.state, "failed"); assert.equal(limit.problem!.code, "limit"); assert.match(limit.problem!.message, /resets 3pm/);
	b.bots.retry("nest"); await b.bots.quiet(); assert.equal(b.bots.turn(limit.id)!.state, "done"); assert.match(b.stand.all("heard")[1].line, /Go on with their last line/); assert.equal(b.stand.all("heard")[1].id, b.stand.all("heard")[0].id);
	const dies = await b.say(line({ run: "x" }, { dies: 3 })); assert.equal(dies.problem!.code, "ended"); assert.ok(b.bots.drop(dies.id)); fs.writeFileSync(b.stand.at("signed-out"), ""); const out = await b.say("hi"); assert.equal(out.problem!.code, "signed_out"); fs.rmSync(b.stand.at("signed-out")); b.bots.retry("nest"); await b.bots.quiet(); assert.equal(b.bots.turn(out.id)!.state, "done"); await b.close();
});

test("a session that is gone is begun anew and told what was said", async () => {
	const b = brain(); await b.say("My train leaves at nine."); const session = b.stand.all("heard")[0].id as string; fs.rmSync(b.stand.at(`session-${session}`)); const t = await b.say("When does it leave?"); assert.equal(t.state, "done"); assert.match(b.stand.all("heard")[1].line, /They: My train leaves at nine\.\nYou: I heard/); assert.match(b.stand.all("heard")[1].line, /When does it leave\?$/);
	fs.writeFileSync(b.stand.at(`session-${session}`), ""); assert.equal((await b.say("And back?")).state, "done"); assert.ok(b.stand.calls().at(-1)!.args.includes("--resume")); await b.close();
});

test("with the same tools it goes on after a restart; with other words for one it begins anew and is told what was said, for the program would keep the old ones", async () => {
	const root = newHome(), tool = (description: string) => () => [{ tool: { name: "ring", description, parameters: { type: "object" as const, properties: {} }, execute: async () => ({ content: "ok", isError: false }) }, asks: () => false }], heard = (b: ReturnType<typeof brain>) => b.stand.all("heard") as { id: string; line: string }[], offered = (b: ReturnType<typeof brain>): string => (b.stand.all("offered").at(-1) as { name: string; description: string }[]).find((t) => t.name === "ring")!.description;
	const a = brain({ root, tools: tool("Ring once.") }); await a.say("My train leaves at nine."); await a.close(); const b = brain({ root, tools: tool("Ring once.") }); await b.say("When does it leave?"); await b.close(); assert.equal(heard(b)[1]!.id, heard(b)[0]!.id);
	const c = brain({ root, tools: tool("Ring twice.") }); await c.say("And back?"); assert.notEqual(heard(c)[2]!.id, heard(c)[0]!.id); assert.match(heard(c)[2]!.line, /They: My train leaves at nine\.[^]*And back\?$/); assert.equal(offered(c), "Ring twice."); await c.close();
});

test("a session that can neither be gone on with nor begun again gets another name, which is found again after a restart", async () => {
	const root = newHome(), b = brain({ root }), session = (n: number): string => b.stand.all("heard")[n].id; await b.say("My train leaves at nine."); fs.writeFileSync(b.stand.at(`session-${session(0)}`), "broken"); assert.equal((await b.say("When does it leave?")).state, "done"); assert.notEqual(session(1), session(0)); assert.match(b.stand.all("heard")[1].line, /They: My train leaves at nine\./);
	assert.equal((await b.say("And back?")).reply, "I heard: And back?"); assert.equal(b.stand.calls().length, 6, "it does not look for the first again"); await b.close(); const again = brain({ root }); assert.equal((await again.say("Thanks.")).reply, "I heard: Thanks."); assert.equal(session(3), session(1)); await again.close();
});

suite("kill -9", { concurrency: 3 }, () => { for (const [when, where] of [["while a card waits", "card"], ["while a card of Oohki's own waits", "ours"], ["in the middle of a step", "step"], ["while it speaks", "talking"]] as const) test(when, async () => {
	const root = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-brain.ts"), root, where], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (x) => { if (String(x).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
	const b = brain({ root, yes: () => true }), before = b.stand.calls()[0]!.pid; await until(() => !isThere(before), 12_000); fs.writeFileSync(b.stand.at("go"), ""); b.bots.start(); await b.bots.quiet(); const t = b.bots.turns("nest").at(-1)!, told = b.stand.all("heard").at(-1).line as string;
	assert.equal(t.state, "done"); assert.match(told, /cut off in the middle/); assert.match(told, /Please\./); assert.equal(b.stand.calls().at(-1)!.args.includes("--resume"), true);
	if (where === "card") { assert.equal(b.asked.length, 1, "the yes from before the end holds for the very same"); assert.equal(b.stand.all("ran").length, 1); }
	if (where === "ours") assert.deepEqual(b.bots.facts("nest").map((f) => f.note), ["n"]);
	if (where === "step") { assert.match(told, /run .*not known whether it happened/); assert.equal(t.steps[0]!.state, "unknown"); }
	await b.close();
}); });

test("Oohki ends in order: the program ends with it, and the line goes on when it is back", async () => {
	const root = newHome(), b = brain({ root }); b.bots.say("nest", line({ run: "x" }, { wait: path.join(root, "never") })); await until(() => b.stand.text("ran")); const { pid } = b.stand.calls()[0]!; await b.close(); await until(() => !isThere(pid), 12_000);
	fs.writeFileSync(path.join(root, "never"), ""); const again = brain({ root }); again.bots.start(); await again.bots.quiet(); assert.equal(again.bots.turns("nest")[0]!.state, "done"); await again.close();
});
