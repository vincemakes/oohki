// The window, with the real Electron. Nobody sees it, and it has a home of its own.
import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";

const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");
before(() => buildPage(path.join(root, "dist/web")));
/** Closed here when a test failed before its end: a window left open would hold the file until its time is up. */
const left = new Set<ElectronApplication>();
after(async () => { await Promise.all([...left].map((app) => app.close())); });

async function open(home = newHome()): Promise<{ app: ElectronApplication; page: Page; home: string; said: () => string }> {
	let said = "";
	const app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: "1", OOHKI_PORT: "0" }, timeout: 20_000 });
	left.add(app); app.on("close", () => left.delete(app));
	for (const from of [app.process().stdout!, app.process().stderr!]) from.on("data", (d) => { said += d; });
	const page = await app.firstWindow(); page.setDefaultTimeout(20_000); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor();
	return { app, page, home, said: () => said };
}
const isAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** A window that has just opened throws keys away for a moment, and one that nobody sees gives no sign when that is over: Enter is pressed until the line is gone from the box. */
async function say(page: Page, line: string): Promise<void> {
	const box = page.getByRole("textbox", { name: "Message Oohki" }); await box.fill(line);
	await until(async () => { if (await box.inputValue() === "") return true; await box.press("Enter"); return false; }, 20_000);
}

test("the window shows Oohki; closed, it goes on, and comes back with what was said; quitting ends it in order", async () => {
	const { app, page, home } = await open(), pid = app.process().pid!; assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some((w) => w.isVisible())), false, "a test is not seen");
	assert.deepEqual(await page.evaluate(() => [typeof (globalThis as { require?: unknown }).require, typeof (globalThis as { process?: unknown }).process]), ["undefined", "undefined"]);
	await say(page, "Good morning"); await page.getByText("Your line is kept").waitFor(); await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.setSize(900, 700); });
	if (process.platform === "darwin") {
		await app.evaluate(({ BrowserWindow }) => { BrowserWindow.getAllWindows()[0]!.close(); }); await until(() => app.windows().length === 0); assert.ok(isAlive(pid));
		const again = app.waitForEvent("window"); await app.evaluate(({ app: a }) => { a.emit("activate"); }); await (await again).getByText("Good morning").waitFor(); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.getSize()[0]), 900, "as large as it was");
	}
	await app.close(); await until(() => !isAlive(pid)); const next = await open(home); await next.page.getByText("Good morning").waitFor(); await next.app.close();
});

test("the window stays with its own page: links go outside, and the page is given no camera, no place, no messages", async () => {
	const { app, page, said } = await open(), own = page.url(); await page.evaluate(() => { const a = document.createElement("a"); a.href = "https://example.com/x"; a.target = "_blank"; a.textContent = "out"; document.body.prepend(a); a.click(); });
	await until(() => said().includes("outside: https://example.com/x")); await page.evaluate(() => { location.href = "https://example.com/"; }); await page.evaluate(() => { window.open("file:///etc/hosts"); }); await page.waitForTimeout(300);
	assert.equal(page.url(), own); assert.equal(app.windows().length, 1); assert.ok(!said().includes("file:"));
	assert.equal(await page.evaluate(() => Notification.requestPermission()), "denied"); assert.equal(await page.evaluate(() => new Promise((r) => navigator.geolocation.getCurrentPosition(() => r("given"), () => r("refused")))), "refused"); await app.close();
});

/** Everything an app's notifications are asked, kept where a test can see it. */
type Seen = { click: () => void; closed: number; focused: boolean };
test("nobody looks: the person is called, the icon counts what waits, and a click leads to that conversation", async (test) => {
	const [one, two] = [newHome(), newHome()], { app, page, home, said } = await open(), s = await service(null, (m) => lastIsResult(m) ? "It is open." : /look/.test(lastSaid(m)) ? { tool: "open_folder", input: { path: /again/.test(lastSaid(m)) ? two : one, why: "to look" } } : "Hello."); test.after(() => s.close());
	const at = new URL(page.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim(), pill = page.locator(".pill"), heard = (text: string) => until(() => said().includes(text), 20_000);
	const ask = async (what: string, body: object): Promise<{ id: string }> => { const r = await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }), given = await r.json() as { id: string }; assert.ok(r.ok, JSON.stringify(given)); return given; };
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

test("a second Oohki on the same folder says why it does not start", async () => {
	const { app, home } = await open(), second = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "src/app/main.ts")], { env: { ...process.env, OOHKI_HOME: home, OOHKI_PORT: "0" } });
	let wrong = ""; second.stderr.on("data", (d) => { wrong += d; }); assert.equal(await new Promise((r) => second.on("exit", r)), 1); assert.match(wrong, /already running/); await app.close();
});
