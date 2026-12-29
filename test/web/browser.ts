// The page in a real browser: the Chrome that is on this computer, with an empty profile and no window.
import http from "node:http";
import { after, before } from "node:test";
import assert from "node:assert/strict";
import { chromium, type Browser, type Locator, type Page } from "playwright-core";
import { buildPage } from "../../scripts/build.ts";
import { newHome, until } from "../bot/scripted.ts";
import { app, service, type App } from "../app/page.ts";

export const KEY = "sk-stand-in-0001";
export let browser: Browser, assets: string;
before(async () => { assets = newHome(); [browser] = await Promise.all([chromium.launch({ channel: "chrome" }), buildPage(assets)]); });
/** Closed here when a test failed before its end: what is left open would hold the file until its time is up. A server of a test's own
 *  is `unref`ed for the same reason. */
const left = new Set<() => Promise<void>>();
after(async () => { await Promise.all([...left].map((close) => close())); await browser.close(); });

/** Until the first picture is on the screen, the browser throws keys away. A person cannot type before that; a test can. */
async function painted(page: Page): Promise<void> {
	await page.waitForFunction(() => performance.getEntriesByName("first-contentful-paint").length > 0);
}

/** Chooses from a list that the page draws itself. */
export async function choose(of: Locator, name: string, what: string): Promise<void> { await of.getByRole("combobox", { name }).click(); await of.getByRole("option", { name: what, exact: true }).click(); }

/** Opens the list of models where it says what somebody runs on, and takes one. */
export async function runOn(of: Locator, whose: string, model: string): Promise<void> { await of.getByRole("button", { name: new RegExp(`^What ${whose} runs on`) }).click(); await of.page().getByRole("dialog", { name: `What ${whose} runs on` }).getByRole("option", { name: model, exact: true }).click(); }
/** The part of the settings where services are connected. */
export async function models(page: Page): Promise<Locator> { await page.getByRole("button", { name: "Settings" }).click(); const it = page.getByRole("dialog", { name: "Settings" }); await it.getByRole("button", { name: "Models" }).click(); return it; }

type Answer = Parameters<typeof service>[1];
/** `shut`: the person wants to be asked for each website. */
export async function set(answer: Answer, { connect = true, shut = false, app: more = {} as Parameters<typeof app>[0] } = {}): Promise<{ page: Page; a: App; s: Awaited<ReturnType<typeof service>>; say: (line: string) => Promise<void>; errors: string[]; end: () => Promise<void> }> {
	const s = await service(KEY, answer), a = await app({ assets, ...more }), errors: string[] = [], page = await (await browser.newContext({ viewport: { width: 1000, height: 700 } })).newPage();
	page.setDefaultTimeout(6000); page.on("pageerror", (e) => errors.push(String(e))); page.on("console", (m) => { if (/Content Security Policy|React/.test(m.text())) errors.push(m.text()); });
	const close = async (): Promise<void> => { left.delete(close); await page.context().close(); await a.close(); s.close(); };
	left.add(close);
	if (shut) await a.ask("web", { on: false });
	if (connect) await a.ask("connect", { source: "other", address: s.at, key: KEY, model: "small" });
	await page.goto(`${a.served.url}#${a.oohki.token}`); const box = page.getByRole("textbox", { name: "Message Oohki" }); await box.waitFor(); await painted(page);
	return { page, a, s, errors, say: async (line) => { await box.fill(line); await box.press("Enter"); await until(async () => await box.inputValue() === ""); }, end: async () => { assert.deepEqual(errors, []); await close(); } };
}

/** A model that gives each of its answers only when it is told to: what it says first, and what it asks for with it. */
export function talksSlowly(answers: { says?: string; calls?: [tool: string, input: object][] }[]): { listen: () => Promise<string>; next: () => void; close: () => void } {
	let n = 0, may = 0; const wakes = new Set<() => void>();
	const server = http.createServer(async (req, res) => {
		for await (const _ of req); if (req.url!.endsWith("/models")) { res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ data: [{ id: "small" }] })); return; }
		const mine = n++, { says, calls } = answers[mine] ?? { says: "ok" }, send = (delta: object, finish: string | null = null) => res.write(`data: ${JSON.stringify({ id: "x", object: "chat.completion.chunk", model: "small", choices: [{ index: 0, delta, finish_reason: finish }] })}\n\n`);
		while (may <= mine) await new Promise<void>((r) => wakes.add(r));
		res.writeHead(200, { "content-type": "text/event-stream" }); send({ role: "assistant", ...(says ? { content: says } : {}) }); calls?.forEach(([name, input], index) => send({ tool_calls: [{ index, id: `c${mine}-${index}`, type: "function", function: { name, arguments: JSON.stringify(input) } }] })); send({}, calls ? "tool_calls" : "stop"); res.end("data: [DONE]\n\n");
	});
	return { listen: async () => { await new Promise<void>((r) => server.listen(0, "127.0.0.1", r)); server.unref(); return `http://127.0.0.1:${(server.address() as { port: number }).port}/v1`; }, next: () => { may++; for (const w of wakes) w(); wakes.clear(); }, close: () => { server.closeAllConnections(); server.close(); } };
}
