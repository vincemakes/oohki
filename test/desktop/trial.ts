// A Bot that tries the pages it makes, for a test, with the real Electron: a model asks for it, and hears what came of it. Nobody sees any of it.
import { after, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { _electron, type ElectronApplication } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import type { Act } from "../../src/app/stage.ts";
import { lastIsResult, lastSaid, service } from "../app/page.ts";
import { newHome, textOf, until } from "../bot/scripted.ts";

export const root = path.resolve(import.meta.dirname, "../.."), program = path.join(root, "node_modules/electron/dist", process.platform === "darwin" ? "Electron.app/Contents/MacOS/Electron" : "electron");
export let app: ElectronApplication, own = "", ask: (what: string, body: object) => Promise<unknown>; let s: Awaited<ReturnType<typeof service>>; export const results: string[] = [];
before(async () => {
	await buildPage(path.join(root, "dist/web")); const home = newHome();
	s = await service(null, (m) => { if (!lastIsResult(m)) return { tool: "try_page", input: JSON.parse(lastSaid(m).split("\n")[0]!) as object }; results.push(textOf(m.at(-1)!.content)); return "Tried."; });
	app = await _electron.launch({ executablePath: program, args: [root, ...(process.env["CI"] ? ["--no-sandbox"] : [])], env: { ...process.env as Record<string, string>, OOHKI_HOME: home, OOHKI_UNSEEN: "1", OOHKI_PORT: "0" }, timeout: 20_000 });
	const page = await app.firstWindow(); await page.getByRole("textbox", { name: "Message Oohki" }).waitFor(); const at = new URL(page.url()).origin, token = fs.readFileSync(path.join(home, "page-token"), "utf8").trim();
	ask = async (what, body) => { const r = await fetch(`${at}/api/${what}`, { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify(body) }); assert.ok(r.ok, await r.clone().text()); return r.json(); };
	await ask("connect", { source: "other", address: s.at, model: "small" }); own = path.join(home, "bots/oohki/files");
});
after(async () => { await app?.close(); s?.close(); });

export const file = (name: string, text: string): void => { fs.mkdirSync(path.dirname(path.join(own, name)), { recursive: true }); fs.writeFileSync(path.join(own, name), text); };
/** What the model hears. */
export async function tried(path: string, acts: Act[] = [], more: object = {}): Promise<string> { const n = results.length; await ask("say", { text: JSON.stringify({ path, do: acts, ...more }) }); return until(() => results[n], 40_000); }
export const js = (told: string): unknown[] => [...told.matchAll(/^js \d+: (.*)$/gm)].map((m) => JSON.parse(m[1]!));
export const looks = (told: string): string[] => /to see it: (.*)$/m.exec(told)![1]!.split(", ");
/** The size of a JPEG, from its head. */
export function sizeOf(f: string): [number, number] { const b = fs.readFileSync(f); let i = 2; while (b[i + 1]! < 0xc0 || b[i + 1]! > 0xc2) i += 2 + b.readUInt16BE(i + 2); return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; }

export const isRed = (file: string, x: number, y: number): Promise<boolean> => app.evaluate(({ nativeImage }, [file, x, y]) => { const i = nativeImage.createFromPath(file), { width } = i.getSize(), b = i.toBitmap(), at = (y * width + x) * 4; return b[at + 2]! > 200 && b[at + 1]! < 60; }, [file, x, y] as const);
