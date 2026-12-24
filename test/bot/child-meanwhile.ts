// A Bot in the middle of a step, to whom something is said, to be killed. Prints READY when it stands where the test wants it dead.
import { DatabaseSync } from "node:sqlite";
import type { BotTool } from "../../src/bot/index.ts";
import { set, until } from "./scripted.ts";

const [, , home, where] = process.argv as [string, string, string, string];
const dead = (): never => { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); };
let armed = false; const { prepare } = DatabaseSync.prototype;
DatabaseSync.prototype.prepare = function (sql) {
	const s = prepare.call(this, sql), stored = where === "stored" && /^INSERT INTO line/.test(sql), logged = where === "logged" && /^UPDATE line SET state = 'read'/.test(sql);
	return !stored && !logged ? s : new Proxy(s, { get: (of, name) => { const f = Reflect.get(of, name) as (...a: unknown[]) => unknown; return typeof f !== "function" ? f : (...a: unknown[]) => { if (logged && armed) dead(); const got = f.apply(of, a); return armed ? dead() : got; }; } });
};
let begun = false, open = (): void => {}; const shut = new Promise<void>((r) => { open = r; });
const hold: BotTool = { tool: { name: "hold", description: "", parameters: { type: "object", properties: {} }, execute: async () => { begun = true; await shut; return { content: "held", isError: false }; } }, asks: () => false };
const { bots } = set(({ line, step }) => line === "Build it." && !step ? { tool: "hold", input: {} } : new Promise<never>(() => {}), { home, tools: () => [hold] });
setInterval(() => {}, 1_000);
bots.say("nest", "Build it."); await until(() => begun); armed = true; bots.say("nest", "Make it blue.");
if (where === "brought") { await until(() => bots.turn(2)?.soon); dead(); }
open();
