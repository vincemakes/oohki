import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cleanEnv, nameProblems } from "../scripts/check-names.ts";

/** A throwaway repository with its own list. "velvet otter" stands in for a private name. */
function repo(list: string | null = "# ours\nVelvetOtter\nplumhouse # two\n") {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "oohki-names-"));
	const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: root, env: cleanEnv(), stdio: "pipe" });
	git("init", "-q", "-b", "main");
	const names = path.join(root, "..", `${path.basename(root)}.list`);
	if (list !== null) fs.writeFileSync(names, list);
	git("config", "oohki.privateNames", names);
	const write = (f: string, text: string) => fs.writeFileSync(path.join(root, f), text);
	write("a.txt", "nothing here\n");
	git("add", "."); git("commit", "-qm", "start");
	return { root, git, write };
}

test("a clean repository passes", () => {
	assert.deepEqual(nameProblems(repo().root), { state: "clean", problems: [] });
});

test("a private name in a file is found, whatever its case, and the report does not repeat it", () => {
	const { root, write } = repo();
	write("b.md", "built like VELVETOTTER does\n");
	const found = nameProblems(root);
	assert.deepEqual(found, { state: "found", problems: ["b.md: private name no. 1"] });
});

test("in a file name, a commit message, a branch name", () => {
	const { root, git, write } = repo();
	write("plumhouse.txt", "x"); git("add", "."); git("commit", "-qm", "as in velvetotter"); git("switch", "-qc", "fix/plumhouse");
	const { problems } = nameProblems(root);
	assert.ok(problems.some((p) => p.startsWith("file name")));
	assert.ok(problems.some((p) => p.startsWith("commit") && p.endsWith("no. 1")));
	assert.ok(problems.includes("branch name: private name no. 2"));
});

test("added and removed again: still in the history a push would publish", () => {
	const { root, git, write } = repo();
	write("a.txt", "plumhouse\n"); git("commit", "-qam", "one"); write("a.txt", "clean\n"); git("commit", "-qam", "two");
	assert.equal(nameProblems(root).state, "found");
});

test("a list that is set but gone, or empty, is a failure and not a pass", () => {
	assert.equal(nameProblems(repo(null).root).state, "list missing");
	assert.equal(nameProblems(repo("# nothing\n").root).state, "list missing");
	assert.equal(nameProblems(repo(null).root).problems.length, 1);
});

test("a clone without the setting has nothing to check", () => {
	const { root, git } = repo(); git("config", "--unset", "oohki.privateNames");
	assert.deepEqual(nameProblems(root), { state: "no list", problems: [] });
});

test("inside a hook, GIT_DIR does not send the check to another repository", () => {
	const { root, write } = repo(); write("b.md", "velvetotter");
	const before = process.env["GIT_DIR"]; process.env["GIT_DIR"] = path.join(repo().root, ".git");
	try { assert.equal(nameProblems(root).state, "found"); } finally { if (before === undefined) delete process.env["GIT_DIR"]; else process.env["GIT_DIR"] = before; }
});
