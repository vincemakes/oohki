// kill -9 around the moment something is due: it is done once, whatever was written down by then.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { spawn } from "node:child_process";
import { newHome } from "./scripted.ts";
import { BUILDER, crew } from "./team.ts";

async function killed(where: string): Promise<string> {
	const home = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-schedule.ts"), home, where], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (d) => { if (String(d).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); });
	child.kill("SIGKILL"); await gone;
	return home;
}
const DUE = Date.UTC(2026, 11, 24, 9);
for (const [where, when] of [["agreed", "right after the yes is written down, before the Bot hears of it"], ["line", "when its line is written and the time is not yet noted"], ["noted", "right after both are written, before anybody is at it"], ["working", "while it is done"]] as const) test(`${when}: one schedule, one run`, async () => {
	const c = crew({ home: await killed(where), alone: true, bots: [BUILDER], clock: { now: DUE + 60_000 } }); c.bots.start(); await c.bots.quiet(); c.bots.times.look(); await c.bots.quiet();
	assert.equal(c.bots.times.of("builder").length, 1); assert.deepEqual(c.bots.turns("builder").filter((t) => t.news).map((t) => [t.news, t.reply]), [[`time 1 ${DUE} 0`, "Looked."]]); await c.bots.close();
});
