// Pictures on their way from the page to the model, and back to every page.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MOST_BYTES, MOST_PICTURES } from "../../src/app/api.ts";
import { BLUE, RED } from "../bot/scripted.ts";
import { app, type App, chatOf, connected, ended, lastSaid } from "./page.ts";

const [red, blue] = [RED, BLUE].map((b) => b.toString("base64")) as [string, string], url = (data: string): string => `data:image/png;base64,${data}`;
type Block = { readonly type: string; readonly text?: string; readonly image_url?: { readonly url: string } };
const got = async (a: App, name: string, token = a.oohki.token): Promise<string> => { const res = await fetch(`${a.served.url}api/picture/${name}`, { headers: { authorization: `Bearer ${token}` } }); return res.ok ? `data:${res.headers.get("content-type")};base64,${Buffer.from(await res.arrayBuffer()).toString("base64")}` : String(res.status); };
const blocks = (m: { content: unknown }): Block[] => typeof m.content === "string" ? [{ type: "text", text: m.content }] : m.content as Block[];

test("what is sent with a line is seen by the model and on every page, also when there are no words", async () => {
	const seen: Block[][] = [], a = await connected((m) => { seen.push(blocks(m.at(-1)!)); return "A red point."; }), p = await a.page(), { id } = await a.ask("say", { text: "", pictures: [red, blue] }), turn = await ended(p, id);
	assert.equal(turn.reply, "A red point."); assert.deepEqual(seen[0]!.flatMap((b) => b.image_url?.url ?? []), [url(red), url(blue)]); assert.equal(turn.pictures!.length, 2); assert.deepEqual(await Promise.all(turn.pictures!.map((name) => got(a, name))), [url(red), url(blue)]);
	for (const name of ["oohki/..%2F..%2Ftoken", "oohki/none.png", ""]) assert.equal(await got(a, name), "404", name); assert.equal(await got(a, turn.pictures![0]!, "another"), "401"); await a.close();
});

test("in the team chat too", async () => {
	const a = await connected(() => "Seen."), p = await a.page(); await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" }); const { ids } = await a.ask("post", { text: "@Builder like this", pictures: [red] }); await ended(p, ids[0]!);
	const post = chatOf(p).posts[0]!; assert.equal(post.kind === "said" && await got(a, post.pictures![0]!), url(red)); await a.close();
});

test("what a Bot shows is on every page, in its own conversation and in the team chat", async () => {
	const a = await connected(() => "Done.\n\n![Home](home.png)"), p = await a.page(); fs.writeFileSync(path.join(a.oohki.bots.filesOf("oohki"), "home.png"), RED); const { id } = await a.ask("say", { text: "Show me." }), { shows } = await ended(p, id); assert.equal(shows![0]!.said, "home.png"); assert.equal(await got(a, shows![0]!.name), url(red));
	await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" }); await a.ask("post", { text: "Here too." }); await a.oohki.bots.quiet(); const answers = (await a.page()).state().teams[0]!.chat.posts.flatMap((x) => x.kind === "answer" ? [x.shows] : []); assert.deepEqual(answers, [shows]); await a.close();
});

test("a model that takes no pictures is told that there was one, and the conversation goes on", async () => {
	const seen: Block[][] = [], a = await connected((m) => { seen.push(blocks(m.findLast((x) => x.role === "user")!)); return `heard: ${lastSaid(m).slice(0, 30)}`; }), p = await a.page(), asked = () => a.service.heard.filter((h) => h.url.endsWith("/completions")).length; a.service.says.blind = true;
	const turn = await ended(p, (await a.ask("say", { text: "What is this?", pictures: [red] })).id); assert.equal(turn.state, "done"); assert.deepEqual(seen[0]!.map((b) => b.type), seen[0]!.map(() => "text")); assert.match(seen[0]!.map((b) => b.text).join(""), /^\(From Oohki: they sent a picture here, and you were not given it[^]+What is this\?[^]+the file \/\S+\.png/); assert.equal(asked(), 2);
	assert.equal((await ended(p, (await a.ask("say", { text: "And now?" })).id)).state, "done"); assert.equal(asked(), 3, "it is not tried again"); await a.close();
});

test("what is no picture, too large or too many is refused, and nothing is kept", async () => {
	const a = await app(), large = Buffer.concat([RED, Buffer.alloc(MOST_BYTES)]).toString("base64"); for (const [body, status] of [[{ text: "x", pictures: [Buffer.from("hello").toString("base64")] }, 422], [{ text: "x", pictures: [large] }, 422], [{ text: "x", pictures: Array(MOST_PICTURES + 1).fill(red) }, 400], [{ text: "x", pictures: "red" }, 400], [{ text: "x", pictures: [5] }, 400], [{ text: " ", pictures: [] }, 400]] as const) assert.equal((await a.ask("say", body as never)).status, status);
	assert.equal(a.oohki.bots.turns("oohki").length, 0); const some = Buffer.concat([RED, Buffer.alloc(MOST_BYTES - RED.length)]).toString("base64"); assert.ok((await a.ask("say", { text: "x", pictures: Array(MOST_PICTURES).fill(some) })).id, "as many and as large as is said"); await a.close();
});
