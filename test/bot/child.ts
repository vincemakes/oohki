// A process to be killed. Prints READY when it stands where the test wants it dead.
import fs from "node:fs";
import path from "node:path";
import { cardOf, set, until } from "./scripted.ts";

const [, , home, where] = process.argv as [string, string, string, string];
const theirs = `${fs.realpathSync(home)}-theirs`; fs.mkdirSync(theirs, { recursive: true });
const slow = { tool: { name: "book", description: "", parameters: { type: "object", properties: {} }, execute: async () => { fs.appendFileSync(path.join(home, "booked"), "x"); await new Promise(() => {}); return { content: "", isError: false as const }; } }, asks: () => false };
const { bots, log } = set(async ({ line, step }) => {
	if (where === "talking") await new Promise(() => {});
	if (where === "step") return { tool: "book", input: {} };
	if (where === "command") return { tool: "run", input: { command: "while :; do date >> beat; sleep 0.1; done" } };
	if (where === "card") return step ? "ok" : { tool: "read_file", input: { path: theirs } };
	return step ? "ok" : { tool: "remember", input: { quote: line, note: "n" } };
}, { home, tools: () => [slow] });
if (where === "memory") {
	// Dies between writing the fact down and reporting it: the call is left open in the log.
	const rename = fs.renameSync;
	fs.renameSync = (from, to) => { rename(from, to); if (/memory\/\d+\.md$/.test(String(to))) { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); } };
}
bots.say("nest", "Book it.");
setInterval(() => {}, 1_000);
if (where === "talking") await until(() => log.length);
if (where === "card") await cardOf(bots);
if (where === "step") await until(() => fs.existsSync(path.join(home, "booked")));
if (where === "command") await until(() => fs.existsSync(path.join(bots.filesOf("nest"), "beat")));
// The memory case says so itself, from inside the step.
if (where !== "memory") console.log("READY");
