// Handing work over when Oohki ends in the middle: in order, or by kill -9.
import test, { suite } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { newHome, until } from "../bot/scripted.ts";
import { desk, ended, give, noted } from "./desk.ts";
import { git, repository } from "./stand.ts";

// Most of the time each of these waits for the guard, so they do that together.
suite("kill -9", { concurrency: 3 }, () => { for (const [when, where, by] of [["before there was a copy", "copying", "claude"], ["while it works", "middle", "claude"], ["while it waits for a yes", "asking", "claude"], ["before its session was there", "early", "claude"], ["when it had ended and nobody was told", "untold", "claude"], ["while Codex works", "middle", "codex"], ["while Codex waits for a yes", "asking", "codex"], ["before Codex had begun", "early", "codex"]] as const) test(`${when}: not done twice, and nothing is lost`, async () => {
	const home = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child.ts"), home, where, by], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (x) => { if (String(x).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); }); child.kill("SIGKILL"); await gone;
	const d = desk({ home, yes: true, by }), before = d.works.get(1)?.group; d.start();
	// The program of before may live a moment longer than Oohki. It is not to end the work itself.
	if (where !== "asking" && where !== "untold") { await until(() => d.works.get(1)!.group !== before, 9_000); fs.writeFileSync(path.join(home, "go"), ""); }
	if (where === "asking") { const ask = await until(() => d.works.of("nest")[0]?.asks[0], 9_000); d.works.answer("nest", 1, ask.id, true); }
	const w = await until(() => { const x = d.works.get(1); return x?.state !== "running" && d.bots.turns("nest").some((t) => t.news && t.state === "done") ? x : undefined; }, 12_000); assert.equal(w.state, "done"); assert.equal(w.says, "The end."); assert.equal(fs.readFileSync(path.join(w.place, "once"), "utf8"), "x", "done once"); assert.equal(d.bots.turns("nest").filter((t) => t.news).length, 1); assert.equal(d.works.all("nest").length, 1);
	assert.equal(git(path.join(home, "person/shop"), "worktree", "list").split("\n").length, 2, "one copy"); await d.close();
}); });

test("stopped, and Oohki ends before it has: it is not taken up again", async () => {
	const d = desk({ yes: true }); await d.say(give({}, { hang: true })); await until(() => d.stand.text("beat")); d.works.stop("nest", 1); await d.close(); const again = desk({ home: d.root, yes: true }); again.start(); assert.equal((await ended(again)).state, "stopped"); assert.equal(again.stand.calls().length, 1); await again.close();
});

test("what it was for was stopped while Oohki was away: it is not taken up again", async () => {
	const d = desk({ yes: true }); await d.say(give({}, { hang: true })); await until(() => d.stand.text("beat")); const { line, folder } = d.works.get(1)!; assert.equal(line, d.bots.turns("nest")[0]!.id); await d.close();
	const asked: unknown[] = [], again = desk({ home: d.root, yes: true, wanted: (...of) => { asked.push(of); return false; } }); again.start(); assert.equal((await ended(again)).state, "stopped"); assert.deepEqual(asked, [[line, folder]]); assert.equal(again.stand.calls().length, 1); await again.close();
});

test("Oohki ends in order: the program ends with it, and goes on when Oohki is back", async () => {
	const d = desk({ yes: true }), repo = repository(path.join(d.person, "shop")), go = path.join(d.home, "go"); d.open(repo); await d.say(give({ folder: repo }, { write: "f1" }, { wait: go }, { says: "The end." })); await noted(d); const { pid } = d.stand.calls()[0]!; await d.close(); await until(() => { try { process.kill(pid, 0); return false; } catch { return true; } });
	fs.writeFileSync(go, ""); const again = desk({ home: d.root, yes: true }); again.start(); const w = await ended(again); assert.equal(w.says, "The end."); assert.equal(fs.readFileSync(path.join(w.place, "f1"), "utf8"), "x"); await again.close();
});
