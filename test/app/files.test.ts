// Files on their way from the page to a Bot, and back to every page.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { MOST_BYTES, MOST_SENT, MOST_TOGETHER } from "../../src/app/api.ts";
import type { Openers } from "../../src/app/made.ts";
import { LETTER } from "../bot/papers.ts";
import { RED } from "../bot/scripted.ts";
import { app, chatOf, connected, ended } from "./page.ts";

const file = (name: string, bytes: Buffer) => ({ name, data: bytes.toString("base64") }), offer = file("Offer.docx", LETTER);

test("a file is sent with a line, the model is told where its words are, and every page has its name", async () => {
	const heard: string[] = [], a = await connected((m) => { heard.push(JSON.stringify(m.at(-1))); return "1,200 euro."; }), p = await a.page(), { id } = await a.ask("say", { text: "", files: [offer, file("a.csv", Buffer.from("1,2"))], pictures: [RED.toString("base64")] }), turn = await ended(p, id);
	assert.deepEqual([turn.said, turn.pictures!.length, turn.files!.map((f) => path.basename(f))], ["Offer.docx, a.csv", 1, ["Offer.docx", "a.csv"]]); const its = /as text: (\S+\.docx\.txt)\)/.exec(heard[0]!)![1]!; assert.match(fs.readFileSync(its, "utf8"), /1,200 euro/);
	await a.ask("hire", { name: "Builder", does: "Builds.", colour: "blue" }); const { ids } = await a.ask("post", { text: "@Builder see this", files: [offer] }); await ended(p, ids[0]!); const post = chatOf(p).posts[0]!; assert.ok(post.kind === "said"); assert.deepEqual([post.files, post.pictures], [[turn.files![0]], undefined]); await a.close();
});

test("a click opens it in the program for it; a page from elsewhere, and what nobody knows, is only shown where it is", async () => {
	const log: string[] = [], one = (how: string) => (at: string): void => { log.push(`${how} ${path.basename(at)}`); }, openers: Openers = { window: one("window"), program: one("program"), folder: one("folder") }, a = await connected(() => "ok", { openers }), p = await a.page();
	const { files } = await ended(p, (await a.ask("say", { text: "x", files: [offer, file("index.html", Buffer.from("<script>")), file("run.command", Buffer.from("ls"))] })).id); for (const name of files!) assert.equal((await a.ask("openSent", { name })).ok, true); assert.deepEqual(log, ["program Offer.docx", "folder index.html", "folder run.command"]);
	for (const name of ["oohki/none", "../token", `${path.dirname(files![0]!)}/..`]) assert.equal((await a.ask("openSent", { name })).ok, false, name); assert.equal(log.length, 3); await a.close(); const b = await connected(() => "ok", { openers: {} }), q = await b.page(); assert.equal((await b.ask("openSent", { name: (await ended(q, (await b.ask("say", { text: "x", files: [offer] })).id)).files![0]! })).ok, false); await b.close();
});

test("as many and as much as may go together goes, and more is refused with nothing kept", async () => {
	const a = await app(), many = Array(MOST_SENT + 1).fill(offer), large = file("a.bin", Buffer.alloc(MOST_TOGETHER));
	for (const [body, status] of [[{ text: "x", files: many }, 400], [{ text: "x", files: many.slice(1), pictures: [RED.toString("base64")] }, 400], [{ text: "x", files: [{ name: "a" }] }, 400], [{ text: "x", files: [null] }, 400], [{ text: "x", files: "a" }, 400], [{ text: "x", files: [large, file("b.bin", Buffer.alloc(MOST_BYTES))] }, 413]] as const) assert.equal((await fetch(`${a.served.url}api/say`, { method: "POST", headers: { authorization: `Bearer ${a.oohki.token}`, "content-type": "application/json" }, body: JSON.stringify(body) })).status, status);
	assert.equal(a.oohki.bots.turns("oohki").length, 0); assert.ok((await a.ask("say", { text: "x", files: [large] })).id); await a.close();
});
