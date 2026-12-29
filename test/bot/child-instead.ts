// A Bot whose card is open, to whom something is said, to be killed. Prints READY when it stands where the test wants it dead.
import { DatabaseSync } from "node:sqlite";
import { aFolder, cardOf, set } from "./scripted.ts";

const [, , home, where] = process.argv as [string, string, string, string];
const dead = (): never => { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); };
let armed = false; const { prepare } = DatabaseSync.prototype;
DatabaseSync.prototype.prepare = function (sql) {
	const s = prepare.call(this, sql);
	return where !== "stored" || !/^INSERT INTO line/.test(sql) ? s : new Proxy(s, { get: (of, name) => { const f = Reflect.get(of, name) as (...a: unknown[]) => unknown; return typeof f !== "function" ? f : (...a: unknown[]) => { const got = f.apply(of, a); return armed ? dead() : got; }; } });
};
const { look } = aFolder(), { bots } = set(({ step }) => step ? new Promise<never>(() => {}) : look, { home });
setInterval(() => {}, 1_000);
bots.say("nest", "Look there."); await cardOf(bots); armed = true;
bots.watch(() => { const s = bots.turns("nest")[0]!.steps[0]!; if (s.state === "refused" && (where === "decided" || s.result !== undefined)) dead(); });
bots.say("nest", "Hurry.");
