// What was done for a line can be looked up, and is told to who goes on with one that was not finished.
import test from "node:test";
import assert from "node:assert/strict";
import { whatWasDone } from "../../src/bot/did.ts";
import { ends, type Step } from "../../src/bot/index.ts";
import { HOUR, set, until, type Call } from "./scripted.ts";

const write = (path: string, content = "x"): Call => ({ tool: "write_file", input: { path, content } }), read = (path: string): Call => ({ tool: "read_file", input: { path } });
/** What each line makes the model do, and then it says "ok". */
const does = (steps: Readonly<Record<string, readonly Call[]>>) => ({ line, step }: { line: string; step: number }): string | Call => steps[line]?.[step] ?? "ok";

test("of a long text both ends are there, and how much is not", () => {
	assert.equal(ends("short", 10), "short"); assert.equal(ends(`${"a".repeat(50)}${"b".repeat(51)}`, 10), "aaaaa\n[91 characters are left out here]\nbbbbb");
});

test("recall by line shows what was done for it and what came of that, around the words; without the line only what was said is searched", async () => {
	const log = `${"All is well. ".repeat(900)}FAILED checkout zebra. ${"All is well. ".repeat(900)}`, look = (query: string, line?: number): Call => ({ tool: "recall", input: { query, ...(line ? { line } : {}) } });
	const s = set(does({ "Run it.": [write("log.txt", log), read("log.txt"), read("none.txt")], "What failed?": [look("zebra"), look("zebra", 1), look("run", 1), look("zebra", 7)] })), say = async (text: string) => { const id = s.bots.say("nest", text); await s.bots.quiet(); return s.bots.turn(id)!.steps.map((x) => x.result!); };
	await say("Run it."); s.clock.now += 2 * HOUR; const [all, one, start, none] = await say("What failed?");
	assert.equal(all, "Nothing found. Try other words."); assert.match(one!, /^line 1, they, .*: Run it\.\nline 1, you, .*: ok\n\nWhat you did for it:\n… [^]*FAILED checkout zebra[^]* …$/); assert.ok(one!.length < 4_300);
	assert.match(start!, /What you did for it:\n- write_file \{"path":"log\.txt"/); assert.match(none!, /There is no line 7/); await s.bots.close();
});

test("a line that was stopped, and the next one begins a new stretch: that is told what was done, not what was looked at, and only while it is one of the last", async () => {
	const s = set(({ line, step }) => line === "Go." ? [write("a.txt", "one"), read("a.txt"), write("b.txt", "two")][step] ?? new Promise<string>(() => {}) : "ok"), id = s.bots.say("nest", "Go.");
	await until(() => s.bots.turn(id)!.steps.filter((x) => x.state === "done").length === 3 && s.log.length === 4); assert.ok(await s.bots.stop("nest", id)); await s.bots.quiet();
	const told = async (text: string) => { s.clock.now += 2 * HOUR; s.bots.say("nest", text); await s.bots.quiet(); return s.log.at(-1)!.system; };
	assert.match(await told("Go on."), /They: Go\.\nYou: \(no answer\)\n\(You were stopped before it was done\. What you had done by then, all but what you only looked at\. Look at what is there already before you do any of it again:\n- write_file \{"path":"a\.txt","content":"one"\}: [^\n]+\n- write_file \{"path":"b\.txt","content":"two"\}: [^\n]+\n\)$/);
	for (const text of ["two", "three"]) assert.match(await told(text), /You were stopped/); const later = await told("four"); assert.doesNotMatch(later, /stopped|write_file/); assert.match(later, /They: three\nYou: ok$/); await s.bots.close();
});

test("when it is too much, what cannot be seen in a folder comes first, then the newest, each at its place; and how to see the rest is said", () => {
	const step = (id: number, tool: string, more: Partial<Step> = {}): Step => ({ id, tool, input: { why: "so", n: id, text: "y".repeat(300) }, state: "done", result: "All\n is well.", ...more });
	const steps = [step(1, "give_task"), step(2, "run", { agreed: true }), step(3, "run", { state: "refused", result: "They said no. ".repeat(20) }), ...Array.from({ length: 60 }, (_, i) => step(i + 4, i % 2 ? "run" : "read_file")), step(64, "recall"), step(65, "use_tool", { state: "stopped" })];
	const told = whatWasDone({ id: 7, steps, meanwhile: [{ line: 8, said: "Make it blue.", steps: 2 }] }, (name) => ({ give_task: {}, run: {}, recall: { looks: true as const } } as Record<string, { looks?: true }>)[name]).split("\n");
	assert.match(told[0]!, /^- give_task \{"n":1,"text":"y+ … y+"\}: All is well\.$/); assert.match(told[1]!, /^- run \{"n":2/); assert.equal(told[2], '- they said: "Make it blue."'); assert.ok(told[3]!.endsWith("They said no. ".repeat(20).trim()), "what Oohki says of it is whole");
	assert.match(told.at(-2)!, /^- use_tool .*: stopped, perhaps in the middle\. All is well\.$/); assert.match(told.at(-3)!, /"n":63/); assert.doesNotMatch(told.join("\n"), /read_file|recall \{|"why"/);
	const [, left] = /^\((\d+) more are left out: recall line 7 shows them\.\)$/.exec(told.at(-1)!)!; assert.equal(told.length - 2 + Number(left), 34); assert.ok(Number(left) > 0 && told.join("\n").length < 6_200);
	assert.equal(whatWasDone({ id: 7, steps: [step(1, "read_file")] }, () => undefined), "");
});
