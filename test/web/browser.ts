// The page in a real browser: the Chrome that is on this computer, with an empty profile and no window.
import { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Page } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, service, type App } from "../app/page.ts";

export const KEY = "sk-stand-in-0001";
export let browser: Browser, assets: string;
before(async () => { assets = newHome(); [browser] = await Promise.all([chromium.launch({ channel: "chrome" }), buildPage(assets)]); });
/** Closed here when a test failed before its end: what is left open would hold the file until its time is up. */
const left = new Set<() => Promise<void>>();
after(async () => { await Promise.all([...left].map((close) => close())); await browser.close(); });

/** Until the first picture is on the screen, the browser throws keys away. A person cannot type before that; a test can. */
async function painted(page: Page): Promise<void> {
	await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
}

type Answer = Parameters<typeof service>[1];
export async function set(answer: Answer, { connect = true, app: more = {} as Parameters<typeof app>[0] } = {}): Promise<{ page: Page; a: App; s: Awaited<ReturnType<typeof service>>; say: (line: string) => Promise<void>; errors: string[]; end: () => Promise<void> }> {
	const s = await service(KEY, answer), a = await app({ assets, ...more }), errors: string[] = [], page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
	page.setDefaultTimeout(6000); page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (/Content Security Policy|React/.test(m.text())) errors.push(m.text()); });
	const close = async (): Promise<void> => { left.delete(close); await page.context().close(); await a.close(); s.close(); };
	left.add(close);
	if (connect) await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" });
	await page.goto(`${a.served.url}#${a.oohki.token}`); const box = page.getByRole("textbox", { name: "Message Oohki" }); await box.waitFor(); await painted(page);
	return { page, a, s, errors, say: async (line) => { await box.fill(line); await box.press("Enter"); await until(async () => await box.inputValue() === ""); }, end: async () => { assert.deepEqual(errors, []); await close(); } };
}
