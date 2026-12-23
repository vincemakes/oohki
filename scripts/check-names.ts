// This repository is public. Names that must not appear in it cannot be listed in it either, so the list lives outside:
//   git config oohki.privateNames /path/to/list    (one name per line, # starts a comment)
// A clone without that setting has nothing to check. A setting whose file is missing is a failure, not a pass.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

/** A pre-push hook exports GIT_DIR and friends; a git call meant for `cwd` must not follow them elsewhere. */
export const cleanEnv = (): NodeJS.ProcessEnv =>
	Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("GIT_")));

export const git = (cwd: string, ...args: string[]): string =>
	execFileSync("git", args, { cwd, env: cleanEnv(), encoding: "utf8", maxBuffer: 1 << 28, stdio: ["ignore", "pipe", "ignore"] });

export const attempt = (f: () => string): string => { try { return f(); } catch { return ""; } };

/** The commits a push would publish. */
export function unpublished(root: string): string[] {
	const base = attempt(() => git(root, "rev-parse", "--verify", "origin/main")).trim();
	return attempt(() => git(root, "rev-list", base ? `${base}..HEAD` : "HEAD")).split("\n").filter(Boolean);
}

export type NamesResult = { readonly state: "no list" | "clean" | "found" | "list missing"; readonly problems: readonly string[] };

export function nameProblems(root: string): NamesResult {
	const list = attempt(() => git(root, "config", "--type=path", "oohki.privateNames")).trim();
	if (!list) return { state: "no list", problems: [] };
	if (!fs.existsSync(list)) return { state: "list missing", problems: ["the list of private names is set but is not there"] };
	const names = fs.readFileSync(list, "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim().toLowerCase()).filter(Boolean);
	if (!names.length) return { state: "list missing", problems: ["the list of private names is empty"] };
	const problems: string[] = [];
	// A problem says where and which entry, never the name: this output can end up in a public log.
	const look = (where: string, text: string): void => {
		const low = text.toLowerCase();
		names.forEach((n, i) => { if (low.includes(n)) problems.push(`${where}: private name no. ${i + 1}`); });
	};
	for (const file of git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard").split("\0").filter(Boolean)) {
		look(`file name ${problems.length + 1}`, file);
		const full = `${root}/${file}`;
		if (fs.existsSync(full) && fs.statSync(full).isFile()) look(file, fs.readFileSync(full, "latin1") + fs.readFileSync(full, "utf8"));
	}
	// What a push would publish besides the files as they are now: messages, authors and every line these commits ever added.
	for (const sha of unpublished(root))
		look(`commit ${sha.slice(0, 9)}`, git(root, "show", "--format=%an %ae%n%B", "--unified=0", sha));
	look("branch name", attempt(() => git(root, "branch", "--show-current")));
	return { state: problems.length ? "found" : "clean", problems };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const { state, problems } = nameProblems(process.cwd());
	for (const p of problems) console.error(p);
	console.log(`private names: ${state}`);
	process.exitCode = problems.length ? 1 : 0;
}
