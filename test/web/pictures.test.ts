// Sending pictures in a real browser: put into the box in three ways, seen before they are sent, and where they were said.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import type { Page } from "playwright-core";
import { LETTER } from "../bot/papers.ts";
import { RED, until } from "../bot/scripted.ts";
import { set } from "./browser.ts";

/** One colour, as wide and as high as said. */
const drawn = async (page: Page, width: number, height: number, colour = "teal", type = "image/png"): Promise<Buffer> => Buffer.from(await page.evaluate(([w, h, c, t]) => { const x = document.createElement("canvas"); x.width = w; x.height = h; const b = x.getContext("2d")!; b.fillStyle = c; b.fillRect(0, 0, w, h); return x.toDataURL(t).split(",")[1]!; }, [width, height, colour, type] as const), "base64");
/** What a program puts on the clipboard, or somebody holds over the window. */
const held = (page: Page, some: readonly { name: string; type: string; bytes: Buffer }[], words: Record<string, string> = {}) => page.evaluateHandle(([files, texts]) => { const d = new DataTransfer(); for (const f of files) d.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type })); for (const [type, text] of Object.entries(texts)) d.setData(type, text); return d; }, [some.map((f) => ({ name: f.name, type: f.type, data: f.bytes.toString("base64") })), words] as const);
const open = async () => {
	const seen: string[][] = [], x = await set((m) => { const c = m.findLast((y) => y.role === "user")!.content; seen.push(typeof c === "string" ? [] : (c as { image_url?: { url: string } }[]).flatMap((b) => b.image_url?.url ?? [])); return "Seen."; }), { page } = x;
	const box = page.getByRole("textbox", { name: "Message Oohki" }), send = page.getByRole("button", { name: "Send" }), waits = page.locator(".waits img"), paste = async (d: Awaited<ReturnType<typeof held>>): Promise<boolean> => box.evaluate((b, clipboardData) => b.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true })), d);
	return { ...x, seen, box, send, waits, paste, file: (bytes: Buffer, name = "a.png", type = "image/png") => ({ name, type, bytes }), pick: async (...files: { name: string; mimeType: string; buffer: Buffer }[]) => { const chooser = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Add pictures or files" }).click(); await (await chooser).setFiles(files); } };
};

test("pasted, chosen or let go over the window, a picture waits in the box; one can be left out, and the rest goes with the line", async () => {
	const { page, a, seen, box, send, waits, paste, file, pick, end } = await open(); assert.equal(await send.isDisabled(), true);
	assert.equal(await paste(await held(page, [file(RED)])), false, "it is taken and not written"); await until(async () => await waits.count() === 1); assert.equal(await send.isDisabled(), false, "a picture is enough");
	await pick({ name: "b.png", mimeType: "image/png", buffer: await drawn(page, 40, 30) }); await until(async () => await waits.count() === 2);
	const over = await held(page, [file(await drawn(page, 30, 40, "coral"))]); await page.dispatchEvent(".thread, .hello", "dragover", { dataTransfer: over }); await page.locator(".word").getByText("Let go to add it").waitFor(); await page.dispatchEvent(".thread, .hello", "drop", { dataTransfer: over }); await until(async () => await waits.count() === 3); assert.equal(await page.getByText("Let go to add it").count(), 0);
	const leave = page.getByRole("button", { name: "Leave it out" }), shown = () => leave.evaluateAll((all) => all.map((b) => Number(getComputedStyle(b).opacity))); await page.mouse.move(5, 5); await until(async () => (await shown()).join() === "0,0,0"); await waits.nth(1).hover(); await until(async () => (await shown()).join() === "0,1,0"); await leave.nth(1).click(); assert.equal(await waits.count(), 2); await box.fill("What are these?"); await box.press("Enter"); await until(async () => await waits.count() === 0 && await box.inputValue() === "");
	await page.locator(".shots img").nth(1).waitFor(); assert.equal(await page.locator(".shots + .me").innerText(), "What are these?"); await a.oohki.bots.quiet(); assert.equal(seen[0]!.length, 2); assert.equal(seen[0]![0], `data:image/png;base64,${RED.toString("base64")}`, "as it was"); await end();
});

/** Half a second of a moving square, as the browser itself writes it. */
const filmed = async (page: Page): Promise<Buffer> => Buffer.from(await page.evaluate(async () => {
	const x = document.createElement("canvas"); x.width = 320; x.height = 200; const b = x.getContext("2d")!, r = new MediaRecorder(x.captureStream(30), { mimeType: "video/webm" }), parts: Blob[] = []; r.ondataavailable = (e) => { parts.push(e.data); }; const over = new Promise((ok) => { r.onstop = ok; }); r.start();
	for (let i = 0; i < 15; i++) { b.fillStyle = "teal"; b.fillRect(0, 0, 320, 200); b.fillStyle = "coral"; b.fillRect(i * 15, 60, 80, 80); await new Promise((ok) => { setTimeout(ok, 33); }); } r.stop(); await over; return [...new Uint8Array(await new Blob(parts).arrayBuffer())];
}));
test("what a Bot shows stands under its words, and opens large; what is not shown is a name to click, and nothing is loaded from elsewhere", async () => {
	let says = ""; const { page, a, end } = await set(() => says, { app: { openers: { program: () => {}, folder: () => {} } } }), own = a.oohki.bots.filesOf("oohki"), put = (name: string, bytes: Buffer): void => fs.writeFileSync(path.join(own, name), bytes), last = page.locator(".oo").last(), say = async (text: string) => { says = text; await a.ask("say", { text: "Show me." }); await a.oohki.bots.quiet(); };
	put("home.png", await drawn(page, 900, 600)); put("game.webm", await filmed(page)); await say("Here they are.\n\n![The first page](home.png)\n\n![The game](game.webm)"); const home = last.getByRole("button", { name: "See it larger: The first page" }), game = last.getByRole("button", { name: "Play it: The game" }); await home.locator("img").waitFor(); await until(() => game.locator("video").evaluate((v) => (v as HTMLVideoElement).videoWidth === 320));
	assert.equal(await last.locator(".t").innerText(), "Here they are."); const [one, two, words] = await Promise.all([home, game, last.locator(".t")].map(async (x) => (await x.boundingBox())!)); assert.deepEqual([one!.height, Math.round(one!.width), two!.y], [164, 246, one!.y]); assert.ok(one!.y > words!.y + words!.height && one!.x === words!.x && two!.x > one!.x);
	await home.click(); const large = page.getByRole("dialog"); await large.locator("img").waitFor(); await page.keyboard.press("Escape"); await large.waitFor({ state: "detached" }); await game.click(); const film = large.locator("video"); await until(() => film.evaluate((v) => (v as HTMLVideoElement).currentTime > 0)); await film.click(); assert.equal(await large.count(), 1, "it is stopped with a click, and not closed"); await page.keyboard.press("Escape"); await large.waitFor({ state: "detached" });
	await say("![Only this](home.png)"); await last.getByRole("button", { name: "See it larger: Only this" }).waitFor(); assert.deepEqual(await last.locator(".t").allInnerTexts(), [], "no bubble for words that are not there"); put("bad.png", Buffer.concat([RED.subarray(0, 20), Buffer.from("broken")])); put("plan.md", Buffer.from("x")); await say("![Bad](bad.png)\n\n![Plan](plan.md) ![Gone](gone.png) ![Theirs](https://example.com/a.png)");
	// Its name stands in the words too, before there is a picture to try.
	await last.locator(".shown").getByRole("button", { name: "Bad", exact: true }).waitFor(); await last.getByRole("button", { name: "Plan", exact: true }).waitFor(); assert.equal(await last.getByText("Gone").count(), 1); assert.equal(await last.getByRole("link", { name: "Theirs" }).getAttribute("href"), "https://example.com/a.png"); assert.equal(await last.locator("img, video").count(), 0);
	await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll(".shot")].every((e) => e.getBoundingClientRect().right <= innerWidth))); await end();
});

test("a line that is only a picture has no words of ours in it; the picture opens large, and is there after a reload", async () => {
	const { page, box, waits, paste, file, end } = await open(); await paste(await held(page, [file(await drawn(page, 900, 600))])); await waits.waitFor(); await box.press("Enter"); const shot = page.getByRole("button", { name: "See it larger" }); await shot.locator("img").waitFor(); const thread = page.locator(".thread"); await thread.getByText("Seen.").waitFor(); assert.equal(await page.locator(".me").count(), 0); assert.equal(await thread.getByText("(a picture)").count(), 0);
	for (const close of [() => page.keyboard.press("Escape"), () => page.getByRole("button", { name: "Close" }).click()]) { await shot.click(); const large = page.getByRole("dialog", { name: "A picture" }); await large.waitFor(); const { width, height } = (await large.locator("img").boundingBox())!; assert.ok(width > 800 && height < 700, `${width} x ${height}`); await close(); await large.waitFor({ state: "detached" }); }
	await page.reload(); await shot.locator("img").waitFor(); assert.equal((await shot.boundingBox())!.height, 148); await end();
});

test("a large one is made smaller, one of a kind that no model takes becomes another, and there are no more than eight", async () => {
	const { page, a, seen, box, waits, paste, file, pick, end } = await open(), bmp = Buffer.concat([Buffer.from("424d3a0000000000000036000000280000000100000001000000010018000000000004000000000000000000000000000000000000000000ff00", "hex")]);
	await paste(await held(page, [file(await drawn(page, 5000, 2500)), file(await drawn(page, 3000, 6000, "teal", "image/jpeg"), "b.jpg", "image/jpeg"), file(bmp, "c.bmp", "image/bmp")])); await until(async () => await waits.count() === 3); assert.deepEqual(await waits.evaluateAll((all) => all.map((i) => { const { naturalWidth: w, naturalHeight: h, src } = i as HTMLImageElement; return `${src.slice(5, src.indexOf(";"))} ${w} ${h}`; })), ["image/png 2000 1000", "image/jpeg 1000 2000", "image/png 1 1"]);
	await pick(...Array.from({ length: 6 }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: RED }))); await page.getByText("8 at most with one line.").waitFor(); assert.equal(await waits.count(), 8);
	await box.press("Enter"); await until(() => seen.length); assert.equal(seen[0]!.length, 8); await a.oohki.bots.quiet(); await end();
});

test("words are pasted as words, also with a picture of them beside", async () => {
	const { page, waits, paste, file, end } = await open(), cells = { "text/plain": "1\t2", "text/html": "<table><tr><td>1<td>2</table>" }; assert.equal(await paste(await held(page, [file(RED)], cells)), true); assert.equal(await paste(await held(page, [], { "text/plain": "hello" })), true); await page.waitForTimeout(100); assert.equal(await waits.count(), 0);
	assert.equal(await paste(await held(page, [file(RED)], { "text/html": "<img src=x>" })), false); await until(async () => await waits.count() === 1); await end();
});

test("what waits in the box stays there while one looks at another Bot, and when it could not be sent", async () => {
	const { page, a, box, waits, paste, file, end } = await open(); await a.ask("hire", { name: "Builder", does: "builds", colour: "blue" }); const row = (name: string) => page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: new RegExp(`^${name}`) });
	await row("Oohki").click(); await paste(await held(page, [file(RED)])); await waits.waitFor(); await row("Builder").click(); await page.getByRole("textbox", { name: "Message Builder" }).waitFor(); assert.equal(await waits.count(), 0); await row("Oohki").click(); await waits.waitFor();
	await page.route("**/api/say", (r) => r.abort()); await box.press("Enter"); await page.getByText("Not sent. Your line is still here.").waitFor(); assert.equal(await waits.count(), 1); await page.unroute("**/api/say"); await box.press("Enter"); await page.locator(".shots img").waitFor(); assert.equal(await waits.count(), 0);
	await a.ask("team", { name: "Home", chief: "Nest", colour: "green" }); await a.ask("hire", { team: "nest", name: "Builder", does: "builds", colour: "blue" }); await page.getByRole("button", { name: "Who is in Home" }).click(); await row("Team chat").click(); const all = page.getByRole("textbox", { name: "Message Home" }); await all.waitFor(); const over = await held(page, [file(RED)]); await page.dispatchEvent(".main", "drop", { dataTransfer: over }); await waits.waitFor(); await all.fill("@Builder like this"); await all.press("Enter"); await page.locator(".shots img").waitFor(); assert.equal(await page.locator(".shots + .me").innerText(), "@Builder like this"); await end();
});

test("a file that is no picture waits by its name, goes along, and stands by it over the words; a click opens it", async () => {
	const log: string[] = [], { page, a, end } = await set(() => "Dear.", { app: { openers: { program: (f) => { log.push(f); }, folder: () => {} } } }), box = page.getByRole("textbox", { name: "Message Oohki" }), waits = page.locator(".waits .paper"), pick = async (...files: { name: string; mimeType: string; buffer: Buffer }[]) => { const chooser = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Add pictures or files" }).click(); await (await chooser).setFiles(files); };
	const long = `${"A very long name of an offer for a boat ".repeat(4)}.docx`; await pick({ name: "Offer.docx", mimeType: "", buffer: LETTER }, { name: long, mimeType: "", buffer: LETTER }, { name: "a.png", mimeType: "image/png", buffer: await drawn(page, 300, 200) }, { name: "list.csv", mimeType: "text/csv", buffer: Buffer.from("1,2") }); await until(async () => await waits.count() === 3 && await page.locator(".waits img").count() === 1);
	await waits.first().hover(); await page.getByRole("button", { name: "Leave it out" }).last().click({ force: true }); assert.deepEqual(await waits.allInnerTexts(), ["Offer.docx", "A very long name of an o\u2026r a boat .docx"]); assert.equal(await waits.nth(1).getAttribute("title"), long); await box.fill("Is this dear?"); await box.press("Enter"); const papers = page.locator(".shots .paper"); await until(async () => await papers.count() === 2); assert.equal(await waits.count(), 0);
	const [shot, first, second, words] = await Promise.all([page.locator(".shots .shot"), papers.first(), papers.nth(1), page.locator(".shots + .me")].map(async (x) => (await x.boundingBox())!)); assert.deepEqual([first!.height, second!.height, second!.width <= 240], [44, 44, true]); assert.ok(shot!.y + shot!.height <= words!.y && first!.y + first!.height <= words!.y, "over the words");
	await papers.first().click(); await until(() => log.length); assert.equal(path.basename(log[0]!), "Offer.docx"); await a.oohki.bots.quiet(); fs.rmSync(log[0]!); await papers.first().click(); await until(async () => await papers.first().getAttribute("title") === "It could not be opened.");
	await pick({ name: "alone.zip", mimeType: "", buffer: Buffer.from("PK") }); await until(async () => await waits.count() === 1); await page.getByRole("button", { name: "Send" }).click(); await until(async () => await papers.count() === 3); assert.equal(await page.locator(".me").count(), 1, "no words of ours"); await page.setViewportSize({ width: 360, height: 640 }); await until(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); await end();
});

test("a folder and more than may go together are not taken, and it says so", async () => {
	const { page, waits, paste, end } = await open(); await page.evaluate(() => { const real = FileReader.prototype.readAsDataURL; FileReader.prototype.readAsDataURL = function (f) { if ((f as File).name === "folder") { setTimeout(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>)); return; } real.call(this, f); }; });
	await paste(await held(page, [{ name: "folder", type: "", bytes: Buffer.from("x") }])); await page.getByText("A folder cannot be sent").waitFor(); assert.equal(await waits.count(), 0);
	await page.evaluate(() => { const d = new DataTransfer(); for (const n of [20, 9, 5]) d.items.add(new File([new Uint8Array(n * 1e6)], `${n}.bin`)); document.querySelector("textarea")!.dispatchEvent(new ClipboardEvent("paste", { clipboardData: d, bubbles: true, cancelable: true })); }); await page.getByText("Not added: 28 MB at most with one line.").waitFor(); assert.deepEqual(await page.locator(".waits .paper").allInnerTexts(), ["20.bin", "5.bin"]); await end();
});
