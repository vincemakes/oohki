// What a Bot puts on GitHub. Its own commands cannot do it: they are in a box without the person's sign-in. So Oohki does, with
// that sign-in, and only for what the person has said yes to. A Bot's folder is not trusted: git takes its files in inside such a
// box again, into a git folder that Oohki makes for this one upload, and what lies in the folder for git is never read by the git
// that is outside.
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { defineTool, type ToolResult } from "@vincemakes/kiso-core";
import { canBox, runBoxed, writeWhole, type BotTool } from "../bot/index.ts";
import { find, masked, passedOn } from "../harness/process.ts";

export interface Repo { readonly name: string; readonly isPrivate: boolean }

export interface UploadsOptions {
	/** Oohki's folder. */
	readonly home: string;
	/** Where a path leads, if this Bot may look there. `own`: it works there as it likes. */
	readonly reach: (bot: string, folder: string) => { readonly full: string; readonly own: boolean } | undefined;
	/** Whose team a Bot is in: its chief. */
	readonly teamOf: (bot: string) => string;
	/** Whether the person has said yes to this very call. */
	readonly agreed: (session: string, call: string) => boolean;
	/** What is shut to a Bot, the person's home first. */
	readonly shut: (bot: string) => readonly string[];
	readonly env?: NodeJS.ProcessEnv;
	/** For tests: where a repository is. */
	readonly address?: (name: string) => string;
}

/** A repository as it is named there, `owner/name`, also when it was given as an address. */
export const repoOf = (given: string): string | undefined => /^(?:https:\/\/github\.com\/)?([A-Za-z0-9][A-Za-z0-9-]*\/(?!\.{1,2}(?:$|\/))[\w.-]+?)(?:\.git)?\/?$/i.exec(given.trim())?.[1];
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();

type Input = { to?: string; folder?: string; into?: string; message?: string };
interface Plan { readonly name: string; readonly folder: string; readonly into: string; readonly message: string }
interface Ran { readonly code: number | null; readonly out: string; readonly err: string }
/** Of each file that Oohki has put there: mode and content, and from which folder to which. */
type Put = Readonly<Record<string, readonly [entry: string, from: string]>>;
type Git = (args: readonly string[], input?: string, fine?: readonly number[]) => Promise<string>;
/** Why it did not go up, for the Bot to read. */
class Not extends Error {}

const yes = (content: string): ToolResult => ({ content, isError: false });
const no = (content: string): ToolResult => ({ content, isError: true, errorKind: "precondition" });
const string = (description: string) => ({ type: "string", description });
const quoted = (s: string): string => `'${s.replaceAll("'", "'\\''")}'`;
const some = (all: readonly string[]): string => `${all.slice(0, 5).join(", ")}${all.length > 5 ? ` and ${all.length - 5} more` : ""}`;
const files = (n: number): string => `${n} file${n === 1 ? "" : "s"}`;

const NOT_ASKED = "The person was not asked, or no longer agrees. Upload it again: then they are.";
const SIGN_IN = "Nobody is signed in to GitHub on this computer. The person does that in a terminal, with gh auth login.";
const NO_WAY = "GitHub could not be reached.";

/** GitHub takes no larger one. */
const LARGEST = 100 * 1024 * 1024;
const WORKFLOW = /^\.github\/workflows(\/|$)/i;
/** Files that are there to hold keys, */
const KEY_FILE = /(^|\/)(\.env(\.(?!(example|sample|template)$)[^/]+)?|\.netrc|[^/]+\.(p12|pfx|jks|keystore))$/i;
/** and what keys look like that nobody is ever meant to see. In the words that `git grep -E` knows. */
const KEYS = ["-----BEGIN [A-Z ]*PRIVATE KEY-----", "gh[oprsu]_[A-Za-z0-9]{36}", "github_pat_[A-Za-z0-9_]{50}", "glpat-[A-Za-z0-9_-]{20}", "sk-(ant|proj|or|svcacct)-[A-Za-z0-9_-]{30}", "sk-[A-Za-z0-9]{32}", "[rs]k_live_[A-Za-z0-9]{20}", "(AKIA|ASIA)[A-Z0-9]{16}", "xox[abeoprs]-[A-Za-z0-9-]{20}", "npm_[A-Za-z0-9]{36}", "_authToken=[A-Za-z0-9]"];
/** Never uploaded, also when no .gitignore names it. In .looks a Bot finds the pictures of the pages it tried. */
const LEFT_OUT = ".DS_Store\nnode_modules/\n.looks/\n";
/** Seconds for reading a folder; and milliseconds for a question to GitHub and for one step of git's, which ends before when it moves nothing for a minute. */
const READING = 300, QUESTION = 60_000, STEP = 30 * 60_000;

export class Uploads {
	readonly #with: UploadsOptions;
	readonly #dir: string;
	readonly #address: (name: string) => string;
	readonly #gh: ReturnType<typeof find>;
	/** It is sure that the program is not here. Until then the tool is offered: what was under way when Oohki last ended is taken up at once. */
	#missing = false;
	/** What GitHub last said of each. Kept, for a card may still be open after a restart. */
	#known: Readonly<Record<string, Repo>>;
	/** The repositories that a team may upload to without asking, by its chief: until the person takes that back. */
	#open: Readonly<Record<string, readonly string[]>>;
	/** Into one repository one goes after another. */
	readonly #lanes = new Map<string, Promise<unknown>>();

	constructor(options: UploadsOptions) {
		this.#with = options;
		this.#dir = path.join(fs.realpathSync(options.home), "uploads");
		this.#address = options.address ?? ((name) => `https://github.com/${name}.git`);
		fs.mkdirSync(this.#dir, { recursive: true, mode: 0o700 });
		// Whatever was under way when Oohki last ended.
		for (const n of fs.readdirSync(this.#dir)) if (n.startsWith(".run-")) fs.rmSync(path.join(this.#dir, n), { recursive: true, force: true });
		this.#known = this.#read("known.json") ?? {};
		this.#open = this.#read("open.json") ?? {};
		this.#gh = find("gh", options.env ?? process.env);
		void this.#gh.then((gh) => { this.#missing = !gh; });
	}
	#read<T>(...file: string[]): T | undefined { const at = path.join(this.#dir, ...file); return fs.existsSync(at) ? JSON.parse(fs.readFileSync(at, "utf8")) as T : undefined; }

	/** What GitHub last said of a repository, for a card. */
	known(name: string): Repo | undefined { return this.#known[name.toLowerCase()]; }

	/** What is open to a Bot, and to all of its team. */
	open(bot: string): readonly string[] { return this.#open[this.#with.teamOf(bot)] ?? []; }
	#isOpen(bot: string, name: string): boolean { return this.open(bot).some((n) => same(n, name)); }
	/** From now on, for the whole team; or not any more. False: it was like that already. */
	turn(bot: string, name: string, on: boolean): boolean {
		if (this.#isOpen(bot, name) === on) return false;
		this.#keepOpen({ ...this.#open, [this.#with.teamOf(bot)]: on ? [...this.open(bot), name] : this.open(bot).filter((n) => !same(n, name)) });
		return true;
	}
	#keepOpen(open: Readonly<Record<string, readonly string[]>>): void { this.#open = open; writeWhole(path.join(this.#dir, "open.json"), `${JSON.stringify(open, null, "\t")}\n`); }

	/** Why it cannot be uploaded to, if so. Better heard before the person says yes. */
	async #trouble(name: string): Promise<string | undefined> { try { await this.#look(name); return undefined; } catch (e) { return said(e); } }

	/** What a Bot has for it: nothing on a computer without `gh`. */
	tools(bot: string): BotTool[] {
		return this.#missing ? [] : [{
			tool: defineTool<Input>({
				name: "upload",
				description: "Put a folder on GitHub as it is now, as one commit. It needs no git and no sign-in of yours. The person is asked for each repository, until they say that it is open from now on. What .gitignore names and node_modules stay here.",
				parameters: {
					type: "object", required: ["to", "folder", "message"], additionalProperties: false,
					properties: { to: string("The repository, owner/name."), folder: string("Your own or the goal's, or one in it."), into: string("The folder in the repository that it becomes. Its top if left out."), message: string("What is new, in a few words.") },
				},
				idempotent: true,
				execute: async (input, ctx) => {
					const plan = this.#plan(bot, input), may = (): boolean => typeof plan !== "string" && (this.#isOpen(bot, plan.name) || this.#with.agreed(ctx.sessionId!, ctx.callId!));
					if (typeof plan === "string") return no(plan);
					// It could not be uploaded when it was called, so they were not asked.
					if (!may()) return no(await this.#trouble(plan.name) ?? NOT_ASKED);
					try { return yes(await this.#after(plan.name, () => this.#upload(bot, plan, may, ctx.signal as AbortSignal | undefined))); }
					catch (e) { return no(ctx.signal?.aborted ? "Stopped." : `Not uploaded. ${said(e)}`); }
				},
			}),
			// What would be refused anyway is not worth a card.
			asks: async (input) => { const plan = this.#plan(bot, input); return typeof plan !== "string" && !this.#isOpen(bot, plan.name) && await this.#trouble(plan.name) === undefined; },
		}];
	}

	#plan(bot: string, { to, folder = ".", into = "", message }: Input): Plan | string {
		const name = repoOf(String(to ?? "")), at = this.#with.reach(bot, String(folder)), place = String(into).split("/").filter((p) => p && p !== ".");
		if (!name) return `"${String(to ?? "").slice(0, 100)}" is no repository. It is written owner/name.`;
		if (!at?.own) return "Only what is in your own folder or the goal's is uploaded. Copy it there first.";
		if (!fs.existsSync(at.full) || !fs.statSync(at.full).isDirectory()) return `There is no folder ${folder}.`;
		if (place.some((p) => /^(\.\.|\.git)$/i.test(p) || /[\0-\x1f\\]/.test(p))) return "into names a folder in the repository, such as games/snake.";
		if (!String(message ?? "").trim()) return "It needs a message: what is new, in a few words.";
		return { name, folder: at.full, into: place.join("/"), message: String(message).replaceAll("\0", "").trim().slice(0, 2_000) };
	}

	#after<T>(name: string, what: () => Promise<T>): Promise<T> {
		const key = name.toLowerCase(), now = (this.#lanes.get(key) ?? Promise.resolve()).catch(() => {}).then(what);
		this.#lanes.set(key, now);
		return now;
	}

	// ---- GitHub and git -------------------------------------------------------

	/** Both run with what Oohki itself was told of proxies and folders, and without any key it was told of. */
	async #run(program: "git" | "gh", args: readonly string[], { input, signal }: { readonly input?: string | undefined; readonly signal?: AbortSignal | undefined } = {}): Promise<Ran> {
		const env = this.#with.env ?? process.env, gh = await this.#gh;
		if (!gh) throw new Not("The program gh is not on this computer. Oohki uploads with it, once the person has it from cli.github.com and is signed in.");
		return new Promise((done, failed) => {
			const child = execFile(program === "gh" ? gh.program : "git", args, { cwd: this.#dir, env: { ...passedOn(env), PATH: gh.path, LC_ALL: "C", GIT_TERMINAL_PROMPT: "0", GH_PROMPT_DISABLED: "1" }, maxBuffer: 1 << 28, timeout: program === "gh" ? QUESTION : STEP, killSignal: "SIGKILL", ...(signal ? { signal } : {}) }, (e, out, err) => {
				if (signal?.aborted) failed(new Not("Stopped.")); else done({ code: e ? typeof e.code === "number" ? e.code : null : 0, out, err });
			});
			child.stdin!.on("error", () => { /* it ended before it had read all */ });
			child.stdin!.end(input ?? "");
		});
	}

	async #ask(what: string, signal?: AbortSignal): Promise<Record<string, any>> {
		const { code, out, err } = await this.#run("gh", ["api", what], { signal });
		if (code === 0) return JSON.parse(out) as Record<string, any>;
		if (/HTTP 404/.test(err) && what.startsWith("repos/")) throw new Not(`There is no repository ${what.slice(6)} that the account signed in here can see.`);
		throw new Not(/gh auth login|HTTP 401/.test(err) ? SIGN_IN : /HTTP \d/.test(err) ? `GitHub says: ${lastOf(err)}` : NO_WAY);
	}

	/** Whether it is there, and may be written to. */
	async #look(name: string, signal?: AbortSignal): Promise<string> {
		const r = await this.#ask(`repos/${name}`, signal), full = String(r["full_name"]);
		// The old name leads on to the new one, and that is another than was said yes to.
		if (!same(full, name)) throw new Not(`${name} is called ${full} now.`);
		if (r["archived"]) throw new Not(`${full} is archived: nobody can change it.`);
		if (!r["permissions"]?.push) throw new Not(`The account signed in here may not write to ${full}.`);
		// Their yes was to one that not everybody can see.
		if (this.known(name)?.isPrivate && r["private"] !== true) this.#keepOpen(Object.fromEntries(Object.entries(this.#open).map(([team, names]) => [team, names.filter((n) => !same(n, name))])));
		this.#known = { ...this.#known, [name.toLowerCase()]: { name: full, isPrivate: r["private"] === true } };
		writeWhole(path.join(this.#dir, "known.json"), `${JSON.stringify(this.#known, null, "\t")}\n`);
		return String(r["default_branch"]);
	}

	async #upload(bot: string, { name, folder, into, message }: Plan, may: () => boolean, signal: AbortSignal | undefined): Promise<string> {
		const [branch, who] = await Promise.all([this.#look(name, signal), this.#ask("user", signal)]), run = fs.mkdtempSync(path.join(this.#dir, ".run-")), own = path.join(run, "git"), address = this.#address(name);
		const told = [
			"core.hooksPath=/dev/null", "core.fsmonitor=false", "core.ignorecase=false", "gc.auto=0", "http.lowSpeedLimit=1000", "http.lowSpeedTime=60",
			// Of several rules git takes the longest. So the person's own do not lead this address to another.
			`url.${address}.insteadOf=${address}`, `url.${address}.pushInsteadOf=${address}`,
			// Their sign-in goes from gh to git, and nobody else is asked for it.
			"credential.helper=", `credential.helper=!${quoted((await this.#gh)!.program)} auth git-credential`,
		].flatMap((c) => ["-c", c]);
		const git: Git = async (args, input, fine = [0]) => {
			const { code, out, err } = await this.#run("git", [...told, `--git-dir=${own}`, ...args], { input, signal });
			if (code === null) throw new Not("It was cut off.");
			if (!fine.includes(code)) throw new Not(whyNot(err));
			return out;
		};
		try {
			const made = await this.#run("git", [...told, "init", "--quiet", "--bare", "--template=", "--object-format=sha1", own], { signal });
			if (made.code !== 0) throw new Not(whyNot(made.err));
			const tree = await this.#take(bot, folder, run, signal), now = new Map<string, string>(), sizes = new Map<string, number>(), at = (p: string): string => into ? `${into}/${p}` : p;
			for (const line of (await git(["ls-tree", "-r", "-l", "-z", tree])).split("\0")) { const [, mode, oid, size, p] = /^(\d+) \w+ (\w+) +(\S+)\t([^]*)$/.exec(line) ?? []; if (p) { now.set(at(p), `${mode} ${oid}`); sizes.set(at(p), Number(size)); } }
			if (!now.size) throw new Not("There is nothing in this folder to upload.");

			await git(["remote", "add", "origin", address]);
			// Of what is there, only which files: not what is in them.
			let tip = "";
			if (await git(["ls-remote", "origin", `refs/heads/${branch}`])) { await git(["fetch", "--quiet", "--depth=1", "--filter=blob:none", "--no-tags", "origin", `refs/heads/${branch}`]); tip = (await git(["rev-parse", "FETCH_HEAD"])).trim(); }
			const there = new Map((tip ? await git(["ls-tree", "-r", "-z", tip]) : "").split("\0").flatMap((l) => { const [, mode, oid, p] = /^(\d+) \w+ (\w+)\t([^]*)$/.exec(l) ?? []; return p ? [[p, `${mode} ${oid}`] as const] : []; }));
			const kept = path.join(this.#dir, name.toLowerCase()), before = this.#before(name, tip), { changes, both, theirs, put } = compare(now, there, before, `${folder} > ${into}`);
			fs.mkdirSync(kept, { recursive: true });
			const keep = (all: Put): void => { writeWhole(path.join(kept, "put.json"), JSON.stringify(all)); fs.rmSync(path.join(kept, "next.json"), { force: true }); };

			const wrong = await this.#wrong(tree, new Map(changes.flatMap(([p, entry]) => entry ? [[p, entry]] : [])), sizes, at, git);
			if (wrong.length) throw new Not(wrong.join(" "));
			if (both.length) {
				// From now on it is known. Theirs stays in the history whatever comes after it.
				const seen = new Map(Object.entries(before));
				for (const p of both) { const is = there.get(p); if (is === undefined) seen.delete(p); else seen.set(p, [is, before[p]![1]]); }
				keep(Object.fromEntries(seen));
				throw new Not(`Somebody else changed ${some(both)} there since the last upload, and you did too. Tell the person. The next upload puts yours over it; theirs stays in the history.`);
			}
			const also = theirs.length ? ` Somebody else changed ${some(theirs)} there: that stays, and your folder does not have it.` : "";
			if (!changes.length) { keep(put); return `${name} has all of this already.${also}`; }

			if (tip) await git(["read-tree", tip]);
			await git(["update-index", "-z", "--index-info"], changes.map(([p, entry]) => `${entry ?? `0 ${"0".repeat(40)}`}\t${p}\0`).join(""));
			const whole = (await git(["write-tree", "--missing-ok"])).trim(), commit = (await git(["-c", `user.name=${who["login"]}`, "-c", `user.email=${who["id"]}+${who["login"]}@users.noreply.github.com`, "commit-tree", whole, ...(tip ? ["-p", tip] : [])], message)).trim();
			// All that may have taken a while, and they may have taken their yes back.
			if (!may()) throw new Not(NOT_ASKED);
			// Written down first: should the answer be lost, the next one sees by the commit that this was Oohki.
			writeWhole(path.join(kept, "next.json"), JSON.stringify({ tip: commit, put }));
			await git(["push", "--quiet", "--no-thin", "--no-follow-tags", "--no-recurse-submodules", "origin", `${commit}:refs/heads/${branch}`]);
			keep(put);
			const gone = changes.filter(([, entry]) => !entry).length;
			return `Uploaded to ${name}${into ? `, into ${into}` : ""}: ${files(changes.length - gone)} new or changed${gone ? `, ${gone} taken away` : ""}. https://github.com/${name}/commit/${commit}${also}`;
		} finally { fs.rmSync(run, { recursive: true, force: true }); }
	}

	/** What Oohki has put there so far. In a repository that is empty: nothing. */
	#before(name: string, tip: string): Put {
		const next = this.#read<{ tip: string; put: Put }>(name.toLowerCase(), "next.json");
		return !tip ? {} : next?.tip === tip ? next.put : this.#read<Put>(name.toLowerCase(), "put.json") ?? {};
	}

	/** Git takes the files in where it can read this folder and nothing else of the person's, whatever a link says and whoever moves
	 *  something meanwhile. It can write in a folder of its own only, and not where the git outside reads its settings. */
	async #take(bot: string, folder: string, run: string, signal: AbortSignal | undefined): Promise<string> {
		const own = path.join(run, "git"), taken = path.join(run, "taken"), objects = path.join(taken, "objects");
		for (const d of [objects, path.join(own, "info"), path.join(own, "objects/info")]) fs.mkdirSync(d, { recursive: true });
		fs.writeFileSync(path.join(own, "info/exclude"), LEFT_OUT);
		fs.writeFileSync(path.join(own, "objects/info/alternates"), `${objects}\n`);
		const git = `git --git-dir=${quoted(own)} --work-tree=. ${["core.hooksPath=/dev/null", "core.fsmonitor=false", "core.excludesFile=/dev/null", "core.attributesFile=/dev/null", "core.safecrlf=false", "advice.addEmbeddedRepo=false"].map((c) => `-c ${c}`).join(" ")}`;
		const command = `cd ${quoted(folder)} && export LC_ALL=C GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1 GIT_OBJECT_DIRECTORY=${quoted(objects)} GIT_INDEX_FILE=${quoted(path.join(taken, "index"))} && ${git} add --all . && ${git} write-tree`;
		const shut = this.#with.shut(bot), { output, end } = canBox ? await runBoxed(command, { own: [taken], look: [own, folder], change: [], shut, network: false, person: shut[0]!, scratch: path.join(path.dirname(this.#dir), "scratch", "uploads"), seconds: READING, signal }) : await this.#plainly(command, signal);
		const tree = /(?:^|\n)([0-9a-f]{40})\s*$/.exec(output)?.[1], nested = /'(.+?)\/?' does not have a commit checked out/.exec(output)?.[1];
		if (end === 0 && tree) return tree;
		throw new Not(nested ? aRepository([nested]) : end === "time" ? "Reading the folder took too long. Is there something in it that belongs into .gitignore?" : `The folder could not be read: ${lastOf(output)}`);
	}
	/** Where there is no box: the same without one. Git follows no link, but whoever swaps a folder for one meanwhile is not held. */
	async #plainly(command: string, signal: AbortSignal | undefined): Promise<{ output: string; end: number | "time" }> {
		return new Promise((done) => { execFile("/bin/sh", ["-c", command], { env: passedOn(this.#with.env ?? process.env), timeout: READING * 1_000, killSignal: "SIGKILL", maxBuffer: 1 << 28, ...(signal ? { signal } : {}) }, (e, out, err) => { done({ output: `${err}${out}`, end: !e ? 0 : typeof e.code === "number" ? e.code : "time" }); }); });
	}

	/** Why some of what would go up must not. All of it at once, so that a Bot need not find out one by one. */
	async #wrong(tree: string, up: ReadonlyMap<string, string>, sizes: ReadonlyMap<string, number>, at: (p: string) => string, git: Git): Promise<string[]> {
		const all = [...up.keys()], out: string[] = [], within = (is: (p: string) => boolean, why: (names: string) => string): void => { const found = all.filter(is); if (found.length) out.push(why(some(found))); };
		const alike = new Set((await git(["grep", "-I", "-l", "-z", "-E", ...KEYS.flatMap((k) => ["-e", k]), tree], undefined, [0, 1])).split("\0").filter(Boolean).map((l) => at(l.slice(tree.length + 1)))), away = new Set<string>();
		for (const [p, entry] of up) if (entry.startsWith("120000 ")) { const to = await git(["cat-file", "blob", entry.slice(7)]), leads = path.posix.normalize(path.posix.join(path.posix.dirname(p), to)), top = at("").replace(/\/$/, ""); if (path.posix.isAbsolute(to) || (top ? leads !== top && !leads.startsWith(`${top}/`) : /^\.\.(\/|$)/.test(leads))) away.add(p); }
		within((p) => up.get(p)!.startsWith("160000 "), (n) => aRepository([n]));
		within((p) => KEY_FILE.test(p), (n) => `${n} would hold keys, and they stay on this computer: name it in .gitignore.`);
		within((p) => alike.has(p) && !KEY_FILE.test(p), (n) => `There is something like a key in ${n}: take it out.`);
		within((p) => WORKFLOW.test(p), (n) => `${n}: Oohki uploads no workflows, for they run on the minutes that the person's account has.`);
		within((p) => away.has(p), (n) => `${n}: a link that leads out of the folder. Only what is in it is uploaded.`);
		within((p) => sizes.get(p)! > LARGEST, (n) => `${n}: GitHub takes no file over 100 MB.`);
		return out;
	}
}

const aRepository = (names: readonly string[]): string => `${some(names)}: a git repository of its own. Remove its .git, or upload that folder by itself.`;

/** What goes up. A file that is not here is taken away there only when it came from this folder; what somebody else changed there
 *  meanwhile stays, unless it was changed here too. */
export function compare(now: ReadonlyMap<string, string>, there: ReadonlyMap<string, string>, before: Put, from: string): { readonly changes: readonly (readonly [file: string, entry: string | undefined])[]; readonly both: readonly string[]; readonly theirs: readonly string[]; readonly put: Put } {
	const gone: [string, undefined][] = [], changed: [string, string][] = [], both: string[] = [], theirs: string[] = [], put = new Map(Object.entries(before));
	for (const [p, [was, of]] of put) if (of === from && !now.has(p)) { if (there.get(p) === was) gone.push([p, undefined]); put.delete(p); }
	for (const [p, mine] of now) {
		const is = there.get(p), was = before[p]?.[0];
		if (is !== mine && was !== undefined && is !== was) { (was === mine ? theirs : both).push(p); continue; }
		if (is !== mine) changed.push([p, mine]);
		put.set(p, [mine, from]);
	}
	return { changes: [...gone, ...changed], both, theirs, put: Object.fromEntries(put) };
}

const lastOf = (text: string): string => masked(text.trim().split("\n").at(-1)?.replace(/^(fatal|error|gh): /, "") ?? "").slice(0, 200);
const said = (e: unknown): string => e instanceof Not ? e.message : `It went wrong here: ${masked(e instanceof Error ? e.message : String(e)).slice(0, 200)}`;
/** What git says, in words for a Bot. */
function whyNot(err: string): string {
	if (/non-fast-forward|fetch first|cannot lock ref|incorrect old value/.test(err)) return "Somebody else was putting something there at the same moment. Upload again.";
	if (/could not read Username|Authentication failed|returned error: 401/.test(err)) return SIGN_IN;
	const says = [...err.matchAll(/^remote: *(.*\w.*?) *$/gm)].map((m) => m[1]!.replace(/^error: /, ""));
	if (/\[remote rejected\]|returned error: 403/.test(err)) return `GitHub did not take it: ${masked(says.join(" ") || lastOf(err)).slice(0, 200)}`;
	if (/hung up|early EOF|RPC failed|too slow/i.test(err)) return "The connection broke off. It may have got there all the same: upload again, and that is seen.";
	return /unable to access|Could not resolve|Failed to connect|timed out/i.test(err) ? NO_WAY : `Git says: ${lastOf(/^(fatal|error): .*$/m.exec(err)?.[0] ?? err)}`;
}
