// What was done for a line can be looked up, and is told to who goes on with one that was not finished.
import test from "node:test";
import assert from "node:assert/strict";
import { ends } from "../../src/bot/index.ts";
import { HOUR, set, type Call } from "./scripted.ts";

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
