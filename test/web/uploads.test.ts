// Uploads in a real browser: what the person reads before a yes, the yes that holds from now on, and where they take it back.
import test from "node:test";
import assert from "node:assert/strict";
import { until } from "../bot/scripted.ts";
import { far } from "../github/far.ts";
import { set } from "./browser.ts";

test("the card says who can see it; yes from now on ends the asking, stands under what it may do, and is taken back there", async () => {
	const f = far(); f.make("me/open", { private: false }); const upload = (into: string) => ({ tool: "upload", input: { to: "me/open", folder: ".", into, message: "The first page" } });
	const calls = [{ tool: "write_file", input: { path: "index.html", content: "<h1>hi</h1>" } }, upload("a"), upload("b"), "Both are up.", upload("c"), "Not that one."]; let n = 0;
	const { page, say, end } = await set(() => calls[n++] ?? "ok", { app: { github: { env: f.env, address: f.address } } }), card = page.locator(".card"), open = page.getByRole("button", { name: "Close me/open", exact: true }); await page.setViewportSize({ width: 1300, height: 800 }); await say("Put it there.");
	await card.getByText("Oohki wants to upload to me/open").waitFor(); await card.getByText("It is public: everybody can see what is there. From now on is for this repository and the whole team, until you close it again.").waitFor(); await card.getByText(/^All that is in its folder, into a\n\u201cThe first page\u201d$/).waitFor(); assert.deepEqual(await card.getByRole("button").allInnerTexts(), ["Yes", "Yes, from now on", "No"]);
	await card.getByRole("button", { name: "Yes, from now on" }).click(); await page.locator(".thread").getByText("Both are up.").waitFor(); assert.deepEqual(Object.keys(f.holds("me/open")), ["a/index.html", "b/index.html"]);
	await page.getByRole("tab", { name: "What it may do" }).click(); await page.getByText("The whole team may upload there", { exact: true }).waitFor(); await open.click(); await until(async () => await open.count() === 0);
	await say("Again."); await card.getByRole("button", { name: "No", exact: true }).click(); await page.locator(".thread").getByText("Not that one.").waitFor(); assert.equal(Object.keys(f.holds("me/open")).length, 2); await end();
});
