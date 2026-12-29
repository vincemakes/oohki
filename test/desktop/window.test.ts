// The window: what it shows, where its links go, and how it calls the person.
import test from "node:test";
import assert from "node:assert/strict";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { asker, isAlive, open, say } from "./open.ts";

test("the window shows Oohki; closed, it goes on, and comes back with what was said; quitting ends it in order", async () => {
	const { app, page, home } = await open(), pid = app.process().pid!; assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible())), false, "a test is not seen");
	assert.deepEqual(await page.evaluate(() => [typeof (globalThis as { require?: unknown }).require, typeof (globalThis as { process?: unknown }).process]), ["undefined", "undefined"]);
	await say(page, "Good morning"); await page.getByText("Your line is kept").waitFor(); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(900, 700); });
	if (process.platform === "darwin") {
		await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); }); await until(() => app.windows().length === 0); assert.ok(isAlive(pid));
		const again = app.waitForEvent("window"); await app.evaluate(({ app: a, BrowserWindow }) => { a.emit("activate"); const [w] = BrowserWindow.getAllWindows(), really = w!.isFocused; w!.isFocused = () => true; w!.emit("focus"); w!.isFocused = really; }); /* in front before its page is there */ await (await again).locator(".thread").getByText("Good morning").waitFor(); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize()[0]), 900, "as large as it was");
		const third = app.waitForEvent("window"); await app.evaluate(({ app: a, BrowserWindow }) => { const [w] = BrowserWindow.getAllWindows(); w!.once("close", () => setImmediate(() => a.emit("activate"))); w!.close(); }); await (await third).locator(".thread").getByText("Good morning").waitFor(); /* wanted again while the one before was still closing */
	}
	await app.close(); await until(() => !isAlive(pid)); const next = await open(home); await next.page.locator(".thread").getByText("Good morning").waitFor(); await next.app.close();
});

test("the window stays with its own page: links go outside, and the page is given no camera, no place, no messages", async () => {
	const { app, page, said } = await open(), own = page.url(); await page.evaluate(() => { const a = document.createElement("a"); a.href = "https://example.com/x"; a.target = "_blank"; a.textContent = "out"; document.body.prepend(a); a.click(); });
	await until(() => said().includes("outside: https://example.com/x")); await page.evaluate(() => { location.href = "https://example.com/"; }); await page.evaluate(() => { window.open("file:///etc/hosts"); }); await page.waitForTimeout(300);
	assert.equal(page.url(), own); assert.equal(app.windows().length, 1); assert.ok(!said().includes("file:"));
	assert.equal(await page.evaluate(() => Notification.requestPermission()), "denied"); assert.equal(await page.evaluate(() => new Promise((r) => navigator.geolocation.getCurrentPosition(() => r("given"), () => r("refused")))), "refused"); await app.close();
});

test("a right click on what was said offers to copy all of it, and the page may write to the clipboard and not read it", async () => {
	const { app, page } = await open(); await say(page, "Good morning"); const mine = page.locator(".me").first(); await mine.waitFor(); const at = (await mine.boundingBox())!;
	assert.deepEqual(await page.evaluate(() => Promise.all(["clipboard-write", "clipboard-read"].map(async (name) => (await navigator.permissions.query({ name: name as PermissionName })).state))), ["granted", "denied"]);
	// The clipboard of whoever runs this stays as it is.
	await page.evaluate(() => { navigator.clipboard.writeText = async (s) => { document.title = s; }; });
	const right = (x: number, y: number, selectionText = ""): Promise<string[]> => app.evaluate(async ({ BrowserWindow, Menu }, at) => {
		const build = Menu.buildFromTemplate; let items: Electron.MenuItemConstructorOptions[] = []; Menu.buildFromTemplate = (some) => { items = some as typeof items; return { popup() { /* seen by nobody */ } } as Electron.Menu; };
		BrowserWindow.getAllWindows()[0]!.webContents.emit("context-menu", {}, { isEditable: false, ...at }); await new Promise((r) => setTimeout(r, 500)); Menu.buildFromTemplate = build; (items.find((x) => x.label)?.click as (() => void) | undefined)?.(); return items.map((x) => x.label ?? x.role!);
	}, { x, y, selectionText });
	assert.deepEqual(await right(at.x + 8, at.y + 8), ["Copy message"]); await until(async () => await page.title() === "Good morning"); assert.deepEqual(await right(at.x + 8, at.y + 8, "Good"), ["copy", "Copy message"]); assert.deepEqual(await right(2, 300), []); await app.close();
});

/** Everything an app's notifications are asked, kept where a test can see it. */
type Seen = { click: () => void; closed: number; focused: boolean };
test("nobody looks: the person is called, the icon counts what waits, and a click leads to that conversation", async (test) => {
	const [one, two] = [newHome(), newHome()], opened = await open(), { app, page, said } = opened, ask = asker(opened), s = await service(null, (m) => lastIsResult(m) ? "It is open." : /look/.test(lastSaid(m)) ? { tool: "read_file", input: { path: /again/.test(lastSaid(m)) ? two : one } } : "Hello."); test.after(() => s.close());
	const pill = page.locator(".pill"), heard = (text: string) => until(() => said().includes(text), 20_000);
	await app.evaluate(({ Notification, BrowserWindow }) => {
		const seen = Object.assign(globalThis, { closed: 0, focused: false }) as unknown as Seen, { on, close } = Notification.prototype as unknown as Record<"on" | "close", (...x: unknown[]) => unknown>;
		Object.assign(Notification.prototype, { on(what: string, does: () => void) { if (what === "click") seen.click = does; return on.call(this, what, does); }, close() { seen.closed++; return close.call(this); } }); BrowserWindow.prototype.isFocused = () => seen.focused;
	});
	const click = (): Promise<void> => app.evaluate(() => { (globalThis as unknown as Seen).click(); }), focus = (yes: boolean): Promise<void> => app.evaluate((_, yes) => { (globalThis as unknown as Seen).focused = yes; }, yes), closed = (): Promise<number> => app.evaluate(() => (globalThis as unknown as Seen).closed);
	await ask("connect", { source: "other", address: s.at, model: "small" }); const { id } = await ask("hire", { name: "Ledger", does: "", colour: "green" }); await ask("say", { bot: id, text: "look at my things" });
	await heard("call: Ledger: Wants to look into "); await heard("waits: 1"); await click(); await pill.getByText("Ledger").waitFor(); await page.getByRole("button", { name: "Yes", exact: true }).click(); await heard("call: Ledger: It is open."); await heard("waits: 0"); assert.equal(await closed(), 0);
	await ask("say", { bot: id, text: "look again" }); await until(() => said().match(/call: Ledger: Wants/g)?.length === 2, 20_000); await page.getByRole("button", { name: "Yes", exact: true }).click(); await until(async () => await closed() === 1, 20_000);
	await until(() => said().match(/It is open\./g)?.length === 2, 20_000); await focus(true); await ask("say", { bot: id, text: "Good morning" }); await page.locator(".thread").getByText("Hello.").waitFor(); await ask("say", { text: "And to you" }); await heard("call: Oohki: Hello."); assert.ok(!said().includes("call: Ledger: Hello."), "they were looking at it");
	if (process.platform === "darwin") { await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); }); await until(() => app.windows().length === 0); await focus(false); await ask("say", { bot: id, text: "Still there?" }); await heard("call: Ledger: Hello."); const again = app.waitForEvent("window"); await click(); await (await again).locator(".pill").getByText("Ledger").waitFor(); }
	await app.close();
});
