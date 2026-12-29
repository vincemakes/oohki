// The repositories that are open from now on: to whom, for how long, and on which computer.
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { until } from "../bot/scripted.ts";
import { BIN, bench, far, start } from "./far.ts";

test("a yes from now on is for the whole team and for no other, and it lasts over a restart", async () => {
	const b = start({ open: [] }); b.lay({ "a.txt": "a" }); assert.equal(await b.asks(), true); assert.equal(b.uploads.turn("builder", "me/site", true), true); assert.equal(b.uploads.turn("writer", "ME/site", true), false, "it is open already");
	const later = bench({ f: b.far, open: [] }); for (const bot of ["builder", "writer"]) { assert.equal(await later.asks({ to: "https://github.com/Me/Site" }, bot), false); assert.deepEqual(later.uploads.open(bot), ["me/site"]); } assert.equal(await later.asks({ to: "me/games" }), true, "that one only");
	assert.equal((await later.up({}, { bot: "writer" })).ok, true); assert.deepEqual(later.uploads.open("stranger"), []); assert.equal(await later.asks({}, "stranger"), true); assert.match((await later.up({}, { bot: "stranger" })).says, /was not asked/);
});

test("taken back, each of them asks again, also after a restart", async () => {
	const b = start(); b.lay({ "a.txt": "a" }); assert.equal(b.uploads.turn("writer", "Me/Site", false), true); assert.equal(b.uploads.turn("writer", "me/site", false), false);
	for (const x of [b, bench({ f: b.far, open: [] })]) { assert.deepEqual(x.uploads.open("builder"), ["me/games"]); assert.equal(await x.asks(), true); assert.match((await x.up()).says, /was not asked/); }
});

test("a yes to a private repository does not hold once everybody can see it", async () => {
	const b = start(); b.lay({ "a.txt": "a" }); assert.equal((await b.up()).ok, true); b.far.make("me/site", { private: false }); b.lay({ "a.txt": "b" });
	const r = await b.up(); assert.equal(r.ok, false); assert.match(r.says, /Upload it again: then they are/); assert.equal(b.far.holds("me/site")["a.txt"], "a"); assert.equal(await b.asks(), true); assert.equal(b.uploads.known("me/site")!.isPrivate, false);
	b.uploads.turn("builder", "me/site", true); assert.equal((await b.up()).ok, true, "said yes to as it is now"); assert.equal(await b.asks(), false);
});

test("on a computer without gh there is no such tool", async () => {
	const f = far(), alone = bench({ f: { ...f, env: { ...f.env, PATH: path.join(BIN, "git"), SHELL: "/usr/bin/false" } } }); await until(() => alone.uploads.tools("builder").length === 0); assert.deepEqual(f.calls(), []);
	assert.deepEqual(start().uploads.tools("builder").map((x) => [x.tool.name, x.first]), [["upload", undefined]]);
});
