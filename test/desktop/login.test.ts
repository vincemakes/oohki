// Oohki beside the rest of the computer: opened at login, keeping it awake, and only once for a folder.
import test from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";
import { asker, launch, open, root, say } from "./open.ts";

/** What the Mac knows of it, and what it makes of being asked. */
type Mac = { status: string; takes: string; told: boolean[] };
test("opening at login: off until the person switches it on, and what the Mac says is what is shown; no other page can", async () => {
	const { app, page } = await open(), mac = (change: Partial<Mac> = {}): Promise<Mac> => app.evaluate((_, change) => Object.assign((globalThis as unknown as { mac: Mac }).mac, change), change);
	await app.evaluate(({ app: a }) => { const mac: Mac = { status: "not-found", takes: "enabled", told: [] }; Object.assign(globalThis, { mac }); Object.assign(a, { getLoginItemSettings: () => ({ status: mac.status }), setLoginItemSettings({ openAtLogin }: { openAtLogin: boolean }) { mac.told.push(openAtLogin); mac.status = openAtLogin ? mac.takes : "not-registered"; } }); });
	const settings = page.getByRole("dialog", { name: "Settings" }), login = settings.getByRole("switch", { name: "Open when you log in" }), is = (on: boolean) => until(async () => await login.getAttribute("aria-checked") === String(on)), again = async () => { await settings.getByRole("button", { name: "Back to Oohki" }).click(); await page.getByRole("button", { name: "Settings" }).click(); await login.waitFor(); };
	await page.getByRole("button", { name: "Settings" }).click(); await login.waitFor(); await is(false); assert.deepEqual((await mac()).told, []); await login.click(); await is(true); await again(); await is(true); await login.click(); await is(false); assert.deepEqual((await mac()).told, [true, false]);
	await mac({ takes: "requires-approval" }); await login.click(); await settings.getByText("Allow Oohki in System Settings").waitFor(); await is(false); await again(); await settings.getByText("Allow Oohki in System Settings").waitFor();
	await mac({ takes: "not-registered" }); await login.click(); await settings.getByText("Your Mac did not take it").waitFor(); await is(false); const { told } = await mac();
	await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]!.loadURL("data:text/html,<p>another page")); await page.getByText("another page").waitFor(); assert.equal(await page.evaluate(() => (globalThis as unknown as { atLogin: { set(yes: boolean): Promise<unknown> } }).atLogin.set(true).then(() => "taken", () => "refused")), "refused"); assert.deepEqual((await mac()).told, told); await app.close();
});

test("opened by the Mac at login it stays out of the way: no window, but what waits is called for, and the Dock brings the window", async (test) => {
	const things = newHome(), first = await open(), s = await service(null, (m) => lastIsResult(m) ? "It is open." : { tool: "read_file", input: { path: things } }); test.after(() => s.close());
	const ask = asker(first); await ask("connect", { source: "other", address: s.at, model: "small" }); await ask("say", { text: "look at my things" }); await until(() => first.said().includes("waits: 1"), 20_000); await first.app.close();
	const { app, said } = await launch(first.home, "login"); await until(() => /call: Oohki: Wants to look into /.test(said()) && said().includes("waits: 1"), 20_000); assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length), 0);
	const window = app.waitForEvent("window"); await app.evaluate(({ app: a }) => { a.emit("activate"); }); await (await window).getByRole("button", { name: "Yes", exact: true }).waitFor(); await app.close();
});

test("the computer is kept awake while they go on for a goal with a time, and not after it", async (test) => {
	const goal = { title: "Games", what: "Small games.", done_when: ["There is one"], team: [{ name: "Builder", does: "builds" }], hours: 1 }, results = (m: { role: string }[]): number => m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length;
	const all = await open(), { app, page } = all, s = await service(null, (m) => [{ tool: "begin_goal", input: goal }, { tool: "give_task", input: { to: "Builder", title: "One", task: "LOOK" } }][lastSaid(m) === "Go." ? results(m) : 9] ?? (lastSaid(m).includes("LOOK") && !results(m) ? { tool: "read_file", input: { path: newHome() } } : "ok")), ask = asker(all); test.after(() => s.close());
	const awake = (): Promise<boolean> => app.evaluate(({ powerSaveBlocker }) => Array.from({ length: 9 }, (_, id) => id).some((id) => powerSaveBlocker.isStarted(id)));
	await ask("connect", { source: "other", address: s.at, model: "small" }); await say(page, "Go."); const yes = page.getByRole("button", { name: "Yes", exact: true }); await yes.waitFor(); assert.equal(await awake(), false);
	await yes.click(); await until(awake, 20_000); const games = page.getByRole("region", { name: "Games" }); await games.locator(".fold").click(); await games.getByRole("button", { name: "Stop", exact: true }).click(); await until(async () => !await awake(), 20_000); await app.close();
});

test("a second Oohki on the same folder says why it does not start", async () => {
	const { app, home } = await open(), second = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", path.join(root, "src/app/main.ts")], { env: { ...process.env, OOHKI_HOME: home, OOHKI_PORT: "0" } });
	let wrong = ""; second.stderr.on("data", (d) => { wrong += d; }); assert.equal(await new Promise((r) => second.on("exit", r)), 1); assert.match(wrong, /already running/); await app.close();
});
