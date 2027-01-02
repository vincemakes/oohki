// Bots that work together, to be killed. Prints READY when they stand where the test wants them dead.
import { DatabaseSync } from "node:sqlite";
import { until } from "./scripted.ts";
import { begin, crew, give, plan, WAIT } from "./team.ts";

const [, , home, where] = process.argv as [string, string, string, string];
const dead = (): never => { console.log("READY"); for (;;) Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1_000); };
/** Dies right after this was written down, before anybody could say so. */
const after: Readonly<Record<string, RegExp>> = { begun: /^INSERT INTO goal/, given: /^COMMIT/, ended: /^UPDATE task SET state/, instead: /^COMMIT/, stopped: /^COMMIT/, dropped: /^COMMIT/, half: /^INSERT INTO post .*'said'/, said: /^COMMIT/, begun_line: /^UPDATE line SET state = 'working'/, answered: /^UPDATE line SET state = 'done'/ };
/** It counts only once this is on its way. */
const from: Readonly<Record<string, RegExp>> = { given: /^INSERT INTO task/, instead: /^UPDATE task SET state/, stopped: /^UPDATE goal SET state/, dropped: /^UPDATE line SET state = 'dropped'/, said: /^INSERT INTO post .*'said'/ };
/** In the team chat it is the second thing said there. */
const inChat = ["half", "said", "begun_line", "answered"].includes(where); let waits = inChat;
if (after[where]) {
	let armed = !from[where]; const { exec, prepare } = DatabaseSync.prototype;
	DatabaseSync.prototype.exec = function (sql) { exec.call(this, sql); if (armed && !waits && after[where]!.test(sql)) dead(); };
	DatabaseSync.prototype.prepare = function (sql) {
		const s = prepare.call(this, sql); if (!waits && from[where]?.test(sql)) armed = true;
		return !after[where]!.test(sql) ? s : new Proxy(s, { get: (of, name) => { const f = Reflect.get(of, name) as (...a: unknown[]) => unknown; return typeof f !== "function" ? f : (...a: unknown[]) => { const got = f.apply(of, a); return waits ? got : dead(); }; } });
	};
}
const c = crew({ home });
if (inChat) { c.bots.post("Not before Friday."); await c.bots.quiet(); waits = false; c.bots.post("@Builder @Writer Start."); await c.bots.quiet(); throw new Error("nobody killed it"); }
if (where === "instead") {
	c.bots.say("chief", plan([begin(), give("Builder", plan([{ tool: "refuse", input: { code: "network" } }]))])); await c.yes(); await until(() => c.bots.turns("builder")[0]?.state === "failed" && c.bots.turns("chief")[0]!.state === "done");
	c.bots.say("chief", plan([give("Writer", plan([], "Written."), { instead_of: 1, goal: "g1" })])); await c.bots.quiet(); throw new Error("nobody killed it");
}
c.bots.say("chief", plan([begin({ team: [{ name: "Builder" }, { name: "Tester", does: "tries" }] }), give("Builder", plan([], "Built.")), give("Tester", plan(["working", "stopped", "dropped"].includes(where) ? [WAIT] : [], "Tried.")), ...(where === "dropped" ? [{ tool: "refuse", input: {} }] : [])]));
await c.yes();
setInterval(() => {}, 1_000);
if (where === "stopped" || where === "dropped") {
	const chief = await until(() => c.bots.list().length > 3 && c.bots.turns("tester")[0]?.steps[0]?.execution && c.bots.turns("builder")[0]?.state === "done" && ["done", "failed"].includes(c.bots.turns("chief")[0]!.state) ? c.bots.turns("chief")[0] : undefined);
	if (where === "stopped") c.bots.team!.stop(1); else c.bots.drop(chief.id);
}
if (where === "working") { await until(() => c.bots.list().length > 3 && c.bots.turns("tester")[0]?.steps[0]?.execution && c.bots.turns("builder")[0]?.state === "done"); dead(); }
