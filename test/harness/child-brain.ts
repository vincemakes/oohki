// A process to be killed while its Bot runs on Claude Code or Codex. Prints READY when it stands where the test wants it dead.
import fs from "node:fs";
import path from "node:path";
import { cardOf, until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";
import type { By } from "./stand.ts";

const [, , root, where, by = "claude"] = process.argv as [string, string, string, string, By?];
const b = brain({ root, by }), go = path.join(root, by, "go");
const word = { read: "Make it blue.", unanswered: `Make it blue.\ndo: ${JSON.stringify([{ wait: go }])}`, brought: "Make it blue." }[where], first = path.join(root, by, "first"), docs = path.join(b.person, "Docs"); fs.mkdirSync(docs);
const asks = { run: "once", ruled: true, net: by === "codex" }, step = word ? { run: "first", takes: first } : { card: asks, decided: asks, told: asks, ours: { ours: "open_folder", input: { path: docs, why: "x" } }, step: { run: "long", takes: go }, talking: { wait: go } }[where]!;
b.bots.say("nest", `Please.\ndo: ${JSON.stringify([{ text: "I begin." }, step, ...(word ? [{ run: "long", takes: go }] : [])])}`);
setInterval(() => {}, 1_000);
if (word) {
	await until(() => b.stand.text("ran")); const id = b.bots.say("nest", word); await until(() => b.bots.turn(id)?.soon && b.stand.all("came").length === 2);
	if (where !== "brought") fs.writeFileSync(first, "");
	if (where === "read") await until(() => b.bots.turns("nest")[0]!.steps[1]?.execution); else if (where === "unanswered") await until(() => b.bots.turn(id)!.readIn && b.stand.all("heard").length === 2);
} else if (where === "decided" || where === "told") {
	await cardOf(b.bots); b.bots.watch(() => { const s = b.bots.turns("nest")[0]!.steps[0]!; if (s.instead && (where === "decided" || s.result !== undefined)) { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); } });
	b.bots.say("nest", "Make it blue."); await new Promise(() => {});
} else if (where === "card" || where === "ours") await cardOf(b.bots); else await until(() => where === "step" ? b.bots.turns("nest")[0]?.steps[0]?.execution : b.bots.turns("nest")[0]?.reply);
console.log("READY");
