// Who writes to a Bot waits for a word from it, and not for its command. With a model that only Oohki's own tools stand for.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { newHome, set, until, type Call, type Script, type Set } from "./scripted.ts";

const MAC = { skip: process.platform === "darwin" ? false : "commands run on a Mac only" };
const run = (command: string, more: object = {}): Call => ({ tool: "run", input: { command, ...more } });
/** A command that is over when there is a file called so, and leaves a mark each moment until then. */
const long = (name: string, more: object = {}): Call => run(`until [ -e ${name} ]; do sleep 0.05; date >> ${name}.marks; done; echo ${name} is done`, more);
const own = (s: Set, name: string): string => path.join(s.home, "bots/nest/files", name), marks = (s: Set, name: string): number => fs.existsSync(own(s, `${name}.marks`)) ? fs.readFileSync(own(s, `${name}.marks`), "utf8").length : 0;
const open = (s: Set, name: string): void => fs.writeFileSync(own(s, name), "");
/** At work on the first command. */
const at = async (script: Script, heardMs = 50) => { const s = set(script, { home: newHome(), heardMs }), id = s.bots.say("nest", "Build it."); await until(() => marks(s, "one")); return { s, id, steps: () => s.bots.turn(id)!.steps.map((x) => `${String(x.input["command"]).slice(0, 7)} ${x.state}`) }; };
const asks = ({ line }: { line: string }): boolean => !line.startsWith("Build it.");

test("a long command goes on, the word is answered at once, and the work ends when the command has", MAC, async () => {
	const { s, id, steps } = await at(({ line, step, results }) => line === "Build it." && !step ? long("one") : results.at(-1)?.includes("one is done") ? `All done: ${results.at(-1)}` : asks({ line }) ? `On it: ${line}` : "?");
	s.bots.say("nest", "How is it?"); await until(() => s.bots.turn(id)!.meanwhile?.[0]?.answer); const t = s.bots.turn(id)!; assert.match(t.steps[0]!.result!, /^It goes on without you: they wait for a word/); assert.equal(t.steps[1]!.before, "On it: How is it?"); assert.equal(t.state, "working");
	// It said all there was to say, and is not done with that. Whoever looks sees what it waits for.
	await until(() => steps()[1] === "wait #  running"); assert.match(String(t.steps[1]!.input["command"]), /^wait # until \[ -e one \]/); const so = marks(s, "one"); await until(() => marks(s, "one") > so);
	// And who writes now has an answer without waiting for it.
	s.bots.say("nest", "And now?"); await until(() => s.bots.turn(id)!.meanwhile?.[1]?.answer); assert.deepEqual(steps(), ["until [ done", "wait #  done", "wait #  running"]); open(s, "one"); await s.bots.quiet();
	assert.equal(s.bots.turn(id)!.reply, "All done: one is done"); assert.equal(s.bots.turn(id)!.state, "done"); await s.bots.close();
});

test("it goes on with its work, and gets with the command wait what came of all that it had left", MAC, async () => {
	const { s, id, steps } = await at(({ line, step, results }) => line === "Build it." ? long("one") : !step ? { ...run("echo two"), says: "On it." } : results.at(-1)!.startsWith("two") ? run(" wait ") : `All done: ${results.at(-1)}`);
	s.bots.say("nest", "How is it?"); await until(() => steps()[2] === " wait  running"); open(s, "one"); await s.bots.quiet(); assert.deepEqual([steps(), s.bots.turn(id)!.reply], [["until [ done", "echo tw done", " wait  done"], "All done: one is done"]); await s.bots.close();
	const none = set(({ step, results }) => step ? results.at(-1)! : run("wait")); none.bots.say("nest", "Go."); await none.bots.quiet(); assert.match(none.bots.turns("nest")[0]!.reply, /^Nothing of yours goes on\./); await none.bots.close();
});

test("what is over soon is waited for, and so is the next long one once it has said something", MAC, async () => {
	const { s, id, steps } = await at(({ line, step, results }) => line === "Build it." ? long("one") : !step ? { ...long("two"), says: "On it." } : `All done: ${results.at(-1)}`, 400); s.bots.say("nest", "How is it?"); open(s, "one");
	await until(() => marks(s, "two")); await new Promise((r) => setTimeout(r, 800)); assert.deepEqual(steps(), ["until [ done", "until [ running"]); open(s, "two"); await s.bots.quiet(); assert.equal(s.bots.turn(id)!.reply, "All done: two is done"); await s.bots.close();
});

test("it has read the word and goes on without one of its own: the next long command is left too", MAC, async () => {
	const { s, id, steps } = await at(({ line, step, results }) => line === "Build it." ? long("one") : !step ? long("two") : results.at(-1)!.startsWith("It goes on") ? { ...run("echo three"), says: "On it." } : `All done: ${results.at(-1)}`); s.bots.say("nest", "How is it?"); await until(() => s.bots.turn(id)!.meanwhile?.[0]?.answer);
	for (const n of ["one", "two"]) open(s, n); await s.bots.quiet(); assert.equal(steps()[2], "echo th done"); assert.match(s.bots.turn(id)!.reply, /one is done\n\n\$ until [^]+two is done$/); await s.bots.close();
});

test("its own time still holds, and a stop ends what goes on", MAC, async () => {
	const late = await at(({ line, results }) => line === "Build it." ? long("one", { seconds: 1 }) : results.at(-1)?.startsWith("Stopped:") ? "Too long." : "On it."); late.s.bots.say("nest", "How is it?"); await late.s.bots.quiet(); assert.deepEqual([late.steps()[1], late.s.bots.turn(late.id)!.reply], ["wait #  failed", "Too long."]); await late.s.bots.close();
	const { s, id, steps } = await at(({ line }) => line === "Build it." ? long("one") : "On it."); s.bots.say("nest", "How is it?"); await until(() => steps()[1] === "wait #  running"); await s.bots.stop("nest", id); await s.bots.quiet(); assert.equal(s.bots.turn(id)!.state, "stopped");
	await new Promise((r) => setTimeout(r, 300)); const so = marks(s, "one"); await new Promise((r) => setTimeout(r, 300)); assert.equal(marks(s, "one"), so, "nothing of it is left"); await s.bots.close();
});
