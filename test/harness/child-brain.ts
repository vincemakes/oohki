// A process to be killed while its Bot runs on Claude Code. Prints READY when it stands where the test wants it dead.
import path from "node:path";
import { cardOf, until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";

const [, , root, where] = process.argv as [string, string, string, string];
const b = brain({ root }), go = path.join(root, "claude/go");
const step = { card: { run: "once", loose: true }, ours: { ours: "remember", input: { quote: "Please.", note: "n" } }, step: { run: "long", takes: go }, talking: { wait: go } }[where]!;
b.bots.say("nest", `Please.\ndo: ${JSON.stringify([{ text: "I begin." }, step])}`);
setInterval(() => {}, 1_000);
if (where === "card" || where === "ours") await cardOf(b.bots); else await until(() => where === "step" ? b.bots.turns("nest")[0]?.steps[0]?.execution : b.bots.turns("nest")[0]?.reply);
console.log("READY");
