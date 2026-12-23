import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { cjkProblems } from "../scripts/check-cjk.ts";
import { cleanEnv } from "../scripts/check-names.ts";

// Written as escapes: this file is checked too.
const HAN = "\u4e2d\u6587", KANA = "\u304b\u306a", HANGUL = "\ud55c\uae00", STOP = "\u3002", WIDE = "\uff01";

function repo() {
	const root = fs.mkdtempSync(path.join(os.tmpdir(), "oohki-cjk-"));
	const git = (...args: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.com", ...args], { cwd: root, env: cleanEnv(), stdio: "pipe" });
	const write = (f: string, text: string | Buffer) => fs.writeFileSync(path.join(root, f), text);
	git("init", "-q", "-b", "main"); write("a.txt", "plain\n"); git("add", "."); git("commit", "-qm", "start");
	return { root, git, write };
}

test("English passes, with its dashes, quotes, ellipsis and accents", () => {
	const { root, write } = repo(); write("b.md", "caf\u00e9 \u2014 \u201cso\u201d \u2026 \u2192\n"); assert.deepEqual(cjkProblems(root), []);
});

for (const [name, text] of Object.entries({ HAN, KANA, HANGUL, STOP, WIDE }))
	test(`${name} in a file is found, with its line, before it is committed`, () => {
		const { root, write } = repo(); write("b.ts", `one\n// ${text}\n`); assert.deepEqual(cjkProblems(root), ["b.ts:2"]);
	});

test("the Chinese README may be Chinese, now and in the history; the English one may not", () => {
	const { root, git, write } = repo(); write("README.zh.md", `${HAN}\n`); git("add", "."); git("commit", "-qm", "docs: a Chinese README"); assert.deepEqual(cjkProblems(root), []);
	write("README.md", `${HAN}\n`); assert.deepEqual(cjkProblems(root), ["README.md:1"]);
});

test("in a file name, a commit message, and in lines that were added and removed again", () => {
	const { root, git, write } = repo(); write(`${HAN}.txt`, "x"); assert.deepEqual(cjkProblems(root), ["file name 1"]); fs.rmSync(path.join(root, `${HAN}.txt`));
	git("commit", "-q", "--allow-empty", "-m", `fix: ${HAN}`); assert.equal(cjkProblems(root).length, 1); assert.match(cjkProblems(root)[0]!, /^commit [0-9a-f]{9}$/);
	write("a.txt", `${HAN}\n`); git("commit", "-qam", "one"); write("a.txt", "plain\n"); git("commit", "-qam", "two"); assert.equal(cjkProblems(root).length, 3);
});

test("what is on GitHub already is not reported again", () => {
	const { root, git } = repo(); git("commit", "-q", "--allow-empty", "-m", `fix: ${HAN}`); git("update-ref", "refs/remotes/origin/main", "HEAD"); assert.deepEqual(cjkProblems(root), []);
});

test("bytes that are not text are left alone", () => {
	const { root, write } = repo(); write("p.bin", Buffer.concat([Buffer.from([0]), Buffer.from(HAN)])); assert.deepEqual(cjkProblems(root), []);
});
