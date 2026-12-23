// The person's repository, and a copy of it for one piece of work: a git worktree with a branch of its own.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { masked } from "./process.ts";

/** Not told of another repository by this process, and running nothing that the repository would have it run. */
export function git(cwd: string, ...args: string[]): Promise<string> {
	const env = Object.fromEntries(Object.entries(process.env).filter(([n]) => !n.startsWith("GIT_")));
	return new Promise((done, failed) => {
		execFile("git", ["-c", "core.hooksPath=/dev/null", "-c", "core.fsmonitor=false", ...args], { cwd, env: { ...env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0" }, maxBuffer: 1 << 28 }, (e, out, err) => {
			if (e) failed(new Error(masked(err.trim().split("\n").at(-1)?.replace(/^(fatal|error): /, "") || e.message))); else done(out.trimEnd());
		});
	});
}
const lines = (out: string): string[] => out.split(/[\0\n]/).filter(Boolean);

export interface Repository {
	/** Its top folder. */
	readonly top: string;
	/** What the branch the person is on is made of. Absent: nothing was committed yet. */
	readonly head?: string;
}
/** The repository a folder is in. Git is only asked when there is one: on a Mac without it, the question opens a window. */
export async function repositoryOf(folder: string): Promise<Repository | undefined> {
	let at = folder;
	while (!fs.existsSync(path.join(at, ".git"))) { if (at === path.dirname(at)) return undefined; at = path.dirname(at); }
	const top = await git(folder, "rev-parse", "--path-format=absolute", "--show-toplevel"), head = await git(top, "rev-parse", "--verify", "--quiet", "HEAD^{commit}").catch(() => undefined);
	return { top, ...(head ? { head } : {}) };
}

/** How much of theirs is not committed, and so not in a copy. */
export const unsaved = async (top: string): Promise<number> => lines(await git(top, "status", "--porcelain", "-z", "--no-renames", "--untracked-files=all")).length;
/** Whether a commit has any of these. */
export const brings = async (top: string, commit: string, names: readonly string[]): Promise<boolean> => names.length > 0 && await git(top, "ls-tree", "--name-only", commit, "--", ...names) !== "";

export interface Copy { readonly repo: string; readonly branch: string; readonly base: string }
export async function freeBranch(repo: string, wanted: string): Promise<string> {
	for (let n = 1, name = wanted; ; name = `${wanted}-${++n}`) if (await git(repo, "show-ref", "--verify", "--quiet", `refs/heads/${name}`).then(() => false, () => true)) return name;
}
/** Also when it was begun before and cut off. Nothing had been done in it then, so what there is of it is made anew. */
export async function makeCopy({ repo, branch, base }: Copy, place: string): Promise<void> {
	fs.rmSync(place, { recursive: true, force: true });
	await git(repo, "worktree", "add", "--quiet", "--force", "--force", "-B", branch, place, base);
}

/** What the work has to leave alone: the files of the person's own checkout, and in .git whatever says which branch is where.
 *  Its own branch, and new commits, it must be able to write. */
export async function fixedIn({ repo, branch }: Copy): Promise<string[]> {
	const [common, own] = lines(await git(repo, "rev-parse", "--path-format=absolute", "--git-common-dir", "--absolute-git-dir")) as [string, string];
	const heads = path.join(common, "refs/heads"), [first] = branch.split("/") as [string], mine = fs.existsSync(path.join(heads, first)) ? fs.readdirSync(path.join(heads, first)).map((n) => `${first}/${n}`) : [];
	const branches = new Set(lines(await git(repo, "for-each-ref", "--format=%(refname:lstrip=2)", "refs/heads")).map((b) => b.split("/")[0]!).filter((b) => b !== first));
	return [...new Set([
		...fs.readdirSync(repo).filter((n) => n !== ".git" || fs.statSync(path.join(repo, n)).isFile()).map((n) => path.join(repo, n)),
		...[own, common].flatMap((d) => ["HEAD", "index"].map((n) => path.join(d, n))), ...["config", "hooks", "info", "packed-refs", "refs/remotes", "refs/tags", "refs/stash"].map((n) => path.join(common, n)),
		...[...branches, ...mine.filter((b) => b !== branch)].map((b) => path.join(heads, b)),
	])];
}

/** Where git writes when something is committed in the copy: all of the repository's, and in there the copy's own part. */
export const openIn = async (place: string): Promise<string[]> => lines(await git(place, "rev-parse", "--path-format=absolute", "--git-common-dir", "--absolute-git-dir"));

/** What git is told while the work runs. A push goes to an address that does not exist: it is for the person to push. Of
 *  several rules git takes the longest, so each address that is known has one of its full length, whatever the person's own
 *  rules are; and where a remote has an address only for pushing, git asks another kind of rule. */
export async function heldBack({ place, copy }: { readonly place: string; readonly copy?: Copy | undefined }): Promise<Record<string, string>> {
	const remotes = copy ? lines(await git(copy.repo, "config", "--null", "--get-regexp", "^remote\\..*\\.(url|pushurl)$").catch(() => "")) : [], away = "url.oohki-does-not-push:", rules: [string, string][] = [[`${away}.pushInsteadOf`, ""]];
	// Each is a name and, on the next line, an address.
	for (let i = 0; i + 1 < remotes.length; i += 2) rules.push([`${away}.${remotes[i]!.endsWith(".pushurl") ? "insteadOf" : "pushInsteadOf"}`, remotes[i + 1]!]);
	// No repository is copied: nothing that lies there for git runs, and what lies around the folder is not looked at.
	if (!copy) rules.push(["core.hooksPath", "/dev/null"], ["core.fsmonitor", "false"]);
	return { GIT_CONFIG_COUNT: String(rules.length), ...Object.fromEntries(rules.flatMap(([key, value], i) => [[`GIT_CONFIG_KEY_${i}`, key], [`GIT_CONFIG_VALUE_${i}`, value]])), ...(copy ? {} : { GIT_CEILING_DIRECTORIES: path.dirname(place) }) };
}

/** `more`: how many are not named. `loose`: how many of them are not committed. */
export interface Changed { readonly files: readonly string[]; readonly more: number; readonly commits: number; readonly loose: number }
const NAMED = 40;
const brief = (all: Iterable<string>, rest: { commits: number; loose: number }): Changed => { const files = [...new Set(all)].sort(); return { files: files.slice(0, NAMED), more: Math.max(0, files.length - NAMED), ...rest }; };

export async function changedInCopy({ base }: Copy, place: string): Promise<Changed> {
	const [differ, fresh, commits, loose] = await Promise.all([git(place, "diff", "--name-only", "--no-ext-diff", "--no-renames", "-z", base), git(place, "ls-files", "--others", "--exclude-standard", "-z"), git(place, "rev-list", "--count", `${base}..HEAD`), unsaved(place)]);
	return brief([...lines(differ), ...lines(fresh)], { commits: Number(commits), loose });
}
/** Where there is no git: what was written since. What was deleted is not noticed, and of very much not everything is looked at. */
export async function changedSince(since: number, place: string): Promise<Changed> {
	const found: string[] = [], dirs = [place];
	for (let looked = 0; dirs.length && looked < 20_000;) {
		const dir = dirs.shift()!;
		for (const e of await fs.promises.readdir(dir, { withFileTypes: true }).catch(() => [])) {
			looked++;
			if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== ".git") dirs.push(path.join(dir, e.name)); }
			else if (e.isFile() && ((await fs.promises.stat(path.join(dir, e.name)).catch(() => undefined))?.ctimeMs ?? 0) >= since) found.push(path.relative(place, path.join(dir, e.name)));
		}
	}
	return brief(found, { commits: 0, loose: 0 });
}
