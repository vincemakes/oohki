// What a Bot does not put on GitHub: what never goes up, what the person was not asked for, and what it hears when it does not get through.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { canBox } from "../../src/bot/index.ts";
import { until } from "../bot/scripted.ts";
import { BIN, bench, git, start } from "./far.ts";

const SECRET = `gh${"p_"}${"a1B2".repeat(9)}`;

test("what must not go up is refused, all of it at once and with the reason, and nothing goes up", async () => {
	const b = start(); b.lay({ "index.html": "x", ".env": "A=1", "api/.env.local": "A=1", ".env.example": "A=", "js/app.js": `const k = "${SECRET}";`, "id": "-----BEGIN OPENSSH PRIVATE KEY-----\nx", ".github/workflows/ci.yml": "on: push", out: `-> ${b.person}`, up: "-> ../../x", "big.bin": "" }); fs.truncateSync(path.join(b.own, "big.bin"), 100 * 1024 * 1024 + 1);
	const { ok, says } = await b.up(); assert.equal(ok, false); assert.match(says, /^Not uploaded\./); assert.match(says, /\.env, api\/\.env\.local .*\.gitignore/); assert.match(says, /like a key in id, js\/app\.js/); assert.match(says, /\.github\/workflows\/ci\.yml.*minutes/); assert.match(says, /out, up: .*out of the folder/); assert.match(says, /big\.bin.*100 MB/); assert.doesNotMatch(says, /example|index\.html/); assert.equal(says.includes(SECRET), false);
	assert.equal(git(path.join(b.far.dir, "repos/me/site.git"), "for-each-ref"), "");
	// Neither under another name for the place.
	b.lay({ "workflows/ci.yml": "on: push" }, "w"); assert.match((await b.up({ folder: "w", into: ".github" })).says, /minutes/); b.lay({ "ci.yml": "on: push" }, "v"); assert.match((await b.up({ folder: "v", into: ".GitHub/workflows" })).says, /minutes/);
	b.lay({ "a.js": "1", "g/b.js": "2" }, "n"); git(path.join(b.own, "n/g"), "init", "-q"); assert.match((await b.up({ folder: "n" })).says, /g: a git repository.*\.git/); git(path.join(b.own, "n/g"), "add", "-A"); git(path.join(b.own, "n/g"), "commit", "-qm", "x"); assert.match((await b.up({ folder: "n" })).says, /g: a git repository/);
	b.lay({ ".DS_Store": "x" }, "empty"); assert.match((await b.up({ folder: "empty" })).says, /nothing in this folder/i);
});

test("only a folder of its own, and links on the way to it are followed first", async () => {
	const b = start(); fs.writeFileSync(path.join(b.person, "letter.txt"), "private"); b.lay({ "a.txt": "a" }); fs.writeFileSync(path.join(b.own, "file"), "x");
	assert.match((await b.up({ folder: b.person })).says, /your own folder or the goal/); assert.match((await b.up({ folder: "/etc" })).says, /your own folder or the goal/); assert.match((await b.up({ folder: "none" })).says, /no folder/); assert.match((await b.up({ folder: "file" })).says, /no folder/); assert.match((await b.up({ message: " " })).says, /message/); assert.match((await b.up({ to: "site" })).says, /owner\/name/);
});

test("a folder that is swapped for a link to the person's own while the upload waits is not read", { skip: !canBox && "there is no box here" }, async () => {
	const b = start(); fs.writeFileSync(path.join(b.person, "letter.txt"), "private"); b.lay({ "a.txt": "a" }, "one"); const two = b.lay({ "b.txt": "b" }, "two"); b.far.beforePush(`rm -r '${two}' && ln -s '${b.person}' '${two}'\n`);
	const [first, second] = await Promise.all([b.up({ folder: "one" }), b.up({ folder: "two", into: "two" })]); assert.equal(first.ok, true); assert.equal(fs.readdirSync(two)[0], "letter.txt"); assert.equal(second.ok, false); assert.match(second.says, /could not be read/); assert.deepEqual(b.far.holds("me/site"), { "a.txt": "a" });
});

test("when it does not get through the Bot hears why in a sentence, and the next one does", async () => {
	const b = start(); b.lay({ "index.html": "1" }); const said = async (what: RegExp, input: object = {}): Promise<void> => { const r = await b.up(input); assert.equal(r.ok, false); assert.match(r.says, what); assert.ok(r.says.length < 260, r.says); };
	b.far.set("offline", true); await said(/could not be reached/); b.far.set("offline", false); b.far.set("out", true); await said(/signed in.*gh auth login/); b.far.set("out", false);
	b.far.make("me/site", { permissions: { push: false } }); await said(/may not write/); b.far.make("me/site", { archived: true }); await said(/archived/); b.far.make("me/site", { full_name: "me/moved" }); await said(/me\/moved/); b.far.make("me/site");
	const hook = path.join(b.far.dir, "repos/me/site.git/hooks/pre-receive"); fs.writeFileSync(hook, "#!/bin/sh\necho 'error: GH006: Protected branch update failed.' >&2; exit 1\n", { mode: 0o755 }); await said(/did not take it.*Protected branch/); fs.rmSync(hook);
	const theirs = path.join(b.far.dir, "at-once"); git(b.far.dir, "clone", "-q", path.join(b.far.dir, "repos/me/site.git"), theirs); fs.writeFileSync(path.join(theirs, "x"), "x"); git(theirs, "add", "-A"); git(theirs, "commit", "-qm", "at once"); b.far.beforePush(`cd '${theirs}' && git push -q origin HEAD:refs/heads/main\n`); await said(/same moment/);
	assert.deepEqual(b.far.log("me/site"), ["at once"]); assert.equal((await b.up()).ok, true); assert.deepEqual(b.far.holds("me/site"), { "index.html": "1", x: "x" });
	fs.rmSync(path.join(b.far.dir, "repos/me/site.git"), { recursive: true }); b.far.make("me/site"); assert.equal((await b.up()).ok, true, "a repository that was made anew gets all of it"); assert.deepEqual(b.far.holds("me/site"), { "index.html": "1" });
	const alone = bench({ f: { ...b.far, env: { ...b.far.env, PATH: path.join(BIN, "git"), SHELL: "/bin/false" } } }); assert.match((await alone.up()).says, /gh is not on this computer/);
});

test("an answer that was lost on the way is not taken for somebody else's work", async () => {
	const b = start(); b.lay({ "index.html": "1" }); await b.up(); const hook = path.join(b.far.dir, "repos/me/site.git/hooks/post-receive"); fs.writeFileSync(hook, "#!/bin/sh\nkill -9 $PPID\n", { mode: 0o755 });
	b.lay({ "index.html": "2" }); assert.equal((await b.up()).ok, false); assert.equal(b.far.holds("me/site")["index.html"], "2", "it had got there"); fs.rmSync(hook);
	const later = bench({ f: b.far }); later.lay({ "index.html": "3" }); assert.equal((await later.up()).ok, true); assert.equal(b.far.holds("me/site")["index.html"], "3");
});

test("without a yes nothing goes to a repository that no goal names; stopped or over, nothing goes at all", async () => {
	let open = ["Me/Site"]; const b = start({ open: () => open }); b.lay({ "a.txt": "a" }); assert.equal(await b.asks(), false); assert.equal(await b.asks({ to: "me/other" }), true); assert.match((await b.up({ to: "me/other" })).says, /was not asked/); assert.deepEqual(b.far.calls().filter((c) => c.startsWith("git ")), [], "and nothing is done for it"); assert.equal((await b.up({ to: "https://github.com/me/other.git" }, { call: "yes" })).ok, true);
	// What would be refused anyway is not worth a card.
	assert.equal(await b.asks({ to: "me/none" }), false); assert.match((await b.up({ to: "me/none" })).says, /no repository me\/none/); assert.equal(await b.asks({ to: "me/other", folder: "/etc" }), false);
	const stop = new AbortController(), going = b.up({}, { signal: stop.signal }); await until(() => b.far.calls().some((c) => / fetch | ls-remote /.test(c) && c.includes("me/site"))); stop.abort(); assert.match((await going).says, /Stopped/); assert.equal(git(path.join(b.far.dir, "repos/me/site.git"), "for-each-ref"), "");
	// Its goal ends while it is prepared.
	const asked = (): number => b.far.calls().filter((c) => / ls-remote /.test(c)).length, before = asked(), late = bench({ f: b.far, open: () => asked() > before ? [] : ["me/site"] }); assert.match((await late.up()).says, /was not asked/); assert.equal(asked(), before + 1); assert.equal(git(path.join(b.far.dir, "repos/me/site.git"), "for-each-ref"), "");
	open = []; assert.match((await b.up()).says, /was not asked/);
});
