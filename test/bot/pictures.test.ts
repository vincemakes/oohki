// Pictures that come with a line: the model sees them, whoever is not given them is told where they are, and none is lost.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { isFile, type Bot } from "../../src/bot/index.ts";
import { aFolder, BLUE, cardOf, HOUR, newHome, RED, set, textOf, type Asked } from "./scripted.ts";
import { LETTER, TALK } from "./papers.ts";
import { begin, BUILDER, CHIEF, crew, give, plan } from "./team.ts";

type Block = { readonly type: string; readonly text?: string; readonly data?: string; readonly mediaType?: string };
/** What the person's lines are made of in one request. */
const given = (a: Asked): Block[][] => a.request.messages.filter((m) => m.role === "user").map((m) => { const { content } = m as { content: string | Block[] }; return typeof content === "string" ? [{ type: "text", text: content }] : [...content]; });
const kinds = (blocks: readonly Block[]): string[] => blocks.map((b) => b.type), file = (home: string, name: string): string => path.join(fs.realpathSync(home), "pictures", name);

test("the model is given the picture before the words, and told where it lies; the line keeps its name, also after a restart", async () => {
	const { bots, log, home } = set(({ line }) => `seen with: ${line}`), id = bots.say("nest", "What is this?", [RED, BLUE]); await bots.quiet();
	const [line] = given(log[0]!), { pictures, said, reply } = bots.turn(id)!; assert.deepEqual([said, reply, pictures!.length], ["What is this?", "seen with: What is this?", 2]);
	assert.deepEqual(kinds(line!).slice(0, 3), ["image", "image", "text"]); assert.deepEqual([line![0]!.data, line![0]!.mediaType, line![1]!.data], [RED.toString("base64"), "image/png", BLUE.toString("base64")]); assert.equal(line![2]!.text, "What is this?");
	for (const name of pictures!) { assert.match(name, /^nest\/[0-9a-f]{32}\.png$/); assert.ok(textOf(line).includes(file(home, name))); assert.ok(bots.reaches("nest", file(home, name)), "it can look again, and nobody is asked"); } assert.deepEqual(fs.readFileSync(file(home, pictures![0]!)), RED);
	bots.say("nest", "The same again.", [RED]); await bots.quiet(); assert.equal(fs.readdirSync(file(home, "nest")).length, 2, "one picture is one file"); assert.deepEqual(bots.picture(pictures![0]!), { file: file(home, pictures![0]!), type: "image/png" }); await bots.close();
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

const FILM = Buffer.from("\0\0\0\x18ftypisom\0\0\0\0rest"), SOUND = Buffer.from("\0\0\0\x18ftypM4A \0\0\0\0rest");
test("what a Bot shows in its answer is kept as it was then, whatever comes of the file", async () => {
	const { bots, home } = set(({ line }) => line), own = bots.filesOf("nest"), put = (name: string, bytes: Buffer): void => { fs.mkdirSync(path.dirname(path.join(own, name)), { recursive: true }); fs.writeFileSync(path.join(own, name), bytes); }, say = async (text: string) => { const id = bots.say("nest", text); await bots.quiet(); return bots.turn(id)!; };
	put("shots/home.png", RED); put("a film.mov", FILM); const first = await say(`Here it is.\n\n![Home](shots/home.png)\n\n![Played](<a film.mov>) and ![again](${own}/a%20film.mov "twice")`); assert.deepEqual(first.shows!.map((x) => x.said), ["shots/home.png", "a film.mov", `${own}/a%20film.mov`]); assert.equal(first.shows![1]!.name, first.shows![2]!.name, "one file");
	const [picture, film] = first.shows!.map((x) => bots.picture(x.name)!); assert.deepEqual([picture!.type, film!.type], ["image/png", "video/mp4"]); put("shots/home.png", BLUE); const second = await say("![Home](shots/home.png)"); assert.deepEqual(fs.readFileSync(picture!.file), RED); assert.deepEqual(fs.readFileSync(bots.picture(second.shows![0]!.name)!.file), BLUE); fs.rmSync(own, { recursive: true });
	assert.deepEqual(fs.readdirSync(file(home, "nest")).filter((n) => !/^\w+\.(png|mp4)$/.test(n)), [], "nothing half done is left"); await bots.close(); const again = set(() => "", { home }); assert.deepEqual(again.bots.turn(first.id)!.shows, first.shows); await again.bots.close();
});

test("it shows nothing that is no picture, that is not there, that it could not read, or that is only an example", async () => {
	const { bots, home } = set(({ line }) => line), own = bots.filesOf("nest"); fs.writeFileSync(path.join(own, "real.png"), RED); fs.writeFileSync(path.join(own, "words.png"), "no picture"); fs.writeFileSync(path.join(own, "sound.mp4"), SOUND); fs.mkdirSync(path.join(own, "folder.png")); fs.writeFileSync(path.join(home, "theirs.png"), RED); fs.symlinkSync(path.join(home, "theirs.png"), path.join(own, "link.png"));
	const id = bots.say("nest", ["real.png), and [a link](real.png", "words.png", "sound.mp4", "folder.png", "gone.png", "link.png", path.join(home, "theirs.png"), "../../../theirs.png", "https://example.com/real.png", "data:image/png;base64,AA"].map((x) => `![x](${x})`).join("\n")); await bots.quiet(); assert.deepEqual(bots.turn(id)!.shows?.map((x) => x.said), ["real.png"]);
	const plain = bots.say("nest", "Write `![x](real.png)`, or:\n```\n![x](real.png)\n```\nReal is in real.png."); await bots.quiet(); assert.equal(bots.turn(plain)!.shows, undefined); await bots.close();
});

test("a name is looked for in the folder of the goal it works for first", async () => {
	const c = crew(); c.bots.say("chief", plan([begin()])); await c.yes(); await c.bots.quiet(); fs.writeFileSync(path.join(c.bots.team!.folder(1), "home.png"), BLUE); fs.writeFileSync(path.join(c.bots.filesOf("builder"), "home.png"), RED);
	const shown = async (id: number) => { await c.bots.quiet(); return fs.readFileSync(c.bots.picture(c.bots.turn(id)!.shows![0]!.name)!.file); }, it = plan([], "![Home](home.png)");
	assert.deepEqual(await shown(c.bots.post(`@Builder ${it}`, 1)[0]!), BLUE); assert.deepEqual(await shown(c.bots.say("builder", it)), RED, "said to it alone, its own is meant"); assert.deepEqual(await shown(c.bots.say("chief", it)), BLUE, "the chief has none of its own"); await c.bots.close();
});

test("what one Bot has shown its chief can show the person, and no other team", async () => {
	const JUNO: Bot = { id: "juno", name: "Juno", role: "You help.", team: "juno" }, c = crew({ bots: [CHIEF, BUILDER, JUNO], next: () => "Here is the logo.\n\n![Logo](logo.png)" }); fs.writeFileSync(path.join(c.bots.filesOf("builder"), "logo.png"), RED);
	await c.say("chief", plan([give("Builder", plan([], "![Logo](logo.png)"))])); await c.bots.quiet(); const [its] = c.bots.turns("builder"), told = c.bots.turns("chief").at(-1)!; assert.match(told.news!, /^tasks/); assert.equal(its!.shows!.length, 1); assert.deepEqual(told.shows, its!.shows);
	assert.equal((await c.say("juno", plan([], "![Logo](logo.png)"))).shows, undefined); await c.bots.close();
});

test("a conversation from before there were pictures goes on", async () => {
	const home = newHome(), one = set(({ line }) => line, { home }); one.bots.say("nest", "Before."); await one.bots.quiet(); await one.bots.close();
	const { DatabaseSync } = await import("node:sqlite"), db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("ALTER TABLE line DROP COLUMN pictures; ALTER TABLE line DROP COLUMN shows"); db.close();
	const two = set(({ line }) => line, { home }); two.bots.say("nest", "After.", [RED]); await two.bots.quiet(); assert.deepEqual(two.bots.turns("nest").map((t) => [t.said, t.pictures?.length]), [["Before.", undefined], ["After.", 1]]); await two.bots.close();
});

test("another file goes with a line under its own name: the model is told where it is and where its words are, and it costs no more", async () => {
	const { bots, log, home } = set(({ line }) => `heard: ${line}`), files = await bots.read("nest", [{ name: "My offer.docx", bytes: LETTER }, { name: "notes.txt", bytes: Buffer.from("Hi.") }, { name: "bad.xlsx", bytes: Buffer.from("PK") }]), id = bots.say("nest", "Is this dear?", [RED], files); await bots.quiet();
	const [line] = given(log[0]!), { pictures: names, said } = bots.turn(id)!, [red, offer, notes, bad] = names!.map((n) => file(home, n)); assert.equal(said, "Is this dear?"); assert.deepEqual(names!.map(isFile), [false, true, true, true]); assert.match(names![1]!, /^nest\/[0-9a-f]{32}\/My offer\.docx$/);
	assert.deepEqual(kinds(line!).filter((k) => k !== "text"), ["image"]); assert.ok(textOf(line).includes(`(From Oohki: The picture they sent with this is the file ${red}. They sent with this the files ${offer} (what it says, as text: ${offer}.txt), ${notes}, ${bad} (no text could be taken from it). Your team can read there too.)`), textOf(line));
	assert.deepEqual(fs.readFileSync(offer!), LETTER); assert.match(fs.readFileSync(`${offer}.txt`, "utf8"), /^Offer\nThe boat costs/); assert.equal(textOf(line).includes("1,200"), false); assert.ok(bots.reaches("nest", `${offer}.txt`)); assert.equal(fs.statSync(offer!).mode & 0o777, 0o600);
	bots.say("nest", "Again.", [], files.slice(0, 1)); await bots.quiet(); assert.deepEqual([fs.readdirSync(path.dirname(offer!)).sort(), bots.turns("nest")[1]!.pictures], [["My offer.docx", "My offer.docx.txt"], [names![1]]]);
	assert.equal(bots.fileSent(names![1]!), offer); for (const n of [names![0]!, `${names![1]!}x`, `${path.dirname(names![1]!)}/..`, `${path.dirname(names![1]!)}/.`, "../secret", offer!]) assert.equal(bots.fileSent(n), undefined, n); assert.equal(bots.picture(names![1]!), undefined); await bots.close();
});

test("a file alone is a line that says its name, and no name leads out of its folder or hides what it is", async () => {
	const { bots, home } = set(() => ""), sent = (...names: string[]) => bots.turn(bots.say("nest", " ", [], names.map((name) => ({ name, bytes: TALK }))))!;
	assert.equal(sent("talk.pptx", "b.zip").said, "talk.pptx, b.zip"); assert.deepEqual(sent("../../secret", "a\0b\n\u202ec.txt", ".hidden", "..", "", "C:\\x\\y.txt").pictures!.map((n) => path.basename(n)), ["secret", "a b c.txt", "hidden", "file", "file", "C x y.txt"]);
	const long = path.basename(sent(`${"\u5408".repeat(200)}.xlsx`).pictures![0]!); assert.ok(long.endsWith("\u5408.xlsx") && Buffer.byteLength(long) < 200, long); await bots.quiet(); assert.ok(fs.readdirSync(file(home, "nest"), { recursive: true }).every((f) => !String(f).includes(".new"))); await bots.close();
});

test("sent while it is at work, and in a new stretch, it is told of a file as of a picture", async () => {
	const { look } = aFolder(), { bots, log, clock } = set(({ line, step }) => line === "Look there." && !step ? look : "ok"), id = bots.say("nest", "Look there."), card = await cardOf(bots); bots.say("nest", "And this.", [], await bots.read("nest", [{ name: "o.docx", bytes: LETTER }])); await bots.answer("nest", card, true); await bots.quiet();
	assert.match(textOf(given(log[1]!)[1]!), /They sent with this the file \S+\/o\.docx \(what it says, as text: \S+\/o\.docx\.txt\)\. /); assert.equal(bots.picturesOf(bots.turn(id)!.meanwhile![0]!.line).length, 1);
	clock.now += 2 * HOUR; bots.say("nest", "What did it cost?"); await bots.quiet(); assert.match(log.at(-1)!.system, /\[sent with it: \S+\/o\.docx \(what it says, as text: \S+\/o\.docx\.txt\)\]/); await bots.close();
});
