// Everything in this repository is English, but for README.zh.md. Chinese, Japanese or Korean that a test needs is
// written as escapes. Looked at are the files as they are now, and what a push would publish besides: messages and every
// line the commits ever added.
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { attempt, git, unpublished } from "./check-names.ts";

const CJK = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\u3000-\u303f\uff00-\uffef]/u;
const EXEMPT = "README.zh.md";

export function cjkProblems(root: string): string[] {
	const problems: string[] = [], files = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter((f) => f && f !== EXEMPT);
	files.forEach((file, n) => {
		if (CJK.test(file)) problems.push(`file name ${n + 1}`);
		const full = `${root}/${file}`, text = fs.existsSync(full) && fs.statSync(full).isFile() ? fs.readFileSync(full, "utf8") : "";
		if (!text.includes("\0")) text.split("\n").forEach((line, i) => { if (CJK.test(line)) problems.push(`${file}:${i + 1}`); });
	});
	for (const sha of unpublished(root))
		if (CJK.test(git(root, "log", "-1", "--format=%B", sha) + attempt(() => git(root, "show", "--format=", "--unified=0", sha, "--", ".", `:!${EXEMPT}`)))) problems.push(`commit ${sha.slice(0, 9)}`);
	return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const problems = cjkProblems(process.cwd());
	for (const p of problems) console.error(`${p}: not English`);
	console.log(`language: ${problems.length ? "found" : "English"}`);
	process.exitCode = problems.length ? 1 : 0;
}
