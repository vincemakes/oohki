// Oohki is ended while its Bots try pages, more of them than have a turn at once.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { _electron } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { lastIsResult, service } from "../app/page.ts";
import { newHome, until } from "../bot/scripted.ts";

const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");

test("it ends, though some still wait for their turn at a page", async () => {
	await buildPage(path.join(root, "dist/web")); const home = newHome(); let asked = 0;
	const s = await service(null, (m) => { if (lastIsResult(m)) return "Tried."; asked++; return { tool: "try_page", input: { path: "a.html", do: [{ wait: 20_000 }] } }; });
	const app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: "1", OOHKI_PORT: "0" }, timeout: 20_000 }), its = app.process();
	try {
		const page = await app.firstWindow(); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor(); const at = new URL(page.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim();
		const ask = async (what: string, body: object): Promise<{ id: string }> => { const r = await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); assert.ok(r.ok, await r.clone().text()); return await r.json() as { id: string }; };
		await ask("connect", { source: "other", address: s.at, model: "small" });
		for (const name of ["Ann", "Ben", "Cid", "Dot", "Eve", "Fay"]) { const { id } = await ask("hire", { name, does: "", colour: "green" }), files = path.join(home, "bots", id, "files"); fs.mkdirSync(files, { recursive: true }); fs.writeFileSync(path.join(files, "a.html"), "<title>a</title>"); await ask("say", { bot: id, text: "Try it." }); }
		await until(() => asked === 6, 20_000); await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length === 5), 20_000);
		its.kill("SIGTERM"); await until(() => its.exitCode !== null || its.signalCode !== null, 15_000);
	} finally { if (its.exitCode === null && its.signalCode === null) its.kill("SIGKILL"); s.close(); }
});
