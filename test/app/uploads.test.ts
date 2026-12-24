// What a Bot puts on GitHub: which files, where, and beside what others put there.
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { far, git, start, TOKEN, web } from "./far.ts";

test("a folder is there as it is here, and what goes from it goes there too; what .gitignore names and node_modules stay", async () => {
	const b = start(); b.lay({ "index.html": "<h1>one</h1>", "js/a.js": "1", "js/b.js": "2", link: "-> js/a.js", ".gitignore": ".env\n", ".env": "KEY=1", "node_modules/x/index.js": "x", "js/node_modules/y.js": "y", ".DS_Store": "x", ".looks/1.png": "what it saw of a page", "with space.txt": "w", "caf\u00e9.txt": "c" });
	const first = await b.up({ message: "The first page\n\nWith two scripts." }); assert.match(first.says, /^Uploaded to me\/site: 7 files new or changed\. https:\/\/github\.com\/me\/site\/commit\/[0-9a-f]{40}$/);
	assert.deepEqual(b.far.holds("me/site"), { ".gitignore": ".env", "caf\u00e9.txt": "c", "index.html": "<h1>one</h1>", "js/a.js": "1", "js/b.js": "2", link: "-> js/a.js", "with space.txt": "w" });
	b.lay({ "index.html": "<h1>two</h1>", "js/b.js": null }); assert.match((await b.up({ message: "Shorter" })).says, /1 file new or changed, 1 taken away\./); assert.deepEqual([b.far.holds("me/site")["index.html"], b.far.holds("me/site")["js/b.js"]], ["<h1>two</h1>", undefined]);
	assert.deepEqual(b.far.log("me/site"), ["Shorter", "The first page"]); assert.equal(git(path.join(b.far.dir, "repos/me/site.git"), "log", "-1", "--format=%an %ae %cn %ce", "main"), "person 7+person@users.noreply.github.com person 7+person@users.noreply.github.com", "theirs, without their address");
	assert.match((await b.up()).says, /has all of this already/); assert.equal(b.far.log("me/site").length, 2); assert.deepEqual(fs.readdirSync(path.join(b.home, "uploads")).filter((n) => n.startsWith(".")), [], "nothing is left lying");
});

test("each folder has its place in a repository, and one does not take away what another has put there", async () => {
	const b = start(); b.lay({ "a.js": "a", "old.js": "o" }, "snake"); b.lay({ "a.js": "b" }, "chess"); b.lay({ "notes.md": "n" }, "notes");
	for (const g of ["snake", "chess"]) assert.equal((await b.up({ to: "me/games", folder: g, into: g })).ok, true); b.lay({ "old.js": null }, "snake"); await b.up({ to: "me/games", folder: "snake", into: "/snake/" });
	// It forgets to say where.
	assert.match((await b.up({ to: "me/games", folder: "notes" })).says, /1 file new or changed\./); assert.deepEqual(b.far.holds("me/games"), { "snake/a.js": "a", "chess/a.js": "b", "notes.md": "n" });
	for (const into of ["../x", "a/../../x", ".git", "a/.GIT/hooks"]) assert.match((await b.up({ to: "me/games", folder: "notes", into })).says, /into names a folder in the repository/, into);
});

test("nothing that lies in the folder for git is run, and it goes to the named repository only", async () => {
	const b = start(), mark = path.join(b.own, "RAN"), dir = b.lay({ "index.html": "x", ".gitattributes": "* filter=evil diff=evil text=auto\n", ".gitmodules": `[submodule "s"]\n\tpath = s\n\turl = ${b.far.address("me/other")}\n\tupdate = !touch ${mark}\n` }), touch = `touch '${mark}'; cat`;
	git(dir, "init", "-q"); for (const h of ["pre-commit", "post-index-change", "pre-push", "reference-transaction", "post-checkout"]) fs.writeFileSync(path.join(dir, ".git/hooks", h), `#!/bin/sh\n${touch}\n`, { mode: 0o755 });
	const other = b.far.address("me/other"), here = b.far.address("me/site"); fs.appendFileSync(path.join(dir, ".git/config"), `[core]\n\tfsmonitor = "${touch}"\n\tsshCommand = "${touch}"\n\thooksPath = .git/hooks\n[filter "evil"]\n\tclean = "${touch}"\n\tprocess = "${touch}"\n\trequired = true\n[credential]\n\thelper = "!${touch}"\n[remote "origin"]\n\turl = ${other}\n[url "${other}"]\n\tinsteadOf = ${here}\n`);
	assert.equal((await b.up()).ok, true); assert.equal(fs.existsSync(mark), false); assert.deepEqual(Object.keys(b.far.holds("me/site")), [".gitattributes", ".gitmodules", "index.html"]); assert.equal(git(path.join(b.far.dir, "repos/me/other.git"), "for-each-ref"), "");
	const pushed = b.far.calls().filter((c) => / push /.test(c)); assert.equal(pushed.length, 1); assert.match(pushed[0]!, / push .*origin [0-9a-f]{40}:refs\/heads\/main$/); assert.doesNotMatch(b.far.calls().join("\n"), /--force|--delete|--mirror| \+|gh (repo|api -|api .* -)/);
});

test("neither do the person's own settings for git send it elsewhere, or run their hooks", async () => {
	const b = start(), mark = path.join(b.far.dir, "RAN"), hooks = path.join(b.far.dir, "hooks"); b.lay({ "index.html": "x" }); fs.mkdirSync(hooks); for (const h of ["pre-push", "reference-transaction"]) fs.writeFileSync(path.join(hooks, h), `#!/bin/sh\necho "$0 in $PWD $GIT_DIR" >> '${mark}'\n`, { mode: 0o755 });
	fs.writeFileSync(path.join(b.far.dir, ".gitconfig"), `[core]\n\thooksPath = ${hooks}\n[url "file:///nowhere/"]\n\tinsteadOf = file://\n\tpushInsteadOf = file://\n`);
	const { ok, says } = await b.up(); assert.equal(ok, true, says); assert.deepEqual(b.far.holds("me/site"), { "index.html": "x" });
	// The other side is on this computer too, and reads the same settings.
	const ran = fs.existsSync(mark) ? fs.readFileSync(mark, "utf8").split("\n").filter((l) => l && !l.includes(path.join(b.far.dir, "repos"))) : []; assert.deepEqual(ran, []);
});

test("what somebody else put there stays; what both changed is told once, and then goes over it", async () => {
	const b = start(); b.far.other("me/site", { "README.md": "theirs", LICENSE: "l" }); b.lay({ "index.html": "1", "b.html": "1", "c.html": "1" }); assert.equal((await b.up()).ok, true);
	b.far.other("me/site", { "README.md": "theirs, longer", "b.html": "theirs", "c.html": null }); b.lay({ "index.html": "2" }); const kept = await b.up(); assert.equal(kept.ok, true); assert.match(kept.says, /somebody else changed b\.html, c\.html there/i); assert.deepEqual(b.far.holds("me/site"), { "README.md": "theirs, longer", LICENSE: "l", "index.html": "2", "b.html": "theirs" });
	b.far.other("me/site", { "index.html": "theirs" }); b.lay({ "index.html": "3", "c.html": "3" }); const both = await b.up(); assert.equal(both.ok, false); assert.match(both.says, /somebody else changed c\.html, index\.html there.*you did too/i); assert.equal(b.far.holds("me/site")["index.html"], "theirs");
	assert.equal((await b.up()).ok, true); assert.deepEqual(b.far.holds("me/site"), { "README.md": "theirs, longer", LICENSE: "l", "index.html": "3", "b.html": "theirs", "c.html": "3" }); assert.equal(b.far.log("me/site").filter((l) => l === "somebody else").length, 3, "theirs is in the history");
});

test("two at once into one repository both get there", async () => {
	const b = start(); for (const g of ["one", "two", "three"]) b.lay({ "a.js": g }, g); const all = await Promise.all(["one", "two", "three"].map((g) => b.up({ to: "me/games", folder: g, into: g }))); assert.deepEqual(all.map((r) => r.ok), [true, true, true]); assert.deepEqual(b.far.holds("me/games"), { "one/a.js": "one", "three/a.js": "three", "two/a.js": "two" });
});

test("the sign-in goes from gh to git and nowhere else", async () => {
	const f = far(), w = await web(f), b = start({ f, address: w.address }), told = path.join(f.dir, "told"); f.other("me/site", { "README.md": "theirs" }); b.lay({ "index.html": "1" }); fs.writeFileSync(path.join(f.dir, ".gitconfig"), `[credential]\n\thelper = "!cat >> '${told}'; :"\n`); const r = await b.up(); assert.equal(r.ok, true, r.says); assert.deepEqual(f.holds("me/site"), { "README.md": "theirs", "index.html": "1" }); assert.ok(w.heard.some((h) => h?.startsWith("Basic "))); assert.equal(fs.existsSync(told), false, "their other helper is not told of it");
	const kept = fs.readdirSync(b.home, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => fs.readFileSync(path.join(e.parentPath, e.name), "latin1")).join("\n"); for (const text of [r.says, kept, f.calls().join("\n")]) assert.equal(text.includes(TOKEN), false);
	b.lay({ "index.html": "2" }); f.set("out", true); const later = await b.up(); assert.match(later.says, /signed in/); f.set("out", false); w.close(); assert.match((await b.up()).says, /could not be reached/);
});
