// A Bot with a schedule, to be killed. Prints READY when it stands where the test wants it dead.
import { DatabaseSync } from "node:sqlite";
import { until } from "./scripted.ts";
import { BUILDER, crew, plan } from "./team.ts";

const [, , home, where] = process.argv as [string, string, string, string];
const dead = (): never => { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); };
let armed = false; const { exec, prepare } = DatabaseSync.prototype;
/** Dies right after this was written down. */
const after: Readonly<Record<string, RegExp>> = { agreed: /^INSERT INTO schedule/, line: /^INSERT INTO line/, noted: /^COMMIT/ };
DatabaseSync.prototype.exec = function (sql) { exec.call(this, sql); if (armed && after[where]?.test(sql)) dead(); };
DatabaseSync.prototype.prepare = function (sql) {
	const s = prepare.call(this, sql);
	return !after[where]?.test(sql) ? s : new Proxy(s, { get: (of, name) => { const f = Reflect.get(of, name) as (...a: unknown[]) => unknown; return typeof f !== "function" ? f : (...a: unknown[]) => { const r = f.apply(of, a); return armed ? dead() : r; }; } });
};
const c = crew({ home, alone: true, bots: [BUILDER], clock: { now: Date.UTC(2026, 11, 23, 21) } });
setInterval(() => {}, 1_000);
const task = "say: Looked."; c.bots.say("builder", plan([{ tool: "schedule", input: { title: "News", task, time: "09:00" } }]));
if (where === "agreed") armed = true;
await c.yes("builder"); await c.bots.quiet();
armed = true; c.clock.now = Date.UTC(2026, 11, 24, 9); c.bots.times.look();
if (where === "working") { await until(() => c.bots.turns("builder").at(-1)!.state === "working"); dead(); }
