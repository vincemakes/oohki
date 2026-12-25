// Sending pictures in a real browser: put into the box in three ways, seen before they are sent, and where they were said.
import test from "node:test";
import assert from "node:assert/strict";
import type { Page } from "playwright-core";
import { RED, until } from "../bot/scripted.ts";
import { set } from "./browser.ts";

/** One colour, as wide and as high as said. */
const drawn = async (page: Page, width: number, height: number, colour = "teal", type = "image/png"): Promise<Buffer> => Buffer.from(await page.evaluate(([w, h, c, t]) => { const x = document.createElement("canvas"); x.width = w; x.height = h; const b = x.getContext("2d")!; b.fillStyle = c; b.fillRect(0, 0, w, h); return x.toDataURL(t).split(",")[1]!; }, [width, height, colour, type] as const), "base64");
/** What a program puts on the clipboard, or somebody holds over the window. */
const held = (page: Page, some: readonly { name: string; type: string; bytes: Buffer }[], words: Record<string, string> = {}) => page.evaluateHandle(([files, texts]) => { const d = new DataTransfer(); for (const f of files) d.items.add(new File([Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0))], f.name, { type: f.type })); for (const [type, text] of Object.entries(texts)) d.setData(type, text); return d; }, [some.map((f) => ({ name: f.name, type: f.type, data: f.bytes.toString("base64") })), words] as const);
const open = async () => {
	const seen: string[][] = [], x = await set((m) => { const c = m.findLast((y) => y.role === "user")!.content; seen.push(typeof c === "string" ? [] : (c as { image_url?: { url: string } }[]).flatMap((b) => b.image_url?.url ?? [])); return "Seen."; }), { page } = x;
	const box = page.getByRole("textbox", { name: "Message Oohki" }), send = page.getByRole("button", { name: "Send" }), waits = page.locator(".waits img"), paste = async (d: Awaited<ReturnType<typeof held>>): Promise<boolean> => box.evaluate((b, clipboardData) => b.dispatchEvent(new ClipboardEvent("paste", { clipboardData, bubbles: true, cancelable: true })), d);
	return { ...x, seen, box, send, waits, paste, file: (bytes: Buffer, name = "a.png", type = "image/png") => ({ name, type, bytes }), pick: async (...files: { name: string; mimeType: string; buffer: Buffer }[]) => { const chooser = page.waitForEvent("filechooser"); await page.getByRole("button", { name: "Add a picture" }).click(); await (await chooser).setFiles(files); } };
};

test("pasted, chosen or let go over the window, a picture waits in the box; one can be left out, and the rest goes with the line", async () => {
	const { page, a, seen, box, send, waits, paste, file, pick, end } = await open(); assert.equal(await send.isDisabled(), true);
	assert.equal(await paste(await held(page, [file(RED)])), false, "it is taken and not written"); await until(async () => await waits.count() === 1); assert.equal(await send.isDisabled(), false, "a picture is enough");
	await pick({ name: "b.png", mimeType: "image/png", buffer: await drawn(page, 40, 30) }); await until(async () => await waits.count() === 2);
	const over = await held(page, [file(await drawn(page, 30, 40, "coral"))]); await page.dispatchEvent(".thread, .hello", "dragover", { dataTransfer: over }); await page.locator(".word").getByText("Let go to add it").waitFor(); await page.dispatchEvent(".thread, .hello", "drop", { dataTransfer: over }); await until(async () => await waits.count() === 3); assert.equal(await page.getByText("Let go to add it").count(), 0);
	const leave = page.getByRole("button", { name: "Leave it out" }), shown = () => leave.evaluateAll((all) => all.map((b) => Number(getComputedStyle(b).opacity))); await page.mouse.move(5, 5); await until(async () => (await shown()).join() === "0,0,0"); await waits.nth(1).hover(); await until(async () => (await shown()).join() === "0,1,0"); await leave.nth(1).click(); assert.equal(await waits.count(), 2); await box.fill("What are these?"); await box.press("Enter"); await until(async () => await waits.count() === 0 && await box.inputValue() === "");
	await page.locator(".shots img").nth(1).waitFor(); assert.equal(await page.locator(".shots + .me").innerText(), "What are these?"); await a.oohki.bots.quiet(); assert.equal(seen[0]!.length, 2); assert.equal(seen[0]![0], `data:image/png;base64,${RED.toString("base64")}`, "as it was"); await end();
});

test("a line that is only a picture has no words of ours in it; the picture opens large, and is there after a reload", async () => {
	const { page, a, box, waits, paste, file, end } = await open(); await paste(await held(page, [file(await drawn(page, 900, 600))])); await waits.waitFor(); await box.press("Enter"); const shot = page.getByRole("button", { name: "See it larger" }); await shot.locator("img").waitFor(); await a.oohki.bots.quiet(); assert.equal(await page.locator(".me").count(), 0); assert.equal(await page.getByText("(a picture)").count(), 0);
	for (const close of [() => page.keyboard.press("Escape"), () => page.getByRole("button", { name: "Close" }).click()]) { await shot.click(); const large = page.getByRole("dialog", { name: "A picture" }); await large.waitFor(); const { width, height } = (await large.locator("img").boundingBox())!; assert.ok(width > 800 && height < 700, `${width} x ${height}`); await close(); await large.waitFor({ state: "detached" }); }
	await page.reload(); await shot.locator("img").waitFor(); assert.equal((await shot.boundingBox())!.height, 148); await end();
});

test("a large one is made smaller, one of a kind that no model takes becomes another, and what is no picture is not taken", async () => {
	const { page, a, seen, box, waits, paste, file, pick, end } = await open(), bmp = Buffer.concat([Buffer.from("424d3a0000000000000036000000280000000100000001000000010018000000000004000000000000000000000000000000000000000000ff00", "hex")]);
	await paste(await held(page, [file(await drawn(page, 5000, 2500)), file(await drawn(page, 3000, 6000, "teal", "image/jpeg"), "b.jpg", "image/jpeg"), file(bmp, "c.bmp", "image/bmp")])); await until(async () => await waits.count() === 3); assert.deepEqual(await waits.evaluateAll((all) => all.map((i) => { const { naturalWidth: w, naturalHeight: h, src } = i as HTMLImageElement; return `${src.slice(5, src.indexOf(";"))} ${w} ${h}`; })), ["image/png 2000 1000", "image/jpeg 1000 2000", "image/png 1 1"]);
	await pick({ name: "notes.txt", mimeType: "text/plain", buffer: Buffer.from("no picture") }); await page.getByText("this one cannot be opened").waitFor(); assert.equal(await waits.count(), 3); await pick(...Array.from({ length: 6 }, (_, i) => ({ name: `${i}.png`, mimeType: "image/png", buffer: RED }))); await page.getByText("8 pictures at most in one line.").waitFor(); assert.equal(await waits.count(), 8);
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
	await row("Team chat").click(); const all = page.getByRole("textbox", { name: "Message the team" }); await all.waitFor(); const over = await held(page, [file(RED)]); await page.dispatchEvent(".main", "drop", { dataTransfer: over }); await waits.waitFor(); await all.fill("@Builder like this"); await all.press("Enter"); await page.locator(".shots img").waitFor(); assert.equal(await page.locator(".shots + .me").innerText(), "@Builder like this"); await end();
});
