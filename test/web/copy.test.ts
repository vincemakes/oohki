import test from "node:test";
import assert from "node:assert/strict";
import type { Locator, Page } from "playwright-core";
import { lastSaid } from "../app/page.ts";
import { until } from "../bot/scripted.ts";
import { set } from "./browser.ts";

const ANSWER = "**It is ready.** Two things are left:\n\n- the *price*\n- the `name`", LONG = Array.from({ length: 60 }, (_, i) => `Line ${i} of what there is to say about it.`).join("\n\n");

/** What the page copies is kept in it: the clipboard of whoever runs this stays as it is. */
async function open(): Promise<Awaited<ReturnType<typeof set>> & { copied: () => Promise<string[]> }> {
	const it = await set((m) => /much/.test(lastSaid(m)) ? LONG : ANSWER); await it.page.evaluate(() => { const all: string[] = []; Object.assign(globalThis, { all }); navigator.clipboard.writeText = async (s) => { all.push(s); }; });
	return { ...it, copied: () => it.page.evaluate(() => (globalThis as unknown as { all: string[] }).all) };
}
const seen = async (of: Locator): Promise<boolean> => await of.locator(".copy").evaluate((e) => getComputedStyle(e).opacity) === "1", away = (page: Page): Promise<void> => page.mouse.move(500, 5);
const box = (of: Locator): Promise<DOMRect> => of.evaluate((e) => e.getBoundingClientRect().toJSON() as DOMRect);

test("what was said is copied as it was written, the Bot's and one's own; its button is there under the pointer and with the keys", async () => {
	const { page, say, copied, end } = await open(); await say("Is the shop\nready?"); const its = page.locator(".stack > .t"), mine = page.locator(".me"); await its.getByText("Two things are left").waitFor(); await away(page);
	await until(async () => !await seen(its) && !await seen(mine)); await its.hover(); await until(() => seen(its)); assert.ok(!await seen(mine)); await its.getByRole("button", { name: "Copy" }).click(); assert.deepEqual(await copied(), [ANSWER]);
	await its.getByRole("button", { name: "Copied" }).waitFor(); await away(page); assert.ok(await seen(its), "it stays until it was seen"); await its.getByRole("button", { name: "Copy", exact: true }).waitFor(); await until(async () => !await seen(its));
	await mine.hover(); await mine.getByRole("button", { name: "Copy" }).click(); assert.equal((await copied()).at(-1), "Is the shop\nready?"); await away(page); await its.getByRole("button").focus(); await page.keyboard.press("Shift+Tab"); await page.keyboard.press("Tab"); await until(() => seen(its)); await end();
});

test("it stands beside the words and takes no room; with a long answer it stays in view; on a phone it is within the window", async () => {
	const { page, say, end } = await open(); await say("Short."); const its = page.locator(".stack > .t"), mine = page.locator(".me"); await its.getByText("Two things are left").waitFor();
	const [words, button, own, left] = await Promise.all([box(its), box(its.getByRole("button")), box(mine), box(mine.getByRole("button"))]); assert.ok(button.left >= words.right && button.right <= 1000 && button.top >= words.top && button.bottom <= words.bottom, JSON.stringify({ words, button })); assert.equal(Math.round(button.top - words.top), Math.round(left.top - own.top), "both at the first line"); assert.ok(left.right <= own.left && left.top >= own.top && left.bottom <= own.bottom, JSON.stringify({ own, left }));
	await say("Say much."); const long = its.last(); await long.getByText("Line 59").waitFor(); await long.getByText("Line 30 ").scrollIntoViewIfNeeded(); await long.getByText("Line 30 ").hover(); await until(() => seen(long)); const there = await box(long.getByRole("button")); assert.ok(there.top >= 0 && there.bottom <= 700, JSON.stringify(there));
	await page.setViewportSize({ width: 375, height: 700 }); await long.getByText("Line 30 ").scrollIntoViewIfNeeded(); assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)); for (const one of [long, mine.last()]) { const at = await box(one.getByRole("button")); assert.ok(at.left >= 0 && at.right <= 375, JSON.stringify(at)); } await end();
});
