// The repositories that a goal may be uploaded to: agreed to with it, known to those who work on it, and closed with it.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { newHome, until } from "./scripted.ts";
import { begin, crew, give, plan, WAIT, type Crew } from "./team.ts";

const NAMES = ["me/site", "me/games"], fine = async (): Promise<undefined> => undefined;
/** What is open to a Bot while it is at something. */
const during = async (c: Crew, bot: string): Promise<readonly string[]> => { await until(() => c.bots.turns(bot).at(-1)?.steps.some((s) => s.tool === "wait" && s.state === "running")); return c.bots.repos(bot); };

test("they are open to whoever works on the goal, for as long as it is open, and everybody is told", async () => {
	const c = crew({ repos: fine }); c.bots.say("chief", plan([begin({ repos: ["me/site", "https://github.com/me/games.git", "ME/site"] }), give("Builder", plan([WAIT]))])); await c.yes();
	assert.deepEqual(await during(c, "builder"), NAMES); assert.deepEqual(c.goal().repos, NAMES); assert.match(c.bots.turns("builder")[0]!.said, /me\/site, me\/games .*upload/); assert.match(c.bots.team!.told("chief"), /me\/site, me\/games/); assert.deepEqual(c.bots.repos("writer"), [], "it does nothing for it now");
	c.bots.say("writer", plan([WAIT])); assert.deepEqual(await during(c, "writer"), [], "nor when the person asks it for something else"); assert.equal(c.bots.team!.stop(1), true); assert.deepEqual(c.bots.repos("builder"), []); await c.bots.stop("writer", c.bots.turns("writer").at(-1)!.id); await c.bots.quiet(); await c.bots.close();
});

test("what cannot be uploaded to is said before the person is asked, and so is what is no repository", async () => {
	const asked: (readonly string[])[] = [], c = crew({ repos: async (names) => { asked.push(names); return "Nobody is signed in."; } }), t = await c.say("chief", plan([begin({ repos: ["me"] }), begin({ repos: ["https://example.com/me/site"] }), begin({ repos: ["me/.."] }), begin({ repos: Array.from({ length: 11 }, (_, i) => `me/r${i}`) }), begin({ repos: ["me/site"] })]));
	assert.deepEqual(t.steps.map((s) => s.state), ["failed", "failed", "failed", "failed", "failed"]); assert.match(t.steps[0]!.result!, /"me".*owner\/name/); assert.match(t.steps[3]!.result!, /10 repositories/); assert.equal(t.steps[4]!.result, "Nobody is signed in."); assert.deepEqual(asked.at(-1), ["me/site"]); await c.bots.close();
});

test("a yes holds although GitHub cannot be reached any more, and over a restart", async () => {
	const home = newHome(); let away = false; const repos = async (): Promise<string | undefined> => away ? "It could not be reached." : undefined, c = crew({ home, repos }); c.bots.say("chief", plan([begin({ repos: ["me/site"], hours: 9 })])); await until(() => c.bots.turns("chief")[0]?.steps[0]?.card); away = true; await c.yes(); await c.bots.quiet(); assert.deepEqual(c.goal().repos, ["me/site"]); await c.bots.close();
	const later = crew({ home, repos }); assert.deepEqual(later.goal().repos, ["me/site"]); await later.bots.close();
});

test("a goal from before there were any has none; without anybody to upload they are not offered", async () => {
	const home = newHome(), c = crew({ home }); assert.equal(JSON.stringify(c.bots.team!.tools("chief").map((t) => t.tool.parameters)).includes("repos"), false); c.bots.say("chief", plan([begin()])); await c.yes(); await c.bots.quiet(); assert.deepEqual(c.goal().repos, []); await c.bots.close();
	const db = new DatabaseSync(path.join(home, "oohki.sqlite")); db.exec("ALTER TABLE goal DROP COLUMN repos"); db.close(); const later = crew({ home, repos: fine }); assert.deepEqual(later.goal().repos, []); await later.bots.close();
});
