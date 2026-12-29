// GitHub without GitHub: bare repositories in a folder, a stand-in for `gh`, and a `git` that notes what it is told. Nobody's
// sign-in is used, and nothing leaves this computer.
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { cleanEnv } from "../../scripts/check-names.ts";
import { Uploads } from "../../src/github/uploads.ts";
import { newHome } from "../bot/scripted.ts";

export const TOKEN = "stand-in-for-a-sign-in";
export const git = (cwd: string, ...args: string[]): string => execFileSync("git", ["-c", "user.name=Else", "-c", "user.email=else@example.com", ...args], { cwd, env: { ...cleanEnv(), GIT_CONFIG_GLOBAL: "/dev/null" }, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
const real = execFileSync("/bin/sh", ["-c", "command -v git"], { encoding: "utf8" }).trim();

/** Written once for all tests of a file, for a Mac looks at every new program for half a second. They find out by their HOME whose they are. */
export const BIN = fs.realpathSync(newHome());
for (const d of ["git", "gh"]) fs.mkdirSync(path.join(BIN, d));
fs.writeFileSync(path.join(BIN, "git/git"), `#!/bin/sh
printf 'git %s\\n' "$*" >> "$HOME/calls"
case " $* " in *" push "*) if [ -f "$HOME/before" ]; then mv "$HOME/before" "$HOME/now"; /bin/sh "$HOME/now"; fi;; esac
exec '${real}' "$@"
`, { mode: 0o755 });
// Its words are gh 2.97's.
fs.writeFileSync(path.join(BIN, "gh/gh"), `#!/bin/sh
printf 'gh %s\\n' "$*" >> "$HOME/calls"
if [ "$1 $2 $3" = "auth git-credential get" ]; then [ -f "$HOME/out" ] || printf 'username=person\\npassword=${TOKEN}\\n'; exit 0; fi
if [ -f "$HOME/offline" ]; then echo 'error connecting to api.github.com' >&2; echo 'check your internet connection or https://githubstatus.com' >&2; exit 1; fi
if [ -f "$HOME/out" ]; then echo 'To get started with GitHub CLI, please run:  gh auth login' >&2; exit 4; fi
if [ "$1" = api ] && [ -f "$HOME/api/$2.json" ]; then cat "$HOME/api/$2.json"; exit 0; fi
echo '{"message":"Not Found","status":"404"}'; echo 'gh: Not Found (HTTP 404)' >&2; exit 1
`, { mode: 0o755 });

export interface Far {
	readonly dir: string;
	readonly env: NodeJS.ProcessEnv;
	readonly address: (name: string) => string;
	/** Make a repository there. `says`: other than usual, in what GitHub says of it. */
	readonly make: (name: string, says?: object) => string;
	/** What is in it: each file and its text, or where a link leads. */
	readonly holds: (name: string) => Record<string, string>;
	readonly log: (name: string) => string[];
	/** Somebody else changes something there. Null: takes it away. */
	readonly other: (name: string, files: Record<string, string | null>) => void;
	/** `out`: nobody is signed in. `offline`: there is no internet. */
	readonly set: (what: "out" | "offline", on: boolean) => void;
	/** A script that runs right before something is pushed. */
	readonly beforePush: (script: string) => void;
	/** Every call of git and gh so far. */
	readonly calls: () => string[];
}

export function far(): Far {
	const dir = fs.realpathSync(newHome()), at = (...p: string[]): string => path.join(dir, ...p), bare = (name: string): string => at("repos", `${name}.git`);
	for (const d of ["api/repos", "repos"]) fs.mkdirSync(at(d), { recursive: true });
	fs.writeFileSync(at("api/user.json"), JSON.stringify({ login: "person", id: 7 }));
	return {
		dir, env: { ...cleanEnv(), HOME: dir, PATH: `${BIN}/git:${BIN}/gh:${process.env["PATH"]}` }, address: (name) => `file://${bare(name)}`,
		make: (name, says = {}) => {
			fs.mkdirSync(bare(name), { recursive: true }); git(bare(name), "init", "-q", "--bare", "-b", "main"); git(bare(name), "config", "uploadpack.allowFilter", "true");
			const file = at("api/repos", `${name}.json`); fs.mkdirSync(path.dirname(file), { recursive: true });
			fs.writeFileSync(file, JSON.stringify({ full_name: name, private: true, archived: false, default_branch: "main", permissions: { push: true }, ...says }));
			return bare(name);
		},
		holds: (name) => Object.fromEntries(git(bare(name), "ls-tree", "-r", "-z", "main").split("\0").filter(Boolean).map((l) => { const [, mode, oid, file] = /^(\d+) \w+ (\w+)\t([^]*)$/.exec(l)!; return [file!, `${mode === "120000" ? "-> " : ""}${git(bare(name), "cat-file", "blob", oid!)}`]; })),
		log: (name) => git(bare(name), "log", "--format=%s", "main").split("\n"),
		other: (name, files) => {
			const own = fs.mkdtempSync(at("else-")); git(own, "clone", "-q", bare(name), "."); if (!fs.existsSync(path.join(own, ".git/refs/heads/main"))) git(own, "checkout", "-q", "-B", "main");
			for (const [f, text] of Object.entries(files)) { const full = path.join(own, f); if (text === null) fs.rmSync(full); else { fs.mkdirSync(path.dirname(full), { recursive: true }); fs.writeFileSync(full, text); } }
			git(own, "add", "-A"); git(own, "commit", "-qm", "somebody else"); git(own, "push", "-q", "origin", "main");
		},
		set: (what, on) => { if (on) fs.writeFileSync(at(what), ""); else fs.rmSync(at(what), { force: true }); },
		beforePush: (script) => { fs.writeFileSync(at("before"), script); },
		calls: () => fs.existsSync(at("calls")) ? fs.readFileSync(at("calls"), "utf8").split("\n").filter(Boolean) : [],
	};
}

/** The same repositories over the web's own protocol, for whoever has the sign-in. */
export async function web(f: Far): Promise<{ readonly address: (name: string) => string; readonly heard: (string | undefined)[]; readonly close: () => void }> {
	const heard: (string | undefined)[] = [], server = http.createServer((req, res) => {
		heard.push(req.headers.authorization);
		if (req.headers.authorization !== `Basic ${Buffer.from(`person:${TOKEN}`).toString("base64")}`) { res.writeHead(401, { "www-authenticate": "Basic realm=GitHub" }).end(); return; }
		const url = new URL(req.url!, "http://x"), child = spawn("git", ["http-backend"], { env: { ...cleanEnv(), GIT_PROJECT_ROOT: path.join(f.dir, "repos"), GIT_HTTP_EXPORT_ALL: "1", REMOTE_USER: "person", PATH_INFO: url.pathname, QUERY_STRING: url.search.slice(1), REQUEST_METHOD: req.method!, CONTENT_TYPE: req.headers["content-type"] ?? "", ...(req.headers["content-encoding"] ? { HTTP_CONTENT_ENCODING: String(req.headers["content-encoding"]) } : {}), ...(req.headers["git-protocol"] ? { GIT_PROTOCOL: String(req.headers["git-protocol"]) } : {}) } });
		req.pipe(child.stdin); child.stdin.on("error", () => {}); const parts: Buffer[] = []; child.stdout.on("data", (d: Buffer) => { parts.push(d); });
		child.on("close", () => {
			const all = Buffer.concat(parts), end = all.indexOf("\r\n\r\n"), head = Object.fromEntries(all.subarray(0, end).toString().split("\r\n").map((l) => [l.slice(0, l.indexOf(":")).toLowerCase(), l.slice(l.indexOf(":") + 1).trim()])), { status, ...rest } = head;
			res.writeHead(Number.parseInt(status ?? "200", 10), rest).end(all.subarray(end + 4));
		});
	});
	await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
	const { port } = server.address() as { port: number };
	return { address: (name) => `http://127.0.0.1:${port}/${name}.git`, heard, close: () => { server.closeAllConnections(); server.close(); } };
}

export interface Bench { readonly far: Far; readonly uploads: Uploads; readonly own: string; readonly home: string; readonly person: string; readonly lay: (files: Record<string, string | null>, folder?: string) => string; readonly up: (input?: object, more?: { bot?: string; call?: string; signal?: AbortSignal }) => Promise<{ ok: boolean; says: string }>; readonly asks: (input?: object, bot?: string) => Promise<boolean> }
/** A Bot with a folder, in one team with the writer; the stranger is in another. `open`: to that team. The person says yes to a call named "yes". */
export function bench({ f = far(), home = path.join(f.dir, "oohki"), address = f.address, open = ["me/site", "me/games"], teamOf = (bot) => bot === "stranger" ? "two" : "one" }: { f?: Far; home?: string; address?: (name: string) => string; open?: readonly string[]; teamOf?: (bot: string) => string } = {}): Bench {
	const own = path.join(home, "bots/builder/files"), person = path.join(f.dir, "person"); for (const d of [own, person]) fs.mkdirSync(d, { recursive: true });
	const full = (p: string): string => path.resolve(own, p), inside = (p: string): boolean => full(p) === own || full(p).startsWith(own + path.sep);
	const uploads = new Uploads({ home, env: f.env, address, teamOf, agreed: (_, call) => call === "yes", shut: () => [person, home], reach: (_, p) => inside(p) || full(p).startsWith(person) ? { full: full(p), own: inside(p) } : undefined }), its = (bot: string) => uploads.tools(bot)[0]!;
	for (const n of open) uploads.turn("builder", n, true);
	const told = (input: object) => ({ to: "me/site", folder: ".", message: "Made something", ...input });
	return {
		far: f, uploads, own, home, person,
		lay: (files, folder = ".") => { for (const [name, text] of Object.entries(files)) { const at = path.join(own, folder, name); if (text === null) { fs.rmSync(at, { recursive: true }); continue; } fs.mkdirSync(path.dirname(at), { recursive: true }); if (text.startsWith("-> ")) fs.symlinkSync(text.slice(3), at); else fs.writeFileSync(at, text); } return path.join(own, folder); },
		up: async (input = {}, { bot = "builder", call = "c", signal = new AbortController().signal } = {}) => { const r = await its(bot).tool.execute(told(input), { signal, sessionId: "s", callId: call, executionId: "e" } as never); return { ok: !r.isError, says: String(r.content) }; },
		asks: async (input = {}, bot = "builder") => await its(bot).asks!(told(input), "s", "c"),
	};
}
/** With me/site and me/games there, and one that is not open. */
export const start = (more: Parameters<typeof bench>[0] = {}): Bench => { const f = more?.f ?? far(); for (const n of ["me/site", "me/games", "me/other"]) f.make(n); return bench({ ...more, f }); };
