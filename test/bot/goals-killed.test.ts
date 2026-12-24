// kill -9 while Bots work together. What was given is done, what came of it is told once, and nobody asks the person again.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { spawn } from "node:child_process";
import { newHome } from "./scripted.ts";
import { crew } from "./team.ts";

async function killed(where: string): Promise<string> {
	const home = newHome(), child = spawn(process.execPath, [path.join(import.meta.dirname, "child-crew.ts"), home, where], { stdio: ["ignore", "pipe", "inherit"] }), gone = new Promise((r) => child.on("exit", r));
	await new Promise<void>((ready, failed) => { child.stdout.on("data", (d) => { if (String(d).includes("READY")) ready(); }); child.on("exit", () => failed(new Error("ended by itself"))); });
	child.kill("SIGKILL"); await gone;
	return home;
}
for (const [where, when] of [["begun", "right after the goal is written down"], ["given", "right after a task is given"], ["working", "while one works and the other has ended"], ["ended", "right after a task has ended, before anybody is told"]] as const) test(`${when}: one goal, two tasks, one report`, async () => {
	const c = crew({ home: await killed(where), next: () => "I know." }); c.bots.start(); await c.bots.quiet(); const team = c.bots.team!;
	assert.deepEqual(team.goals().map((g) => [g.state, g.team]), [["open", ["builder", "tester"]]]); assert.deepEqual(c.bots.list().map((b) => b.id).sort(), ["builder", "chief", "tester", "writer"]);
	assert.deepEqual(team.tasksFor(1).map((t) => [t.bot, t.state, t.says]), [["builder", "done", "Built."], ["tester", "done", "Tried."]]); assert.deepEqual(c.bots.turns("chief").map((t) => [t.news?.replace(/\d+ 1/, ""), t.reply]), [[undefined, "ok"], ["tasks ", "I know."]]);
	assert.equal(c.bots.turns("chief")[0]!.steps.filter((s) => s.tool === "begin_goal").length, 1); for (const b of ["builder", "tester"]) assert.equal(c.bots.turns(b).length, 1); assert.equal(team.rests(team.goal(1)!), true);
	assert.deepEqual(c.bots.posts().map((p) => `${p.kind} ${p.what} ${p.by}`).sort(), ["begun 1 chief", "given 1 chief", "given 2 chief", "report 1 builder", "report 2 tester"], "the team chat has each of it once"); await c.bots.close();
});

for (const [where, when, kept] of [["half", "while it is written down", false], ["said", "right after it is written down", true], ["begun_line", "when a Bot has begun on it and not been asked yet", true], ["answered", "while its answer is written down", true]] as const) test(`something said in the team chat, ${when}: ${kept ? "both answer it once, and each has been told what was there" : "nobody has heard it, not even one of the two"}`, async () => {
	const home = await killed(where), c = crew({ home }); c.bots.start(); await c.bots.quiet(); const posts = c.bots.posts().map((p) => `${p.kind} ${p.by}`), log = c.bots.turns("builder").length ? fs.readdirSync(home, { recursive: true, encoding: "utf8" }).filter((f) => /builder.*\.jsonl$/.test(f)).map((f) => fs.readFileSync(path.join(home, f), "utf8")).join("") : "";
	assert.deepEqual(posts.slice(0, 2), ["said null", "answer chief"]); assert.deepEqual(posts.slice(2).sort(), kept ? ["answer builder", "answer writer", "said null"] : []); assert.deepEqual([...c.turns("builder"), ...c.turns("writer")], kept ? ["person: did: @Builder @Writer Start.", "person: did: @Builder @Writer Start."] : []);
	assert.equal(log.split("Not before Friday.").length - 1, kept ? 2 : 0, "what they said, and the chief's answer to it; told once"); await c.bots.post("@Builder On."); await c.bots.quiet(); if (kept) assert.equal(c.log.at(-1)!.system.startsWith("You are Builder."), true); await c.bots.close();
});

test("right after Stop is written down: nobody goes on with it, and what was under way is seen as stopped", async () => {
	const c = crew({ home: await killed("stopped") }); c.bots.start(); await c.bots.quiet(); const team = c.bots.team!; assert.equal(team.goal(1)!.state, "stopped"); assert.deepEqual(team.tasksFor(1).map((t) => t.state), ["done", "stopped"]);
	const [tried] = c.bots.turns("tester"); assert.deepEqual([tried!.state, tried!.steps.map((s) => s.state)], ["stopped", ["stopped"]]); assert.equal(c.bots.turns("chief").length, 1); assert.equal((await c.say("tester", "And now?")).state, "done", "it can be spoken to again"); await c.bots.close();
});

test("right after a line is taken back: what was given in it is not done either", async () => {
	const c = crew({ home: await killed("dropped") }); c.bots.start(); await c.bots.quiet(); assert.deepEqual(c.bots.turns("chief"), []); assert.equal(c.bots.turns("tester")[0]!.state, "stopped"); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => t.state), ["done", "stopped"]); await c.bots.close();
});

test("right after a task is given to another instead: the first is not taken up again, and one report comes of it", async () => {
	const c = crew({ home: await killed("instead"), next: () => "I know." }); c.bots.start(); await c.bots.quiet(); assert.deepEqual(c.bots.team!.tasksFor(1).map((t) => [t.bot, t.state, t.told, t.instead]), [["builder", "stopped", true, null], ["writer", "done", true, 1]]);
	assert.deepEqual(c.bots.turns("builder").map((t) => t.state), ["stopped"]); assert.equal(c.log.some((a) => a.system.startsWith("You are Builder.")), false); assert.equal(c.bots.turns("chief").length, 3); assert.match(c.bots.turns("chief")[1]!.steps[0]!.result!, /Task 1 is taken back from Builder\. Given to Writer as task 2/); assert.match(c.bots.turns("chief")[2]!.said, /Written\./); await c.bots.close();
});
