// The tool with which a Bot tries its own page. What the page does is tested with the real window, in test/desktop.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { KEPT, lookAt, type Trial, type Tried } from "../../src/app/stage.ts";
import { newHome, textOf } from "../bot/scripted.ts";
import { connected, lastIsResult, lastSaid } from "./page.ts";

const FINE: Tried = { title: "Runner", size: [390, 844], ms: 1500, text: "Score 3", looks: ["/x/look-1.jpg"], js: ["3"], wrong: ["x is not defined"], missing: ["https://cdn.example/a.js"] };

test("without a window there is no such tool; with one it asks nobody, and the Bot hears all that came of it", async () => {
	const given: string[] = [], trials: Trial[] = [], heard: string[] = []; const model = (m: { role: string; content: unknown }[], tools: string) => { given.push(tools); if (!lastIsResult(m)) return { tool: "try_page", input: JSON.parse(lastSaid(m).split("\n")[0]!) as object }; heard.push(textOf(m.at(-1)!.content)); return "Seen."; };
	const plain = await connected((_, tools) => { given.push(tools); return "Hello."; }); await plain.ask("say", { text: "hi" }); await plain.oohki.bots.quiet(); assert.equal(given.at(-1)!.includes("try_page"), false); await plain.close();
	const a = await connected(model, { stage: async (trial) => { trials.push(trial); return FINE; } }), own = a.oohki.bots.placeOf("oohki").own, say = async (input: object): Promise<string> => { await a.ask("say", { text: JSON.stringify(input) }); await a.oohki.bots.quiet(); return heard.at(-1)!; };
	const told = await say({ path: "game/index.html", phone: true, do: [{ press: "Space" }] }); assert.equal(given.at(-1)!.includes("try_page"), true); assert.deepEqual(trials, [{ bot: "oohki", file: path.join(own, "game/index.html"), phone: true, anew: false, acts: [{ press: "Space" }], looks: path.join(own, ".looks") }]);
	for (const part of [/^"Runner", 390 by 844\. 1\.5 seconds/, /Pictures, read them to see it: \/x\/look-1\.jpg/, /js 1: 3/, /Errors:\nx is not defined/, /https:\/\/cdn\.example\/a\.js/, /Score 3/]) assert.match(told, part); assert.equal(a.oohki.bots.turns("oohki").at(-1)!.steps[0]!.state, "done");
	assert.match(await say({ path: path.join(newHome(), "a.html") }), /not in your folder/); assert.match(await say({ path: "a.png" }), /Name the \.html file/); assert.match(await say({ path: "a.html", do: [{ wait: 20_000 }, { press: "a", hold: 10_001 }] }), /At most 30 seconds/); assert.match(await say({ path: "a.html", do: Array.from({ length: 7 }, () => ({ look: true })) }), /At most 6 pictures/); assert.equal(trials.length, 1); await a.close();
});

test("only the last pictures are kept", () => { const dir = newHome(); assert.equal(new Set(Array.from({ length: 200 }, (_, n) => lookAt(dir, n))).size, KEPT); assert.deepEqual(fs.readdirSync(dir), []); });
