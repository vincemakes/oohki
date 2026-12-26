// The person says stop: it ends then, whatever the Bot is at.
import test from "node:test";
import assert from "node:assert/strict";
import type { BotTool } from "../../src/bot/index.ts";
import { newHome, until } from "./scripted.ts";
import { crew, plan, WAIT } from "./team.ts";

/** A step that hears no stop and ends when it is let. */
function deaf() {
	const its = { begun: false }; let open = (): void => {}; const shut = new Promise<void>((r) => { open = r; });
	const tool: BotTool = { tool: { name: "deaf", description: "", parameters: { type: "object", properties: {} }, execute: async () => { its.begun = true; await shut; return { content: "It was all done.", isError: false }; } }, asks: () => false };
	return { tool, open, its };
}
const DEAF = { tool: "deaf", input: {} };

test("a step that hears no stop is left a moment after it, and the next line begins", async () => {
	const { tool, open, its } = deaf(), c = crew({ alone: true, tools: () => [tool] }), id = c.bots.say("builder", plan([DEAF])); await until(() => its.begun); const next = c.bots.say("builder", "And now?"), from = Date.now();
	assert.equal(await c.bots.stop("builder", id), true); await until(() => c.bots.turn(next)!.state === "done"); assert.ok(Date.now() - from < 2_500, `${Date.now() - from} ms`);
	const t = c.bots.turn(id)!; assert.deepEqual([t.state, t.steps[0]!.state], ["stopped", "stopped"]); open(); await new Promise((r) => setTimeout(r, 50)); assert.deepEqual(c.bots.turn(id), t, "what comes of it later changes nothing"); await c.bots.close();
});

test("a step that ends just then says what came of it", async () => {
	const { tool, open, its } = deaf(), c = crew({ alone: true, tools: () => [tool] }), id = c.bots.say("builder", plan([DEAF])); await until(() => its.begun);
	await c.bots.stop("builder", id); setTimeout(open, 100); await c.bots.quiet(); const { state, steps } = c.bots.turn(id)!; assert.deepEqual([state, steps[0]!.state, steps[0]!.result], ["stopped", "done", "It was all done."]); await c.bots.close();
});

test("one that was begun before Oohki was started anew, and waits for room, can be stopped too", async () => {
	const home = newHome(), a = crew({ alone: true, home }), first = a.bots.say("builder", plan([WAIT, WAIT])), id = a.bots.say("writer", plan([WAIT, WAIT])); await until(() => [first, id].every((x) => a.bots.turn(x)!.steps[0]?.execution)); const behind = a.bots.say("writer", "And round."); await a.bots.close();
	const seen: number[] = [], b = crew({ alone: true, home, full: () => true }); b.bots.watch((line) => { seen.push(line); }); b.bots.start(); await until(() => b.bots.turn(first)!.steps.length > 1 || b.bots.turn(id)!.steps.length > 1); const held = b.bots.turn(first)!.steps.length > 1 ? id : first;
	assert.equal(b.bots.turn(held)!.state, "working"); assert.equal(await b.bots.stop(b.bots.botOf(held)!, held), true); assert.equal(b.bots.turn(held)!.state, "stopped"); assert.ok(seen.includes(held));
	assert.equal(await b.bots.stop("writer", behind), false, "it has not begun: it can be taken back"); assert.equal(b.bots.turn(behind)!.state, "queued"); await b.bots.close();
});
