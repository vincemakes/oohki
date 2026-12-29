// Oohki's window for a test, with the real Electron. Nobody sees it, and it has a home of its own.
import { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { _electron, type ElectronApplication, type Page } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { newHome, until } from "../bot/scripted.ts";

export const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");
before(() => buildPage(path.join(root, "dist/web")));
/** Closed here when a test failed before its end: a window left open would hold the file until its time is up. */
const left = new Set<ElectronApplication>();
after(async () => { await Promise.all([...left].map((app) => app.close())); });

export type Opened = { app: ElectronApplication; page: Page; home: string; said: () => string };
export async function open(home = newHome()): Promise<Opened> {
	const { app, said } = await launch(home), page = await app.firstWindow(); page.setDefaultTimeout(20_000); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor();
	return { app, page, home, said };
}
/** `unseen`: "login", as if the Mac had opened it. */
export async function launch(home: string, unseen = "1"): Promise<Pick<Opened, "app" | "said">> {
	let said = "";
	const app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: unseen, OOHKI_PORT: "0" }, timeout: 20_000 });
	left.add(app); app.on("close", () => left.delete(app));
	for (const from of [app.process().stdout!, app.process().stderr!]) from.on("data", (d) => { said += d; });
	return { app, said: () => said };
}
/** What a page asks Oohki, without the page. */
export const asker = ({ page, home }: Opened) => {
	const at = new URL(page.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim();
	return async (what: string, body: object): Promise<{ id: string }> => { const r = await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }), given = await r.json() as { id: string }; assert.ok(r.ok, JSON.stringify(given)); return given; };
};
export const isAlive = (pid: number): boolean => { try { process.kill(pid, 0); return true; } catch { return false; } };

/** A window that has just opened throws keys away for a moment, and one that nobody sees gives no sign when that is over: Enter is pressed until the line is gone from the box. */
export async function say(page: Page, line: string): Promise<void> {
	const box = page.getByRole("textbox", { name: "Message Oohki" }); await box.fill(line);
	await until(async () => { if (await box.inputValue() === "") return true; await box.press("Enter"); return false; }, 20_000);
}
