// Pictures that come with a line: the model sees them, whoever is not given them is told where they are, and none is lost.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Bot } from "../../src/bot/index.ts";
import { aFolder, BLUE, cardOf, HOUR, newHome, RED, set, textOf, type Asked } from "./scripted.ts";
import { BUILDER, CHIEF, crew, plan } from "./team.ts";

type Block = { readonly type: string; readonly text?: string; readonly data?: string; readonly mediaType?: string };
/** What the person's lines are made of in one request. */
const given = (a: Asked): Block[][] => a.request.messages.filter((m) => m.role === "user").map((m) => { const { content } = m as { content: string | Block[] }; return typeof content === "string" ? [{ type: "text", text: content }] : [...content]; });
const kinds = (blocks: readonly Block[]): string[] => blocks.map((b) => b.type), file = (home: string, name: string): string => path.join(fs.realpathSync(home), "pictures", name);

test("the model is given the picture before the words, and told where it lies; the line keeps its name, also after a restart", async () => {
	const { bots, log, home } = set(({ line }) => `seen with: ${line}`), id = bots.say("nest", "What is this?", [RED, BLUE]); await bots.quiet();
	const [line] = given(log[0]!), { pictures, said, reply } = bots.turn(id)!; assert.deepEqual([said, reply, pictures!.length], ["What is this?", "seen with: What is this?", 2]);
	assert.deepEqual(kinds(line!).slice(0, 3), ["image", "image", "text"]); assert.deepEqual([line![0]!.data, line![0]!.mediaType, line![1]!.data], [RED.toString("base64"), "image/png", BLUE.toString("base64")]); assert.equal(line![2]!.text, "What is this?");
	for (const name of pictures!) { assert.match(name, /^nest\/[0-9a-f]{32}\.png$/); assert.ok(textOf(line).includes(file(home, name))); assert.ok(bots.reaches("nest", file(home, name)), "it can look again, and nobody is asked"); } assert.deepEqual(fs.readFileSync(file(home, pictures![0]!)), RED);
	bots.say("nest", "The same again.", [RED]); await bots.quiet(); assert.equal(fs.readdirSync(file(home, "nest")).length, 2, "one picture is one file"); assert.equal(bots.picture(pictures![0]!), `data:image/png;base64,${RED.toString("base64")}`); await bots.close();
	const again = set(() => "", { home }); assert.deepEqual(again.bots.turn(id)!.pictures, pictures); await again.bots.close();
});

test("a picture alone is a line too, and a line without one is as it was", async () => {
	const { bots, log } = set(({ line }) => line), alone = bots.say("nest", "  ", [RED]); await bots.quiet(); const words = bots.say("nest", "Hello."); await bots.quiet();
	assert.deepEqual([bots.turn(alone)!.said, bots.turn(alone)!.pictures!.length, bots.turn(words)!.pictures], ["(a picture)", 1, undefined]); assert.deepEqual(kinds(given(log[1]!)[1]!), ["text"]); assert.ok(given(log[0]!)[0]!.every((b) => b.type === "image" || b.text), "no service takes an empty text"); await bots.close();
});

test("what is no picture is refused with its line, whatever it is called", async () => {
	const { bots, home } = set(() => ""); for (const bad of ["<svg/>", "%PDF-1.7", ""]) assert.throws(() => bots.say("nest", "Look.", [RED, Buffer.from(bad)]), /no picture/); assert.equal(bots.turns("nest").length, 0);
	const [name] = bots.turn(bots.say("nest", "Look.", [RED]))!.pictures!; await bots.quiet(); fs.writeFileSync(file(home, "../secret.png"), RED); for (const n of ["../secret.png", "nest/../../secret.png", `${name}.bak`, path.join(home, "secret.png")]) assert.equal(bots.picture(n), undefined, n); await bots.close();
});

test("sent while it is at work, it is seen with the word it came with, and the words are found in the log as before", async () => {
	const { look } = aFolder(), { bots, log } = set(({ line, step }) => line === "Look there." && !step ? look : `did: ${line}`), id = bots.say("nest", "Look there."), card = await cardOf(bots), one = bots.say("nest", "Like this.", [RED]), two = bots.say("nest", "Not like this.", [BLUE]); await bots.answer("nest", card, true); await bots.quiet();
	const word = given(log[1]!)[1]!; assert.deepEqual(word.filter((b) => b.type === "image").map((b) => b.data), [RED, BLUE].map((b) => b.toString("base64"))); assert.match(textOf(word), /The picture they sent with this is the file \S+\/pictures\/nest\/\w+\.png\. /);
	assert.deepEqual(bots.turn(id)!.meanwhile!.map((m) => [m.line, m.said, bots.picturesOf(m.line).length]), [[one, "Like this.", 1], [two, "Not like this.", 1]]); assert.deepEqual([bots.turn(one)!.readIn, bots.turn(one)!.pictures!.length, bots.turn(id)!.pictures], [id, 1, undefined]); await bots.close();
});

test("in a new stretch it is not sent again, and the Bot knows where it is", async () => {
	const { bots, log, clock, home } = set(({ line }) => line), id = bots.say("nest", "Our house.", [RED]); await bots.quiet(); clock.now += 2 * HOUR; bots.say("nest", "What colour was it?"); await bots.quiet();
	const last = log.at(-1)!; assert.equal(given(last).flat().some((b) => b.type === "image"), false); assert.ok(last.system.includes(`They: Our house.\n[sent with it: ${file(home, bots.turn(id)!.pictures![0]!)}]`)); await bots.close();
});

test("in the team chat all of the team can look at it, whoever it was for, and no other team", async () => {
	const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, c = crew({ bots: [CHIEF, BUILDER, JUNO] }), [id] = c.bots.post(`@Builder ${plan([], "Built.")}`, undefined, "chief", [RED]); await c.bots.quiet();
	const [name] = c.bots.turn(id!)!.pictures!, at = file(c.home, name!); assert.match(name!, /^chief\//); assert.deepEqual(["chief", "builder", "juno"].map((b) => c.bots.reaches(b, at)?.own), [false, false, undefined]); assert.deepEqual(c.bots.saidAt(c.bots.posts()[0]!.id)[0]!.pictures, [name]);
	c.bots.post(plan([], "Seen.")); await c.bots.quiet(); assert.ok(textOf(given(c.log.at(-1)!).at(-1)).includes(`[sent with it: ${at}]`), "the chief hears of it"); await c.bots.close();
});

test("a conversation from before there were pictures goes on", async () => {
	const home = newHome(), one = set(({ line }) => line, { home }); one.bots.say("nest", "Before."); await one.bots.quiet(); await one.bots.close();
	const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("ALTER TABLE line DROP COLUMN pictures"); db.close();
	const two = set(({ line }) => line, { home }); two.bots.say("nest", "After.", [RED]); await two.bots.quiet(); assert.deepEqual(two.bots.turns("nest").map((t) => [t.said, t.pictures?.length]), [["Before.", undefined], ["After.", 1]]); await two.bots.close();
});
