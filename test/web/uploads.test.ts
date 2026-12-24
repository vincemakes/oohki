// Uploads in a real browser: what the person reads before the yes to a goal with repositories, and to one upload by itself.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { far } from "../app/far.ts";
import { lastSaid } from "../app/page.ts";
import { set } from "./browser.ts";

const GOAL = { title: "Small games", what: "A site with small games.", done_when: ["There is a page"], team: [{ name: "Builder", does: "Builds small games." }], repos: ["me/site", "me/open"] };
const upload = (to: string) => ({ tool: "upload", input: { to, folder: ".", message: "The first page" } }), write = { tool: "write_file", input: { path: "index.html", content: "<h1>hi</h1>" } };
/** For whoever wants to look at it. */
const picture = async (page: { screenshot: (o: { path: string }) => Promise<unknown> }, name: string): Promise<void> => { const at = process.env["OOHKI_PICTURES"]; if (at) { fs.mkdirSync(at, { recursive: true }); await page.screenshot({ path: path.join(at, `${name}.png`) }); } };

test("the goal's card names the repositories and who can see them; one that is not named is a card of its own", async () => {
	const f = far(); f.make("me/site"); f.make("me/open", { private: false }); f.make("me/else", { private: false });
	const { page, say, end } = await set((m) => { const said = lastSaid(m), n = m.slice(m.findLastIndex((x) => x.role === "user")).filter((x) => x.role === "tool").length; return said === "Make games." ? [{ tool: "begin_goal", input: GOAL }, { tool: "give_task", input: { to: "Builder", title: "The first page", task: "Make it." } }][n] ?? "They are on it." : said.includes("Make it.") ? [write, upload("me/open"), upload("me/else")][n] ?? "It is up." : "ok"; }, { app: { github: { env: f.env, address: f.address } } });
	await say("Make games."); const card = page.locator(".card.aim"); await card.waitFor(); await picture(page, "goal");
	assert.match(await card.innerText(), /Uploads to GitHub without asking\s+me\/site\s+Private\s+me\/open\s+Public: everybody can see what is there\s+What they make goes to these and to no other, signed in as you, until the goal ends\./);
	await card.getByRole("button", { name: "Yes", exact: true }).click(); await page.getByRole("complementary", { name: "Bots" }).getByRole("button", { name: /^Builder/ }).click();
	const thread = page.locator(".thread"); await thread.getByText("Uploaded to me/open", { exact: true }).waitFor(); await thread.getByText("Builder wants to upload to me/else").waitFor(); await thread.getByText("It is public: everybody can see what is there. A yes is for this upload only.").waitFor(); await thread.getByText(/^All that is in its folder\n\u201cThe first page\u201d$/).filter({ visible: true }).waitFor(); assert.deepEqual(f.holds("me/open"), { "index.html": "<h1>hi</h1>" }); await picture(page, "upload");
	await thread.getByRole("button", { name: "Yes", exact: true }).click(); await thread.getByText("Uploaded to me/else", { exact: true }).waitFor(); assert.deepEqual(f.holds("me/else"), { "index.html": "<h1>hi</h1>" }); await end();
});
