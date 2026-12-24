// What the page is told of a schedule, and what the person does with it there.
import test from "node:test";
import assert from "node:assert/strict";
import type { PageHolds } from "../../src/app/api.ts";
import { until } from "../bot/scripted.ts";
import { connected, ended, lastIsResult, lastSaid, type Page } from "./page.ts";

const NEWS = { title: "News", task: "Look for news.\nTell me only when there is some.", time: "09:00", days: ["mon", "tue", "wed", "thu", "fri"] };
/** What it holds, as the page has heard it last. */
const times = (p: Page): PageHolds["times"] => (p.events.findLast((e) => e.type === "holds")?.holds ?? p.state().bots[0]!.holds).times;

test("the card says all of it; after the yes it is in the list, and what is done there is seen there", async () => {
	let says = "Two new things.";
	const a = await connected((m) => lastSaid(m).includes("(schedule 1, ") ? says : lastSaid(m) === "Pause it." && !lastIsResult(m) ? { tool: "schedule", input: { number: 1, state: "paused" } } : lastIsResult(m) ? "ok" : { tool: "schedule", input: NEWS }), p = await a.page(), { id } = await a.ask("say", { text: "News on weekdays, please." });
	const asks = (await ended(p, id, "waiting")).steps[0]!; assert.equal(asks.place, "News"); const { next, ...sets } = asks.sets!; assert.deepEqual(sets, { ...NEWS, date: null }); assert.ok(next! > Date.now()); assert.deepEqual(times(p), []);
	await a.ask("answer", { card: asks.card!, yes: true }); await ended(p, id); const [it] = await until(() => times(p).length ? times(p) : undefined); assert.deepEqual([it!.id, it!.title, it!.task, it!.paused, it!.next, it!.runs], [1, "News", NEWS.task, false, next, []]);
	const go = (what: "run" | "on" | "pause" | "remove", id = 1) => a.ask("time", { id, what }); assert.equal((await go("run")).ok, true); const run = await until(() => [...p.turns.values()].find((t) => t.timed && t.state === "done"));
	assert.deepEqual([run.said, run.reply, run.timed], ["News", "Two new things.", { title: "News", due: null, late: false, missed: 0, quiet: false }]); await until(() => times(p)[0]!.runs[0]?.state === "done"); assert.equal(times(p)[0]!.runs[0]!.line, run.id);
	says = "NOTHING_NEW"; await go("run"); const quiet = await until(() => [...p.turns.values()].find((t) => t.timed?.quiet)); assert.equal(quiet.reply, "", "the word is for Oohki and not for them"); await until(() => times(p)[0]!.runs[0]?.quiet);
	await go("pause"); await until(() => times(p)[0]!.paused); assert.equal(times(p)[0]!.next, next, "when it would be"); await go("on"); await until(() => !times(p)[0]!.paused); await a.ask("say", { text: "Pause it." }); await until(() => times(p)[0]!.paused);
	assert.equal((await go("remove", 7)).ok, false); assert.equal((await a.ask("time", { id: 1, what: "burn" as "run" })).status, 400); await go("remove"); await until(() => !times(p).length); assert.equal((await go("run")).ok, false); p.close(); const again = await a.page(); assert.equal(again.turns.get(run.id)!.said, "News", "what it did is still there"); again.close(); await a.close();
});
