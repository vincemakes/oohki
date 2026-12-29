// A process that ends, or is killed, while its Bot runs on Claude Code or Codex. Prints READY when the program is at work.
import path from "node:path";
import { noteTemporary } from "../../src/harness/process.ts";
import { until } from "../bot/scripted.ts";
import { brain } from "./brain.ts";
import type { By } from "./stand.ts";

const [, , root, by] = process.argv as [string, string, string, By], b = brain({ root, by, skills: () => [{ name: "tidy", text: "---\nname: tidy\ndescription: How to tidy up.\n---\nSlowly." }] });
noteTemporary(path.join(root, "temporary"));
b.bots.say("nest", `Please.\ndo: ${JSON.stringify([{ run: "long", takes: path.join(root, "never") }])}`);
await until(() => b.stand.text("ran"));
process.on("SIGTERM", () => { void b.close().then(() => process.exit(0)); });
console.log("READY");
