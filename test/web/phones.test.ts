// Letting a phone in, as the person meets it in the settings.
import test from "node:test";
import assert from "node:assert/strict";
import { between, codeIn, paired } from "../app/phone.ts";
import type { Way } from "../../src/app/way.ts";
import { until } from "../bot/scripted.ts";
import { set } from "./browser.ts";

test("a phone is let in: what stands in the way is said, the code can be read from the screen, and the phone can be removed", async () => {
	const door = await between(); let way: Way = { problem: "closed", command: "tailscale serve --bg 4646" };
	const { page, a, end } = await set(() => "ok", { app: { way: async () => way } }); door.to = Number(new URL(a.served.url).port);
	await page.getByRole("button", { name: "Settings" }).click(); const it = page.getByRole("dialog", { name: "Settings" }); await it.getByRole("button", { name: "Phone" }).click();
	const allow = it.getByRole("switch", { name: "Use Oohki from your phone" }); assert.equal(await allow.getAttribute("aria-checked"), "false"); await allow.click();
	await it.getByText("tailscale serve --bg 4646", { exact: true }).waitFor(); assert.equal(await it.getByRole("button", { name: "Show the code" }).count(), 0);
	way = { address: door.at }; await it.getByRole("button", { name: "Look again" }).click(); await it.getByRole("button", { name: "Show the code" }).click();
	const code = it.getByRole("img", { name: "Scan this with your iPhone" }); await code.waitFor(); const box = (await code.boundingBox())!; assert.ok(Math.abs(box.width - box.height) < 1 && box.width > 180);
	if (process.env["PICTURES"]) await page.screenshot({ path: `${process.env["PICTURES"]}/code.png` });
	await paired(door.at, codeIn((await a.ask("pairPhone", {})).link), "Ann's iPhone"); await it.getByText("Ann's iPhone", { exact: true }).waitFor(); assert.equal(await code.count(), 0, "it has been read");
	if (process.env["PICTURES"]) await page.screenshot({ path: `${process.env["PICTURES"]}/phone.png` });
	await it.getByRole("button", { name: "Remove Ann's iPhone" }).click(); await it.getByRole("button", { name: "Remove", exact: true }).click(); await until(() => a.oohki.phones.page.phones.length === 0); await it.getByText("Connected", { exact: true }).waitFor({ state: "detached" });
	door.close(); await end();
});
