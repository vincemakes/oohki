// Finding another program, and running it so that it does not outlive its reason.
import { spawn, type ChildProcess } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import type { Duplex, Readable, Writable } from "node:stream";
import os from "node:os";
import { rootCertificates } from "node:tls";

/** Of Oohki's own environment. Everything else may be a secret, or make the program use another account than the one the person
 *  has signed in with. */
const PASSED_ON = /^(PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_.*|TZ|TERM|TMPDIR|XDG_\w+|(https?|all|no)_proxy|NODE_EXTRA_CA_CERTS|SSL_CERT_FILE|CLAUDE_CONFIG_DIR|CODEX_HOME)$/i;
export const passedOn = (env: NodeJS.ProcessEnv): Record<string, string> => Object.fromEntries(Object.entries(env).filter(([n, v]) => v !== undefined && PASSED_ON.test(n)) as [string, string][]);

/** The folders below that are there now, each with the note of it. */
const made = new Map<string, string | undefined>();
let notes: string | undefined;
/** Oohki may be gone before a folder is. So each is noted here, in Oohki's own folder, and what is noted from before goes now. Only a
 *  note tells for certain whose a folder is: others may choose such a name too. */
export function noteTemporary(dir: string): void {
	fs.mkdirSync(notes = dir, { recursive: true, mode: 0o700 });
	for (const name of fs.readdirSync(dir)) {
		const note = path.join(dir, name), folder = fs.readFileSync(note, "utf8"), there = fs.lstatSync(folder, { throwIfNoEntry: false });
		if (made.has(folder)) continue;
		if (/^oohki-\w{6}$/.test(name) && path.isAbsolute(folder) && path.basename(folder) === name && there?.isDirectory() && there.uid === process.getuid?.()) { made.set(folder, note); remove(folder); } else fs.rmSync(note, { force: true });
	}
}
function forget(folder: string): void { const note = made.get(folder); made.delete(folder); if (note) fs.rmSync(note, { force: true }); }
/** Nobody waits for it: there may be a lot in it, and somebody who still ends may add to it. */
function remove(folder: string): void { fs.promises.rm(folder, { recursive: true, force: true, maxRetries: 5, retryDelay: 1_000 }).then(() => forget(folder)).catch(() => {}); }
// What is still there when Oohki ends has nobody after this.
process.on("exit", () => { for (const folder of [...made.keys()]) try { fs.rmSync(folder, { recursive: true, force: true }); forget(folder); } catch { /* its note stays, for the next start */ } });

/** A temporary folder for one run of a program that works. The usual one is everybody's, and who tidies up there by name takes other
 *  people's work along. It is right under /tmp because Claude Code, told of a long path, takes the one that all its sessions share. */
export function temporary(under = fs.realpathSync("/tmp")): { readonly folder: string; readonly env: Readonly<Record<string, string>>; readonly gone: () => void } {
	const folder = fs.mkdtempSync(path.join(under, "oohki-")), note = notes && path.join(notes, path.basename(folder));
	// Without a note it stays only after a crash: no reason not to work.
	try { if (note) fs.writeFileSync(note, folder, { mode: 0o600 }); } catch { /* the disk is full, say */ }
	made.set(folder, note);
	// npm keeps what it fetches in the person's home, which is shut, and then says that they must change the owner of it. Claude Code
	// lets commands write in this part of the folder.
	return { folder, env: { TMPDIR: folder, CLAUDE_CODE_TMPDIR: folder, NPM_CONFIG_CACHE: path.join(folder, `claude-${process.getuid?.()}`, "npm") }, gone: () => remove(folder) };
}

/** Whom a command in such a program may trust. It cannot ask the system, and Python brings no list of its own: this is the one that Node
 *  goes by. Only commands are told of it, for the program itself goes on as it was set up. It is where no command can write. */
let trust: { readonly list: string; readonly said: string } | undefined;
export function trusted(): { /** The list itself. */ readonly list: string; /** What a shell reads to know of it, if the person has none of their own. */ readonly said: string } {
	// The system tidies up in there after some days.
	if (trust && fs.existsSync(trust.list) && fs.existsSync(trust.said)) return trust;
	const { folder } = temporary(os.tmpdir()), list = path.join(folder, "certificates.pem"), said = path.join(folder, "trust.sh");
	fs.writeFileSync(list, rootCertificates.join("\n"));
	fs.writeFileSync(said, `export SSL_CERT_FILE="\${SSL_CERT_FILE:-${list}}"\n`);
	return trust = { list, said };
}

function on(where: string, name: string): string | undefined {
	return where.split(":").filter((d) => d.startsWith("/")).map((d) => path.join(d, name)).find((f) => { try { fs.accessSync(f, fs.constants.X_OK); return fs.statSync(f).isFile(); } catch { return false; } });
}

/** Started from the Dock, Oohki is told of the system's folders only. Where the person's own programs are, their shell knows. */
export function shellPath(env: NodeJS.ProcessEnv): Promise<string> {
	return new Promise((done) => {
		let out = "";
		const child = spawn(env["SHELL"] ?? "/bin/sh", ["-ilc", `printf '\\n%s\\n' "oohki:$PATH"`], { env, detached: true, stdio: ["ignore", "pipe", "ignore"], timeout: 5_000, killSignal: "SIGKILL" });
		child.stdout.setEncoding("utf8").on("data", (s: string) => { out += s; });
		child.once("error", () => done(""));
		child.once("close", () => done(/^oohki:(.*)$/m.exec(out)?.[1] ?? ""));
	});
}

/** `path`: with which it finds what it needs itself. */
export async function find(name: string, env: NodeJS.ProcessEnv): Promise<{ readonly program: string; readonly path: string } | undefined> {
	const here = env["PATH"] ?? "", program = on(here, name);
	if (program) return { program, path: here };
	const theirs = await shellPath(env), found = on(theirs, name);
	return found ? { program: found, path: theirs } : undefined;
}

/** The folders of the node and npm that a program finds by this path. They are often in the person's home. */
export function nodeOn(where: string): readonly string[] {
	const program = on(where, "node");
	return program ? ["bin", "lib"].map((d) => path.join(path.dirname(path.dirname(fs.realpathSync(program))), d)) : [];
}

/** The same of the person's own, wherever Oohki was started from. */
export async function nodeHere(env: NodeJS.ProcessEnv): Promise<readonly string[]> { const here = nodeOn(env["PATH"] ?? ""); return here.length ? here : nodeOn(await shellPath(env)); }

/** What it prints, whatever it ends with. Undefined when it takes too long or cannot be started. */
export function printed(program: string, args: readonly string[], env: Record<string, string>, ms: number): Promise<string | undefined> {
	return new Promise((done) => {
		let out = "";
		const child = spawn(program, args, { env, stdio: ["ignore", "pipe", "ignore"], timeout: ms, killSignal: "SIGKILL" });
		child.stdout.setEncoding("utf8").on("data", (s: string) => { out += s; });
		child.once("error", () => done(undefined));
		child.once("close", (_, signal) => done(signal ? undefined : out));
	});
}

/** The guard holds a line to Oohki (3). When it breaks, because the work is over, the person said stop, or Oohki is gone, also
 *  after kill -9, everyone in the group is told to end, and ended three seconds later. */
const AROUND = `( trap "" TERM HUP INT; read -r _ <&3; kill -TERM -$$; sleep 3; kill -KILL -$$ ) </dev/null >/dev/null 2>&1 &
echo $! >&3
exec "$@" 3<&-`;
/** Those that run now. Whoever ends one from outside, or a command of its, says why. */
export const programs = new Map<number, { readonly ended: (why: string) => void; readonly lost: (why: string) => void }>();
/** And who holds their lines. */
export const guards = new Set<number>();

export interface Guarded {
	readonly pid: number | undefined;
	/** One message, as a line of JSON. */
	readonly send: (message: object) => void;
	/** Nothing more will be sent. */
	readonly close: () => void;
	readonly end: () => void;
	/** Why a command of its was ended, once. */
	readonly lost: () => string | undefined;
	/** `complained`: the end of what it said about errors. `why`: it was ended for this. */
	readonly over: Promise<{ readonly code: number | null; readonly complained: string; readonly why?: string | undefined }>;
}

/** Runs a program that speaks in lines of JSON. `most`: with a line longer than this it is ended. */
export function guarded(program: string, args: readonly string[], { cwd, env, hear, most = Number.POSITIVE_INFINITY }: { readonly cwd: string; readonly env: Record<string, string>; readonly hear: (message: Record<string, any>) => void; readonly most?: number }): Guarded {
	const child: ChildProcess = spawn("/bin/sh", ["-c", AROUND, "sh", program, ...args], { cwd, env, detached: true, stdio: ["pipe", "pipe", "pipe", "pipe"] });
	const [to, out, err, line] = child.stdio as unknown as [Writable, Readable, Readable, Duplex];
	let rest = "", complained = "", why: string | undefined, lost: string | undefined, guard: number | undefined;
	if (child.pid) programs.set(child.pid, { ended: (w) => { why = w; }, lost: (w) => { lost = w; } });
	line.setEncoding("utf8").once("data", (s: string) => { guard = Number.parseInt(s, 10); guards.add(guard); });
	for (const s of [to, out, err, line]) s.on("error", () => {});
	out.setEncoding("utf8").on("data", (s: string) => {
		if (!s.includes("\n")) { rest += s; if (rest.length > most) { why ??= "It wrote a line without an end."; rest = ""; out.destroy(); end(); } return; }
		const lines = (rest + s).split("\n");
		rest = lines.pop()!;
		for (const l of lines) { let m: unknown; try { m = JSON.parse(l); } catch { continue; } if (typeof m === "object" && m !== null) hear(m as Record<string, any>); }
	});
	err.setEncoding("utf8").on("data", (s: string) => { complained = (complained + s).slice(-4_000); });
	const end = (): void => { line.end(); };
	return {
		pid: child.pid, end,
		lost: () => { const why = lost; lost = undefined; return why; },
		send: (message) => { if (to.writable) to.write(`${JSON.stringify(message)}\n`); },
		close: () => { to.end(); },
		over: new Promise((done) => {
			child.once("error", () => done({ code: null, complained }));
			child.once("exit", (code) => {
				programs.delete(child.pid!);
				if (guard) guards.delete(guard);
				// What it started and left behind goes too. Something of that may hold on to its output, so that is not waited for long.
				end();
				const all = setTimeout(() => done({ code, complained, why }), 500);
				child.once("close", () => { clearTimeout(all); done({ code, complained, why }); });
			});
		}),
	};
}

/** Whether anyone is left in the group a program began. */
export const isThere = (pid: number): boolean => { try { process.kill(-pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === "EPERM"; } };

/** Within its folder, from there; else in full. */
export const from = (folder: string, p: string): string => p.startsWith(folder + path.sep) ? path.relative(folder, p) : p;
export const text = (v: unknown): string => typeof v === "string" ? v : v === undefined || v === null ? "" : JSON.stringify(v);

/** Without what looks like a key. */
export const masked = (text: string): string => text.replace(/\b(sk|pk|eyJ)[-_.\w]{8,}|\b(Bearer|Basic)\s+\S+/g, "[left out]");
